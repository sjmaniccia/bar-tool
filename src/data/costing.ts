// ===== costing.ts =====
// All the cost math in one place. Screens use these functions; nothing here draws.
//
// A SOURCE is somewhere an ingredient can come from:
//     { kind: "unit", unit }       buy it: a purchase unit ("case of 6 Tito's 1.75 L from RNDC")
//     { kind: "recipe", recipe }   make it: an in-house recipe ("Fresh lime juice")
//
// Which source a recipe line uses:
//     the line's own choice, ELSE the ingredient's house choice, ELSE the cheapest (an estimate)
//
// NO PRICE IS NOT $0. A product nobody has priced yet costs "unknown" (null), never free:
//     it can't win "cheapest", and any recipe using it is marked not complete.
//     A recipe that isn't complete costs AT LEAST what's shown (screens write "$1.32+").
//     The example location's prices are made up, so they only count when an example recipe is
//     being costed. In anyone's own recipe they're "no price yet", like any missing price.
//     The one exception: an ingredient someone marked "don't cost this" (water, ice) really is $0.
//
// A RECIPE THAT USES ITSELF (two phones with no signal can make one between them) can't be costed.
//     The line that goes in a circle counts as "can't be worked out", like a missing price, so every
//     screen keeps working. summarize() says so in `loops`, and the recipe's page tells you.

import { db } from "./storage";
import { currentEntry, currentPrice } from "./prices";
import { isExample } from "./examples";
import { servingsIn } from "./servings";
import { convert } from "./units";
import { findById, formatAmount } from "./utils";
import type { Format, Ingredient, Product, PurchaseUnit, Recipe, RecipeLine } from "./types";
import { t } from "../language";
import { countText, sizeText } from "./lineText";

// A source is one of two shapes; `kind` tells you which
export type Source =
    | { kind: "unit"; unit: PurchaseUnit }
    | { kind: "recipe"; recipe: Recipe };

export type PickReason = "chosen" | "house" | "cheapest";


// ===== Conversions =====

// Convert an amount for one ingredient
//     IF the units are the same kind, convert normally
//     ELSE try each of the ingredient's own conversions, in either direction
// e.g. 2 each of Lemon -> lb, using "1 each = 0.25 lb": 2 × 0.25 = 0.5 lb
export function convertFor(ingredientId: string | null, amount: number, fromUnit: string, toUnit: string): number | null {
    const direct = convert(amount, fromUnit, toUnit);
    if (direct !== null) {
        return direct;
    }
    for (const c of db.ingredientConversions) {
        if (c.ingredientId !== ingredientId) {
            continue;
        }
        const forward = convert(amount, fromUnit, c.fromUnit);
        if (forward !== null) {
            const result = convert(forward * c.toAmount / c.fromAmount, c.toUnit, toUnit);
            if (result !== null) return result;
        }
        const backward = convert(amount, fromUnit, c.toUnit);
        if (backward !== null) {
            const result = convert(backward * c.fromAmount / c.toAmount, c.fromUnit, toUnit);
            if (result !== null) return result;
        }
    }
    return null;
}


// ===== Sources =====

export function formatOf(unit: PurchaseUnit): Format | null {
    return findById(db.formats, unit.formatId);
}
export function productOf(unit: PurchaseUnit): Product | null {
    const format = formatOf(unit);
    return format === null ? null : findById(db.products, format.productId);
}

// Everything an ingredient can come from: purchase units you buy and recipes that make it
export function sourcesFor(ingredientId: string): Source[] {
    const sources: Source[] = [];
    for (const product of db.products) {
        if (product.ingredientId !== ingredientId) continue;
        for (const format of db.formats) {
            if (format.productId !== product.id) continue;
            for (const unit of db.purchaseUnits) {
                if (unit.formatId === format.id) {
                    sources.push({ kind: "unit", unit });
                }
            }
        }
    }
    for (const recipe of db.recipes) {
        if (recipe.producesIngredientId === ingredientId) {
            sources.push({ kind: "recipe", recipe });
        }
    }
    return sources;
}

// A value that identifies a source in a dropdown: "unit:<id>" or "recipe:<id>"
export function sourceKey(source: Source): string {
    return source.kind === "unit" ? "unit:" + source.unit.id : "recipe:" + source.recipe.id;
}

// "1.75 L bottle"
export function formatName(format: Pick<Format, "unitSize" | "sizeUnit" | "packaging">): string {
    // "1 each each" reads badly: skip the packaging when it repeats the unit
    const packaging = format.packaging && format.packaging !== format.sizeUnit ? " " + format.packaging : "";
    return formatAmount(format.unitSize) + " " + format.sizeUnit + packaging;
}

