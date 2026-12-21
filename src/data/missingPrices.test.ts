// ===== missingPrices.test.ts =====
// A product with no price costs "unknown", never $0. These check that every total knows the difference.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { atLeast, findById, formatPercent } from "./utils";
import { lineIngredientCost, sourceForLine, summarize, whyNoCost } from "./costing";
import { ingredientCost } from "./library";
import { menuStats } from "./menus";
import { menuEngineering } from "./menuEngineering";
import { costChanges, priceChanges, snapshotCosts } from "./alerts";
import { addPrice } from "./prices";
import { createEvent, eventMath, updateEvent } from "./events";
import { addWaste, varianceReport, wasteTotal } from "./variance";
import { countTotals, shelfValue } from "./inventory";
import { createOrder, orderPriced, setOrderQuantity } from "./purchasing";
import { recipesCsv } from "./backup";
import { addRecipeUsage, emptyUsage } from "./usage";

beforeEach(() => {
    Object.assign(db, sampleData());
});

const recipe = (id: string) => findById(db.recipes, id)!;
const rumLine = () => db.recipeLines.find((l) => l.id === "l-3")!;
const rum = () => findById(db.ingredients, rumLine().ingredientId)!;

// Take every price off one purchase unit
function unprice(unitId: string) {
    db.priceEntries = db.priceEntries.filter((p) => p.purchaseUnitId !== unitId);
}

// ...or off every way to buy the rum
function unpriceRum() {
    for (const unit of db.purchaseUnits) if (unit.formatId === "f-rum") unprice(unit.id);
}

describe("costing", () => {
    test("a house choice with no price is missing, not free", () => {
        unprice("pu-rum-case");
        const s = summarize(recipe("r-daiquiri"));
        expect(lineIngredientCost(rumLine())).toBeNull();
        expect(whyNoCost(rumLine())).toBe("price");
        expect(s.missing).toEqual([rum().name]);
        expect(s.complete).toBe(false);
    });

    test("a new vendor with no price yet can't win \"cheapest\"", () => {
        rum().housePurchaseUnitId = null;
        const before = summarize(recipe("r-daiquiri")).ingredientCost;
        // Listed first, so it would be picked if it counted as $0
        db.purchaseUnits.unshift({ ...findById(db.purchaseUnits, "pu-rum-case")!, id: "pu-new-vendor" });
        const s = summarize(recipe("r-daiquiri"));
        expect(s.ingredientCost).toBeCloseTo(before);
        expect(s.complete).toBe(true);
        expect(ingredientCost(rum())!.source).toMatchObject({ unit: { id: "pu-rum-case" } });
    });

    test("a prep made from something with no price can't win \"cheapest\" either", () => {
        // Lime juice: buy it at a real price, or press limes that nobody has priced
        const juice = findById(db.ingredients, "i-limejuice")!;
        juice.houseRecipeId = null;
        juice.housePurchaseUnitId = null;
        unprice("pu-lime");
        const line = db.recipeLines.find((l) => l.recipeId === "r-daiquiri" && l.ingredientId === "i-limejuice")!;
        expect(sourceForLine(line)!.source).toMatchObject({ kind: "unit", unit: { id: "pu-limejuice" } });
        expect(summarize(recipe("r-daiquiri")).complete).toBe(true);
    });

    test("a missing price inside a prep reaches the drink, named once", () => {
        unprice("pu-lime");
        const s = summarize(recipe("r-daiquiri"));
        expect(s.complete).toBe(false);
        expect(s.missing).toEqual([findById(db.ingredients, "i-lime")!.name]);
    });

    test("usage still follows a product with no price: bottles are counted without it", () => {
        rum().housePurchaseUnitId = null;
        unpriceRum();
        const usage = emptyUsage();
        addRecipeUsage("r-daiquiri", 10, usage);
        expect(usage.units.get("f-rum")).toBeGreaterThan(0);
        expect(usage.problems.size).toBe(0);
    });

    test("an ingredient whose house choice has no price shows no cost", () => {
        unprice("pu-rum-case");
        expect(ingredientCost(rum())).toBeNull();
    });

    test("incomplete costs are written as at least", () => {
        expect(atLeast(1.32, true)).toBe("$1.32");
        expect(atLeast(1.32, false)).toBe("$1.32+");
        expect(atLeast(0.12, false, formatPercent)).toBe("12.0%+");
        expect(atLeast(0, false)).toBe("—");
    });
});

