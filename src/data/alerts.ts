// ===== alerts.ts =====
// Things a manager should hear about without going looking:
//     recipes whose ingredient cost is over the target for their type
//     recipes whose cost moved when an invoice changed a price
//     products coming up short on the latest variance report

import { db } from "./storage";
import { summarize, TARGET_COST } from "./costing";
import { priceToday, withPrices } from "./prices";
import { dayOf, today as calendarDay } from "./utils";
import { closedCounts, varianceReport } from "./variance";
import type { Recipe } from "./types";

// How far over target counts as "over" (the same 5 points the recipe page uses)
const MARGIN = 0.05;

// Recipes still in use with a menu price whose ingredient cost % is over target
export function recipesOverTarget(): Recipe[] {
    return db.recipes.filter((recipe) => {
        if (recipe.menuPrice === null || recipe.archived) return false;
        const s = summarize(recipe);
        return !s.loops && s.ingredientRatio !== null && s.ingredientRatio > s.targetCost + MARGIN;
    });
}

// What a recipe cost at one moment, and which ingredients had no price then
export interface CostSnapshot {
    cost: number;
    missing: string;    // names, joined
}

function snapshotOf(recipes: Recipe[]): Map<string, CostSnapshot> {
    const costs = new Map<string, CostSnapshot>();
    for (const recipe of recipes) {
        const s = summarize(recipe);
        // a recipe that loops has no cost to compare
        if (!s.loops) costs.set(recipe.id, { cost: s.ingredientCost, missing: s.missing.join("|") });
    }
    return costs;
}

// Every recipe's ingredient cost right now (to compare after a price change)
export function snapshotCosts(): Map<string, CostSnapshot> {
    return snapshotOf(db.recipes);
}

export interface CostChange {
    recipe: Recipe;
    before: number;
    after: number;
    ratio: number | null;     // ingredient cost % of menu price, after
    overTarget: boolean;
    complete: boolean;        // false = something still has no price, so these are "at least"
}

// What moved since a snapshot, biggest change first (preps are left out: their drinks show the effect)
//     IF an ingredient just got its first price, the drink didn't get pricier: we only learned its cost. Skip it.
export function costChanges(before: Map<string, CostSnapshot>): CostChange[] {
    const changes: CostChange[] = [];
    for (const recipe of db.recipes) {
        if (recipe.type === "Prep") continue;
        const was = before.get(recipe.id);
        if (was === undefined) continue;
        const s = summarize(recipe);
        if (s.loops || was.missing !== s.missing.join("|") || Math.abs(s.ingredientCost - was.cost) < 0.005) continue;
        changes.push({
            recipe, before: was.cost, after: s.ingredientCost, ratio: s.ingredientRatio, complete: s.complete,
            overTarget: s.ingredientRatio !== null && s.ingredientRatio > s.targetCost + MARGIN
        });
    }
    return changes.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
}

export interface ShortProduct {
    formatId: string;
    missing: number;     // units
    dollars: number;
    share: number;       // missing ÷ used
}

export interface Shortages {
    products: ShortProduct[];
    unmatched: number;   // POS items not matched yet (shortages are held back until they are)
}

// Products more than 5% (and $5) short between the last two finished counts
//     IF there's no sales report for the period, nothing to compare
//     IF some POS items aren't matched yet, don't flag products: an unmatched
//         lager would look 100% "missing", which would send someone on a false alarm
export function latestShortages(): Shortages {
    const none: Shortages = { products: [], unmatched: 0 };
    const counts = closedCounts();
    if (counts.length < 2) return none;
    const report = varianceReport(counts.at(-2)!.id, counts.at(-1)!.id);
    if (report === null || report.salesReports === 0) return none;
    if (report.unmatchedSales > 0) return { products: [], unmatched: report.unmatchedSales };
    const short: ShortProduct[] = [];
    for (const row of report.rows) {
        if (row.unitCost === null || row.actual <= 0) continue;
        const dollars = row.variance * row.unitCost;
        const share = row.variance / row.actual;
        if (dollars > 5 && share > 0.05) short.push({ formatId: row.formatId, missing: row.variance, dollars, share });
    }
    return { products: short, unmatched: 0 };
}


// ===== Price changes =====
// What a vendor changed lately, and what it did to the drinks and dishes that use it:
//     "Lime juice $28 → $34 (+21%): Margarita cost 18% → 21%, try $13"
//
// FOR each purchase unit
//     newest price, and the one before it
//     IF the newest is inside the window and the amount moved, it's a change
//     cost every sold recipe twice: now, and pretending the old price is still in force
//     keep the recipes whose cost moved by a cent or more

