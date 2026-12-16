// ===== usage.ts =====
// Turns drinks into bottles: "214 Daiquiris" -> how many bottles of rum, limes, sugar...
// This is the THEORETICAL usage: what should have been used if every pour was perfect.
//
// For each line of the recipe, follow the same source the costing uses
// (the line's choice -> the house choice -> the cheapest):
//     a product you buy   -> amount ÷ (bottle size × usable %) = bottles used
//     a prep you make     -> share of the prep's batch, then do the same for ITS lines
//     a sub-recipe        -> same as a prep
// The recipe only says "2 oz vodka", so WHICH bottle was poured can be a guess: shareBetweenBottles
// (at the end) settles it once the counts say which bottles really went down.
// A recipe inside itself would loop forever, so it's tracked and skipped.
// An ingredient marked "don't cost this" (water) is fine with nothing to follow. IF it has a product, it's still counted.

import { db } from "./storage";
import { convertFor, formatOf, isNotCosted, linesFor, sourceForLine } from "./costing";
import { servingsIn } from "./servings";
import { convert } from "./units";
import { findById } from "./utils";
import type { Format, Recipe, RecipeLine } from "./types";

export interface UsageResult {
    units: Map<string, number>;    // formatId -> units used (bottles, bags...)
    anyBrand: Map<string, number>; // the part of units where nobody picked a brand: the cheapest was assumed
    problems: Set<string>;         // ingredient or recipe names that couldn't be traced
}

export function emptyUsage(): UsageResult {
    return { units: new Map(), anyBrand: new Map(), problems: new Set() };
}

// How many batches `servings` sold is
//     A drink usually makes 1 serving per batch, so 214 sold = 214 batches.
//     A recipe that makes 4 servings: 214 sold = 53.5 batches.
//     A beer that makes 5 gal, poured by the pint: 214 sold = 5.35 batches.
//     IF we don't know how big a serving is -> 0, and the report says which recipe (variance.ts)
export function batchesFor(recipe: Recipe, servings: number): number {
    const each = servingsIn(recipe);
    return each === null ? 0 : servings / each;
}

// Add what `batches` batches of a recipe use into `into`
export function addRecipeUsage(recipeId: string, batches: number, into: UsageResult, inProgress = new Set<string>()) {
    const recipe = findById(db.recipes, recipeId);
    if (recipe === null || batches === 0) return;
    if (inProgress.has(recipeId)) {
        into.problems.add(recipe.name + " (uses itself)");
        return;
    }
    inProgress.add(recipeId);

    for (const line of linesFor(recipeId)) addLineUsage(line, batches, into, inProgress);
    inProgress.delete(recipeId);
}

// Add what one recipe line uses for `batches` batches (a minus takes it back off: add-ons, addOns.ts)
export function addLineUsage(line: RecipeLine, batches: number, into: UsageResult, inProgress = new Set<string>()) {
    const amount = line.amount * batches;

    // A sub-recipe on the line: use its share of a batch
    if (line.subRecipeId !== null) {
        const sub = findById(db.recipes, line.subRecipeId);
        if (sub === null) return;
        const share = shareOfBatch(null, amount, line.unit, sub);
        if (share === null) into.problems.add(sub.name);
        else addRecipeUsage(sub.id, share, into, inProgress);
        return;
    }

    const ingredient = findById(db.ingredients, line.ingredientId);
    const picked = sourceForLine(line, inProgress);
    // Nothing to follow: worth mentioning, UNLESS it isn't costed anyway
    const cantTrace = () => { if (!isNotCosted(line)) into.problems.add(ingredient?.name ?? "?"); };
    if (picked === null) {
        cantTrace();
        return;
    }

    if (picked.source.kind === "unit") {
        // A product you buy: convert to the bottle's unit, divide by what's usable in a bottle
        const format = formatOf(picked.source.unit);
        if (format === null) return;
        const inBottleUnit = convertFor(line.ingredientId, amount, line.unit, format.sizeUnit);
        const usable = format.unitSize * (format.yieldPercent / 100);
        if (inBottleUnit === null || usable <= 0) {
            cantTrace();
            return;
        }
        addTo(into.units, format.id, inBottleUnit / usable);
        if (picked.reason === "cheapest") addTo(into.anyBrand, format.id, inBottleUnit / usable);
    } else {
        // A prep you make: its share of a batch, then its own lines
        const share = shareOfBatch(line.ingredientId, amount, line.unit, picked.source.recipe);
        if (share === null) cantTrace();
        else addRecipeUsage(picked.source.recipe.id, share, into, inProgress);
    }
}