describe("menus and alerts", () => {
    // Only the Daiquiri has this: an ingredient nobody sells yet
    function addMint() {
        db.ingredients.push({ id: "i-mint", name: "Mint", housePurchaseUnitId: null, houseRecipeId: null });
        db.recipeLines.push({ ...rumLine(), id: "l-mint", ingredientId: "i-mint", amount: 1, unit: "each" });
    }

    test("menu averages leave out the unpriced drink, and say so", () => {
        addMint();
        const margarita = summarize(recipe("r-margarita"));
        const stats = menuStats("m-fall");
        expect(stats).toMatchObject({ priced: 1, unpriced: 1 });
        expect(stats.averageCostRatio).toBeCloseTo(margarita.ingredientRatio!);
        expect(stats.averageProfit).toBeCloseTo(margarita.profit!);
    });

    test("menu engineering doesn't rank a drink it can't cost", () => {
        const all = menuEngineering("Cocktail", "2026-11-20");
        expect(all.unpriced).toEqual([]);
        addMint();
        const m = menuEngineering("Cocktail", "2026-11-20");
        expect(m.unpriced.map((r) => r.id)).toEqual(["r-daiquiri"]);
        expect(m.items.length).toBe(all.items.length - 1);
    });

    test("an ingredient's first price isn't a price jump", () => {
        unprice("pu-rum-case");
        const before = snapshotCosts();
        addPrice("pu-rum-case", 210, "2026-11-20");
        expect(costChanges(before)).toEqual([]);
        // A real change after that is
        const priced = snapshotCosts();
        addPrice("pu-rum-case", 252, "2026-11-21");
        expect(costChanges(priced).find((c) => c.recipe.id === "r-daiquiri")).toMatchObject({ complete: true });
    });

    test("a price change still shows on a drink with something else missing, marked as at least", () => {
        addMint();
        addPrice("pu-rum-case", 252, "2026-11-20T15:00:00Z");
        const change = priceChanges("2026-11-29").find((c) => c.purchaseUnitId === "pu-rum-case")!;
        expect(change.recipes.find((r) => r.recipe.id === "r-daiquiri")!.complete).toBe(false);
    });

    test("the spreadsheet leaves the cost blank and names what's missing", () => {
        addMint();
        const row = recipesCsv().split(/\r?\n/).find((l) => l.startsWith("Daiquiri,"))!;
        expect(row.split(",")[2]).toBe("");
        expect(row).toContain("Mint");
    });
});

describe("events, waste, counts and orders", () => {
    test("an event says what its cost leaves out, and when the charge is a low guess", () => {
        const id = createEvent("Party", "2026-12-20");
        updateEvent(id, { drinks: [{ recipeId: "r-daiquiri", share: 1 }] });
        const event = findById(db.events, id)!;
        expect(eventMath(event)).toMatchObject({ missing: [], priceGuessLow: false });
        unprice("pu-rum-case");
        expect(eventMath(event)).toMatchObject({ missing: [rum().name], priceGuessLow: false });   // it has a menu price
        recipe("r-daiquiri").menuPrice = null;
        expect(eventMath(event).priceGuessLow).toBe(true);
    });

    test("the sold vs used report names products with no price", () => {
        expect(varianceReport("c-0", "c-1")!.unpriced).toEqual([]);
        unpriceRum();
        expect(varianceReport("c-0", "c-1")!.unpriced).toContain("f-rum");
    });

    test("waste totals count what they leave out", () => {
        db.wasteEntries = [];
        const entry = { date: "2026-11-20", reason: "spill" as const, note: "", recipeId: null, kind: "product" as const, quantity: 1 };
        addWaste({ ...entry, formatId: "f-rum" });
        expect(wasteTotal(db.wasteEntries).value).toBeCloseTo(17.5);
        unpriceRum();
        expect(wasteTotal(db.wasteEntries)).toEqual({ value: 0, unpriced: 1 });
    });

    test("the shelf's value and an order's total are at least, with a price missing", () => {
        const order = createOrder("v-sg")!;
        setOrderQuantity(order, "pu-rum-case", 2);
        expect(orderPriced(order)).toBe(true);
        expect(shelfValue(countTotals("c-1"))).not.toContain("+");
        unpriceRum();
        expect(orderPriced(order)).toBe(false);
        expect(shelfValue(countTotals("c-1"))).toContain("+");
    });
});