export interface RecipeImpact {
    recipe: Recipe;
    before: number;             // ingredient cost per serving at the old price
    after: number;              // ...at the new price
    ratioBefore: number | null; // % of menu price
    ratioAfter: number | null;
    overTarget: boolean;        // after the change
    suggested: number;          // price that brings it back to target
    complete: boolean;          // false = something has no price, so these are all "at least"
}

export interface PriceChange {
    purchaseUnitId: string;
    name: string;               // "Lime juice · 1 L case"
    before: number;
    after: number;
    change: number;             // +0.21 = 21% more
    on: string;                 // the day it changed (YYYY-MM-DD)
    recipes: RecipeImpact[];    // biggest cost change first
}

function daysBefore(day: string, days: number): string {
    return new Date(Date.parse(day + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
}

function unitName(purchaseUnitId: string): string {
    const unit = db.purchaseUnits.find((u) => u.id === purchaseUnitId);
    if (!unit) return "A product";
    const format = db.formats.find((f) => f.id === unit.formatId);
    const product = format ? db.products.find((p) => p.id === format.productId) : undefined;
    const size = format ? format.unitSize + " " + format.sizeUnit : "";
    return (product?.name ?? unit.name) + (unit.name ? " · " + unit.name : size ? " · " + size : "");
}

// Ingredient cost per serving of each sold recipe (missing = can't be costed)
function soldCosts(): Map<string, CostSnapshot> {
    return snapshotOf(db.recipes.filter((r) => r.type !== "Prep" && !r.archived && r.menuPrice !== null));
}

export function priceChanges(today: string, days = 30): PriceChange[] {
    const from = daysBefore(today, days);
    const byUnit = new Map<string, typeof db.priceEntries>();
    for (const entry of db.priceEntries) {
        if (entry.amount <= 0) continue;   // a free case isn't a price
        const list = byUnit.get(entry.purchaseUnitId) ?? [];
        list.push(entry);
        byUnit.set(entry.purchaseUnitId, list);
    }
    let now: Map<string, CostSnapshot> | null = null;   // costed once, only if something changed
    const changes: PriceChange[] = [];
    for (const [unitId, list] of byUnit) {
        if (list.length < 2) continue;
        const sorted = [...list].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
        // In today's case size, so a smaller case at a smaller price isn't news
        const newest = { ...sorted.at(-1)!, amount: priceToday(sorted.at(-1)!) };
        const previous = { ...sorted.at(-2)!, amount: priceToday(sorted.at(-2)!) };
        // The day it was here, not in London. After midnight, a night that isn't over yet still counts
        const on = dayOf(newest.recordedAt);
        if (on < from || (on > today && on > calendarDay())) continue;
        if (Math.abs(newest.amount - previous.amount) < 0.005) continue;
        now ??= soldCosts();
        const then = withPrices(new Map([[unitId, previous.amount]]), soldCosts);
        const recipes: RecipeImpact[] = [];
        for (const [recipeId, current] of now) {
            const old = then.get(recipeId);
            if (old === undefined || old.missing !== current.missing || Math.abs(current.cost - old.cost) < 0.01) continue;
            const before = old.cost, after = current.cost;
            const recipe = db.recipes.find((r) => r.id === recipeId)!;
            const price = recipe.menuPrice!;
            const target = TARGET_COST[recipe.type];
            recipes.push({
                recipe, before, after,
                ratioBefore: price > 0 ? before / price : null,
                ratioAfter: price > 0 ? after / price : null,
                overTarget: price > 0 && after / price > target + MARGIN,
                suggested: roundPrice(after / target),
                complete: current.missing === ""
            });
        }
        recipes.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
        changes.push({
            purchaseUnitId: unitId, name: unitName(unitId),
            before: previous.amount, after: newest.amount,
            change: newest.amount / previous.amount - 1,
            on, recipes
        });
    }
    // Newest first; within a day, the biggest jump first
    return changes.sort((a, b) => b.on.localeCompare(a.on) || Math.abs(b.change) - Math.abs(a.change));
}

// Menu prices end in .00, .50 (rounded up, so the target is met)
export function roundPrice(amount: number): number {
    return Math.ceil(amount * 2) / 2;
}