function addTo(map: Map<string, number>, key: string, amount: number) {
    map.set(key, (map.get(key) ?? 0) + amount);
}

// What fraction of a recipe's batch an amount is (1 fl oz of a 32 fl oz batch = 1/32), or null
function shareOfBatch(ingredientId: string | null, amount: number, unit: string, recipe: Recipe): number | null {
    if (recipe.yieldAmount <= 0) return null;
    const inYieldUnit = convertFor(ingredientId, amount, unit, recipe.yieldUnit) ?? convert(amount, unit, recipe.yieldUnit);
    return inYieldUnit === null ? null : inYieldUnit / recipe.yieldAmount;
}


// ===== Which bottle was it poured from? =====

// Sales say how much vodka was poured, not whether it came out of the 750 or the 1.75. Putting it all
// on one size makes that one look over and the other look stolen, when nothing is missing.
//
//     used = how much of each format really went down (opening + delivered - closing - known waste)
//     1. A brand was picked (on the recipe, or the house choice) -> share it between that product's sizes
//     2. Nobody picked a brand -> share it between everything bought as that ingredient
//     Each gets the part that matches what went down, compared by what's inside (ml, lb), not by bottles.
//     IF none of them went down -> leave it where it was
//
// The total poured never changes, so what's missing overall still shows. -> the new units, and
// whether anything moved (the report explains it)
export function shareBetweenBottles(usage: UsageResult, used: Map<string, number>): { units: Map<string, number>; moved: boolean } {
    const units = new Map<string, number>();
    const fixed = new Map<string, number>();
    for (const [id, amount] of usage.units) fixed.set(id, amount - (usage.anyBrand.get(id) ?? 0));

    let moved = share(fixed, (id) => "product/" + findById(db.formats, id)?.productId, used, units);
    // What's left to explain after step 1 is what step 2 goes by
    const left = new Map<string, number>();
    for (const [id, amount] of used) left.set(id, amount - (units.get(id) ?? 0));
    moved = share(usage.anyBrand, ingredientKey, left, units) || moved;
    return { units, moved };
}

function ingredientKey(formatId: string): string {
    const format = findById(db.formats, formatId);
    const ingredientId = findById(db.products, format?.productId ?? null)?.ingredientId;
    return ingredientId ? "ingredient/" + ingredientId : "product/" + format?.productId;
}

// Share each amount between the formats in its group, by how much of each was used
function share(amounts: Map<string, number>, groupOf: (formatId: string) => string, used: Map<string, number>, into: Map<string, number>): boolean {
    // Sort what was used into its groups once, so a big stock list stays quick
    const groups = new Map<string, [string, number][]>();
    for (const [id, count] of used) {
        if (count > 0) groups.set(groupOf(id), [...(groups.get(groupOf(id)) ?? []), [id, count]]);
    }
    let moved = false;
    for (const [from, amount] of amounts) {
        if (amount === 0) continue;
        const parts: { id: string; holds: number; part: number }[] = [];
        let total = 0;
        for (const [id, count] of groups.get(groupOf(from)) ?? []) {
            const holds = holdsOf(id, from);        // how many of `from` fit in one of this
            if (holds === null) continue;           // a bag and a bottle: can't compare them
            parts.push({ id, holds, part: count * holds });
            total += count * holds;
        }
        if (total <= 0) {
            addTo(into, from, amount);
            continue;
        }
        for (const p of parts) addTo(into, p.id, amount * (p.part / total) / p.holds);
        if (parts.some((p) => p.id !== from)) moved = true;
    }
    return moved;
}

// How many of one format's usable contents fit in another's: a 1.75 L holds 2.33 of a 750 ml. null = can't compare
function holdsOf(id: string, inId: string): number | null {
    if (id === inId) return 1;
    const a = findById(db.formats, id);
    const b = findById(db.formats, inId);
    if (a === null || b === null) return null;
    const ingredientId = findById(db.products, a.productId)?.ingredientId ?? null;
    const inside = convertFor(ingredientId, usableOf(a), a.sizeUnit, b.sizeUnit);
    return inside === null || inside <= 0 || usableOf(b) <= 0 ? null : inside / usableOf(b);
}

function usableOf(format: Format): number {
    return format.unitSize * (format.yieldPercent / 100);
}
