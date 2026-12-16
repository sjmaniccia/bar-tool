// ===== menuEngineering.ts =====
// Which drinks (or dishes) earn their spot on the menu, from what actually sold.
// The classic restaurant method (Kasavana & Smith), done for you:
//
//     POPULAR      sold at least 70% of a fair share (fair share = 1 ÷ number of items)
//     PROFITABLE   earns at least the average $ per sale (weighted by how many sold)
//
//                     profitable     not profitable
//     popular         STAR           PLOWHORSE
//     not popular     PUZZLE         DOG
//
// Compare like with like: cocktails with cocktails, dishes with dishes (a burger
// always "beats" a shot on $ per sale), so it's done one recipe type at a time.

import { db } from "./storage";
import { summarize } from "./costing";
import type { Database, Recipe, RecipeType } from "./types";

export type Quadrant = "star" | "plowhorse" | "puzzle" | "dog";

// In English; screens show them through t() (language.test.ts checks each has its Spanish)
export const QUADRANTS: Record<Quadrant, { label: string; one: string; what: string; advice: string }> = {
    star: {
        label: "Stars", one: "Star", what: "Popular and profitable",
        advice: "Keep them exactly as they are. Put them where eyes land first, and make sure every bartender can make them blind."
    },
    plowhorse: {
        label: "Plowhorses", one: "Plowhorse", what: "Popular, but earn less",
        advice: "Guests love them, so don't cut them. Raise the price a little, or trim the cost (a cheaper well spirit, a smaller garnish)."
    },
    puzzle: {
        label: "Puzzles", one: "Puzzle", what: "Profitable, but few order them",
        advice: "Worth selling more of. Move them up the menu, rename or re-describe them, and have staff suggest them."
    },
    dog: {
        label: "Dogs", one: "Dog", what: "Not popular, not profitable",
        advice: "Make room. Take them off, or rework them into something new."
    }
};

export interface EngineeredItem {
    recipe: Recipe;
    sold: number;
    revenue: number;
    price: number;          // average $ per sale (what guests actually paid)
    cost: number;           // cost per serving (ingredients + labor)
    margin: number;         // price - cost, $ per sale
    mix: number;            // share of all sold in this group (0.12 = 12%)
    quadrant: Quadrant;
}

export interface MenuEngineering {
    type: RecipeType;
    from: string;
    to: string;
    items: EngineeredItem[];    // most sold first
    popularLine: number;        // the mix share that counts as popular
    marginLine: number;         // the average $ per sale
    totalSold: number;
    unmatched: number;          // POS items in the window not matched to a recipe
    unpriced: Recipe[];         // sold, but left out: an ingredient has no price yet
}

function addDays(day: string, days: number): string {
    return new Date(Date.parse(day + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

// Types that had sales in the window, most sold first (for the tabs)
export function engineeredTypes(today: string, days = 30, data: Database = db): RecipeType[] {
    const sold = soldByRecipe(today, days, data).sold;
    const byType = new Map<RecipeType, number>();
    for (const [recipeId, row] of sold) {
        const recipe = data.recipes.find((r) => r.id === recipeId);
        if (!recipe || recipe.type === "Prep") continue;
        byType.set(recipe.type, (byType.get(recipe.type) ?? 0) + row.quantity);
    }
    return [...byType.entries()].sort((a, b) => b[1] - a[1]).map(([type]) => type);
}

// What sold in the last `days` days (reports that fall inside the window), per recipe
function soldByRecipe(today: string, days: number, data: Database) {
    const from = addDays(today, -days), to = addDays(today, -1);
    const ids = new Set(data.salesImports.filter((i) => i.startDate >= from && i.endDate <= to).map((i) => i.id));
    const sold = new Map<string, { quantity: number; revenue: number }>();
    let unmatched = 0;
    for (const line of data.salesLines) {
        if (!ids.has(line.importId) || line.quantity <= 0) continue;
        if (line.recipeId === null) {
            unmatched++;
            continue;
        }
        const row = sold.get(line.recipeId) ?? { quantity: 0, revenue: 0 };
        row.quantity += line.quantity;
        row.revenue += line.revenue;
        sold.set(line.recipeId, row);
    }
    return { from, to, sold, unmatched };
}

// The matrix for one recipe type
//     FOR each recipe of that type that sold
//         IF an ingredient has no price, leave it out (it would look more profitable than it is)
//         the same IF nobody has said how big one serving is
//         price = revenue ÷ sold (or the menu price if the POS sent no $); refunds don't lower it
//         margin = price - cost per serving
//     popular line = 70% × (1 ÷ items); margin line = Σ(margin × sold) ÷ Σ sold
//     sort each item into its quadrant
export function menuEngineering(type: RecipeType, today: string, days = 30, data: Database = db): MenuEngineering {
    const { from, to, sold, unmatched } = soldByRecipe(today, days, data);
    const rows: Omit<EngineeredItem, "mix" | "quadrant">[] = [];
    const unpriced: Recipe[] = [];
    for (const [recipeId, row] of sold) {
        const recipe = data.recipes.find((r) => r.id === recipeId);
        if (!recipe || recipe.type !== type) continue;
        let cost = 0;
        try {
            const summary = summarize(recipe);
            if (!summary.complete || !summary.perServing) {
                unpriced.push(recipe);
                continue;
            }
            cost = summary.totalCost;
        } catch {
            continue;   // a loop can't be costed
        }
        const price = row.revenue > 0 ? row.revenue / row.quantity : recipe.menuPrice ?? 0;
        rows.push({ recipe, sold: row.quantity, revenue: row.revenue, price, cost, margin: price - cost });
    }
    const totalSold = rows.reduce((sum, r) => sum + r.sold, 0);
    const popularLine = rows.length > 0 ? 0.7 / rows.length : 0;
    const marginLine = totalSold > 0 ? rows.reduce((sum, r) => sum + r.margin * r.sold, 0) / totalSold : 0;
    const items = rows.map((r) => {
        const mix = totalSold > 0 ? r.sold / totalSold : 0;
        const popular = mix >= popularLine;
        const profitable = r.margin >= marginLine;
        const quadrant: Quadrant = popular ? (profitable ? "star" : "plowhorse") : (profitable ? "puzzle" : "dog");
        return { ...r, mix, quadrant };
    }).sort((a, b) => b.sold - a.sold);
    return { type, from, to, items, popularLine, marginLine, totalSold, unmatched, unpriced };
}