// "Tito's · 1750 ml bottle · case of 6 · RNDC"  or  "Fresh lime juice (made in-house)"
//     Shown on screens, so in the person's language ("botella de 750 ml")
export function sourceName(source: Source): string {
    if (source.kind === "recipe") {
        return t("{name} (made in-house)", { name: source.recipe.name });
    }
    const unit = source.unit;
    const format = formatOf(unit);
    const vendor = findById(db.vendors, unit.vendorId);
    const word = countText(unit.name, 1);       // "caja" in Spanish
    const buy = unit.unitAmount === 1 ? word : t("{name} of {n}", { name: word, n: unit.unitAmount });
    return [productOf(unit)?.name ?? "?", format ? sizeText(format) : "?", buy, vendor?.companyName]
        .filter(Boolean)
        .join(" · ");
}

// The unit a source is measured in
export function sourceUnit(source: Source): string {
    return source.kind === "unit" ? (formatOf(source.unit)?.sizeUnit ?? "") : source.recipe.yieldUnit;
}

// A cost, and whether every price behind it is known
//     complete false = something has no price, so the real cost is at least this much
export interface KnownCost {
    cost: number;
    complete: boolean;
}

// How many batches (or cases) one `unit` uses up, or null if the units can't be converted
//     PURCHASE UNIT: 1 ÷ (unit amount × size × yield %)     e.g. 1 ml of a 6 × 1.75 L case = 1 ÷ 10,500
//     RECIPE:        1 ÷ what the batch makes
function sharePerUnit(source: Source, unit: string, ingredientId: string | null): number | null {
    const format = source.kind === "unit" ? formatOf(source.unit) : null;
    if (source.kind === "unit" && format === null) return null;
    const makes = source.kind === "recipe" ? source.recipe.yieldAmount
        : source.unit.unitAmount * format!.unitSize * (format!.yieldPercent / 100);
    if (makes <= 0) return null;
    const converted = convertFor(ingredientId, 1, unit, sourceUnit(source));
    return converted === null ? null : converted / makes;
}

// The recipe being costed is the first one in `inProgress` (the ones it uses come after it).
// Starting from a line, that's the line's own recipe.
function startedFrom(line: RecipeLine, inProgress: Set<string>): Set<string> {
    return inProgress.size > 0 ? inProgress : new Set([line.recipeId]);
}

// A purchase unit's price, or null if there's no price to go by
//     IF the newest price is one of the made-up example ones:
//         it counts for an example recipe, or with no recipe at all (the product's own page)
//         ELSE it's the same as no price
function usablePrice(unitId: string, inProgress: Set<string>): number | null {
    const costing = [...inProgress][0];
    if (costing !== undefined && !isExample(costing) && isExample(unitId) && isExample(currentEntry(unitId)?.id ?? "")) return null;
    const price = currentPrice(unitId);
    return price <= 0 ? null : price;
}

// What one `unit` of an ingredient costs from this source, or null if it can't be worked out
//     IF the units can't be converted, null
//     PURCHASE UNIT: price × share of it used      IF it has no price, null (not $0)
//     RECIPE: batch cost × share of the batch used     IF it's already being costed further up, null (a loop)
export function knownCostPerUnit(source: Source, unit: string, ingredientId: string | null, inProgress = new Set<string>()): KnownCost | null {
    const share = sharePerUnit(source, unit, ingredientId);
    if (share === null) return null;
    if (source.kind === "unit") {
        const price = usablePrice(source.unit.id, inProgress);
        return price === null ? null : { cost: price * share, complete: true };
    }
    if (inProgress.has(source.recipe.id)) return null;
    // Recursion: costing the ingredient means costing the recipe that makes it
    const batch = batchCost(source.recipe.id, inProgress);
    return { cost: batch.cost * share, complete: batch.complete };
}

// Is `a` the better pick? A cost we fully know beats one we don't; after that, the lower one wins
export function beats(a: KnownCost, b: KnownCost | null): boolean {
    if (b === null) return true;
    return a.complete === b.complete ? a.cost < b.cost : a.complete;
}

function findSource(kind: "unit" | "recipe", id: string | null): Source | null {
    if (kind === "unit") {
        const unit = findById(db.purchaseUnits, id);
        return unit === null ? null : { kind: "unit", unit };
    }
    const recipe = findById(db.recipes, id);
    return recipe === null ? null : { kind: "recipe", recipe };
}

// The house source for an ingredient, or null
export function houseSource(ingredient: Ingredient): Source | null {
    return findSource("unit", ingredient.housePurchaseUnitId) ?? findSource("recipe", ingredient.houseRecipeId);
}

// The cheapest source that can be priced in `unit`
//     ELSE the first one that could be used once it has a price (so usage can still be traced)
//     ELSE one that would go in a circle (only so it can be pointed out), ELSE null
function cheapestSource(ingredientId: string, unit: string, inProgress: Set<string>): Source | null {
    let best: Source | null = null;
    let bestCost: KnownCost | null = null;
    let unpriced: Source | null = null;
    let circle: Source | null = null;
    for (const source of sourcesFor(ingredientId)) {
        const cost = knownCostPerUnit(source, unit, ingredientId, inProgress);
        if (cost !== null && beats(cost, bestCost)) {
            best = source;
            bestCost = cost;
        }
        if (cost !== null || sharePerUnit(source, unit, ingredientId) === null) continue;
        if (source.kind === "recipe" && inProgress.has(source.recipe.id)) circle ??= source;
        else unpriced ??= source;
    }
    return best ?? unpriced ?? circle;
}

// Which source a recipe line uses, and why (null if the ingredient has no sources yet)
export function sourceForLine(line: RecipeLine, inProgress = new Set<string>()): { source: Source; reason: PickReason } | null {
    const chosen = findSource("unit", line.choicePurchaseUnitId) ?? findSource("recipe", line.choiceRecipeId);
    if (chosen !== null) {
        return { source: chosen, reason: "chosen" };
    }
    const ingredient = findById(db.ingredients, line.ingredientId);
    if (ingredient === null) return null;
    const house = houseSource(ingredient);
    if (house !== null) {
        return { source: house, reason: "house" };
    }
    const cheapest = cheapestSource(ingredient.id, line.unit, startedFrom(line, inProgress));
    return cheapest === null ? null : { source: cheapest, reason: "cheapest" };
}


// ===== Recipe ingredient cost =====

export function linesFor(recipeId: string): RecipeLine[] {
    return db.recipeLines.filter((line) => line.recipeId === recipeId);
}

// Did someone say not to cost this line's ingredient? (water, ice: $0 on purpose, not a missing price)
export function isNotCosted(line: RecipeLine): boolean {
    return findById(db.ingredients, line.ingredientId)?.noCost === true;
}

// The in-house recipe behind a line (a sub-recipe line, or an ingredient made in-house), or null
//     IF the line isn't costed, null: the labor and prices behind it don't count either
//     inProgress = the recipes being costed, the one asked about first (it decides whether example prices count)
function recipeBehindLine(line: RecipeLine, inProgress: Set<string>): Recipe | null {
    if (line.subRecipeId !== null) {
        return findById(db.recipes, line.subRecipeId);
    }
    if (isNotCosted(line)) return null;
    const pick = sourceForLine(line, inProgress);
    return pick !== null && pick.source.kind === "recipe" ? pick.source.recipe : null;
}

// How much of a recipe's batch one line uses (e.g. 1 fl oz of an 8 fl oz batch = 1/8), or null
function shareOfBatch(line: RecipeLine, recipe: Recipe): number | null {
    if (recipe.yieldAmount <= 0) return null;
    const amount = convertFor(line.ingredientId, line.amount, line.unit, recipe.yieldUnit);
    return amount === null ? null : amount / recipe.yieldAmount;
}

// Where one line comes from: its sub-recipe, or the source picked for its ingredient
function lineSource(line: RecipeLine, inProgress: Set<string>): Source | null {
    if (line.ingredientId !== null) return sourceForLine(line, inProgress)?.source ?? null;
    const sub = findById(db.recipes, line.subRecipeId);
    return sub === null ? null : { kind: "recipe", recipe: sub };
}

// Ingredient cost of one line, or null if it can't be priced yet ($0 if it isn't costed)
export function lineKnownCost(line: RecipeLine, inProgress = new Set<string>()): KnownCost | null {
    if (isNotCosted(line)) return { cost: 0, complete: true };
    const source = lineSource(line, inProgress);
    if (source === null) return null;
    const perUnit = knownCostPerUnit(source, line.unit, line.ingredientId, startedFrom(line, inProgress));
    return perUnit === null ? null : { cost: perUnit.cost * line.amount, complete: perUnit.complete };
}

// Just the number
export function lineIngredientCost(line: RecipeLine, inProgress = new Set<string>()): number | null {
    return lineKnownCost(line, inProgress)?.cost ?? null;
}

// Why a line has no cost, for the note beside it ("" = it has one)
//     it leads back to its own recipe -> "loop"
//     no product or prep makes it -> "source"; the units don't convert -> "conversion"; ELSE "price"
export function whyNoCost(line: RecipeLine): "" | "loop" | "source" | "conversion" | "price" {
    if (lineLoops(line)) return "loop";
    if (lineIngredientCost(line) !== null) return "";
    const source = lineSource(line, new Set());
    if (source === null) return line.ingredientId !== null && sourcesFor(line.ingredientId).length > 0 ? "conversion" : "source";
    return sharePerUnit(source, line.unit, line.ingredientId) === null ? "conversion" : "price";
}

// Ingredient cost of one whole batch = add up every line that can be priced
//     IF a line can't be priced, the total isn't complete
//     (knownCostPerUnit never asks for one that's already being costed further up)
function batchCost(recipeId: string, inProgress: Set<string>): KnownCost {
    inProgress.add(recipeId);
    const total: KnownCost = { cost: 0, complete: true };
    for (const line of linesFor(recipeId)) {
        const known = lineKnownCost(line, inProgress);
        total.cost += known?.cost ?? 0;
        if (known === null || !known.complete) total.complete = false;
    }
    inProgress.delete(recipeId);
    return total;
}

// Just the number
export function recipeIngredientCost(recipeId: string, inProgress = new Set<string>()): number {
    return batchCost(recipeId, inProgress).cost;
}


// ===== Labor =====

// Labor of one line: its share of the in-house recipe behind it (0 for bought ingredients)
// e.g. 1 fl oz of an 8 fl oz lime juice batch that takes $1.60 of labor = $0.20
export function lineLaborCost(line: RecipeLine, inProgress = new Set<string>()): number {
    const started = startedFrom(line, inProgress);
    const behind = recipeBehindLine(line, started);
    if (behind === null) return 0;
    const share = shareOfBatch(line, behind);
    return share === null ? 0 : recipeLaborCost(behind.id, started) * share;
}

// Labor of one whole batch = own labor (wage × minutes ÷ 60) + every line's labor share
//     IF this recipe is already being added up further up, it's a loop: 0, so nothing counts twice
export function recipeLaborCost(recipeId: string, inProgress = new Set<string>()): number {
    if (inProgress.has(recipeId)) return 0;
    const recipe = findById(db.recipes, recipeId);
    if (recipe === null) return 0;
    inProgress.add(recipeId);
    let total = recipe.laborWage !== null && recipe.laborMinutes !== null
        ? recipe.laborWage * recipe.laborMinutes / 60
        : 0;
    for (const line of linesFor(recipeId)) {
        total += lineLaborCost(line, inProgress);
    }
    inProgress.delete(recipeId);
    return total;
}


// ===== Everything a recipe page needs, in one object =====

// Target cost % per type, used for the suggested price
// (typical: cocktails 18-24%, draft beer 20-25%, food 28-35%)
// FIXME: Let the user set their own targets.
export const TARGET_COST: Record<Recipe["type"], number> = {
    Cocktail: 0.20,
    Beer: 0.25,
    Dish: 0.30,
    Prep: 0.30
};

export interface RecipeSummary {
    perServing: boolean;        // true if measured in servings
    divisor: number;            // what costs are divided by: servings, or the yield amount
    ingredientCost: number;     // per serving (or per yield unit)
    laborCost: number;
    totalCost: number;
    batchIngredientCost: number;
    batchLaborCost: number;
    menuPrice: number | null;
    profit: number | null;      // menu price - total cost
    ingredientRatio: number | null;
    laborRatio: number | null;
    totalRatio: number | null;
    suggestedPrice: number;     // ingredient cost ÷ target %
    targetCost: number;
    missing: string[];          // ingredients with no price yet
    complete: boolean;          // false = something is missing: costs are "at least", profit is "at most"
    loops: boolean;             // true = it uses itself somewhere, so it can't be costed until that's fixed
}

export function summarize(recipe: Recipe): RecipeSummary {
    const batchIngredientCost = recipeIngredientCost(recipe.id);
    const batchLaborCost = recipeLaborCost(recipe.id);
    // Per serving IF it's known how many it makes, ELSE per fl oz (or lb...)
    //     A prep isn't sold, so it stays per fl oz. A price per glass can't be compared with a cost
    //     per fl oz, so then there's no profit or cost % to show.
    const servings = recipe.type === "Prep" && recipe.yieldUnit !== "serving" ? null : servingsIn(recipe);
    const divisor = servings ?? (recipe.yieldAmount > 0 ? recipe.yieldAmount : 1);
    const ingredientCost = batchIngredientCost / divisor;
    const laborCost = batchLaborCost / divisor;
    const totalCost = ingredientCost + laborCost;
    const menuPrice = recipe.menuPrice !== null && recipe.menuPrice > 0 ? recipe.menuPrice : null;
    const price = servings === null ? null : menuPrice;
    const targetCost = TARGET_COST[recipe.type];
    const missing = [...new Set(missingPrices(recipe.id))];   // each name once
    return {
        perServing: servings !== null,
        divisor,
        ingredientCost,
        laborCost,
        totalCost,
        batchIngredientCost,
        batchLaborCost,
        menuPrice,
        profit: price === null ? null : price - totalCost,
        ingredientRatio: price === null ? null : ingredientCost / price,
        laborRatio: price === null ? null : laborCost / price,
        totalRatio: price === null ? null : totalCost / price,
        suggestedPrice: ingredientCost / targetCost,
        targetCost,
        missing,
        complete: missing.length === 0,
        loops: missing.length > 0 && usesItself(recipe.id)      // a loop always leaves something missing
    };
}

// Names of ingredients (or sub-recipes) that can't be priced yet, here or in anything this recipe uses
//     visited = every recipe looked at (each once); above = the ones that led here, the one asked about first
export function missingPrices(recipeId: string, visited = new Set<string>(), above: string[] = []): string[] {
    const missing: string[] = [];
    if (visited.has(recipeId)) return missing;
    visited.add(recipeId);
    const path = [...above, recipeId];
    for (const line of linesFor(recipeId)) {
        const inProgress = new Set(path);
        if (lineIngredientCost(line, inProgress) === null) {
            missing.push(findById(db.ingredients, line.ingredientId)?.name ?? findById(db.recipes, line.subRecipeId)?.name ?? "?");
            continue;
        }
        const behind = recipeBehindLine(line, inProgress);
        if (behind !== null) {
            missing.push(...missingPrices(behind.id, visited, path));
        }
    }
    return missing;
}


// ===== Loop checks =====
// A recipe must never end up using itself, directly or through in-house sources.
// The screens check before saving (usesRecipe, ingredientMakesLoop, recipeUsesIngredient), but two
// phones with no signal can each save a fine change that makes a loop once they meet.

// Does this line lead back to its own recipe, through the sources it really uses?
//     FOLLOW the recipe behind the line, then the ones behind ITS lines, each once
export function lineLoops(line: RecipeLine): boolean {
    const first = recipeBehindLine(line, new Set([line.recipeId]));
    const toFollow = first === null ? [] : [first.id];
    const followed = new Set<string>();
    while (toFollow.length > 0) {
        const recipeId = toFollow.pop()!;
        if (recipeId === line.recipeId) return true;
        if (followed.has(recipeId)) continue;
        followed.add(recipeId);
        for (const next of linesFor(recipeId)) {
            const behind = recipeBehindLine(next, new Set([line.recipeId, recipeId]));
            if (behind !== null) toFollow.push(behind.id);
        }
    }
    return false;
}

// Does this recipe use itself right now?
export function usesItself(recipeId: string): boolean {
    return linesFor(recipeId).some(lineLoops);
}

// Does recipeId use targetId anywhere down the chain?
export function usesRecipe(recipeId: string, targetId: string, visited = new Set<string>()): boolean {
    if (recipeId === targetId) return true;
    if (visited.has(recipeId)) return false;
    visited.add(recipeId);
    for (const line of linesFor(recipeId)) {
        if (line.subRecipeId !== null && usesRecipe(line.subRecipeId, targetId, visited)) return true;
        if (line.ingredientId !== null) {
            for (const source of sourcesFor(line.ingredientId)) {
                if (source.kind === "recipe" && usesRecipe(source.recipe.id, targetId, visited)) return true;
            }
        }
    }
    return false;
}

// Would adding this ingredient to this recipe make a loop?
export function ingredientMakesLoop(ingredientId: string, recipeId: string): boolean {
    return sourcesFor(ingredientId).some((source) => source.kind === "recipe" && usesRecipe(source.recipe.id, recipeId));
}

// Would letting this recipe make this ingredient create a loop?
export function recipeUsesIngredient(recipeId: string, ingredientId: string, visited = new Set<string>()): boolean {
    if (visited.has(recipeId)) return false;
    visited.add(recipeId);
    for (const line of linesFor(recipeId)) {
        if (line.ingredientId === ingredientId) return true;
        if (line.subRecipeId !== null && recipeUsesIngredient(line.subRecipeId, ingredientId, visited)) return true;
        if (line.ingredientId !== null) {
            for (const source of sourcesFor(line.ingredientId)) {
                if (source.kind === "recipe" && recipeUsesIngredient(source.recipe.id, ingredientId, visited)) return true;
            }
        }
    }
    return false;
}
