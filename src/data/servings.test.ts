// ===== servings.test.ts =====
// Beer sold by the pint uses pints of malt, not whole batches, and its cost is per pint too.

import { beforeEach, describe, expect, test } from "vitest";
import { addLine, createRecipe, getOrCreateIngredient, updateRecipe } from "./actions";
import { summarize } from "./costing";
import { recordPrice } from "./library";
import { servingsIn } from "./servings";
import { db, replaceAll } from "./storage";
import { sampleData } from "./sampleData";
import { findById } from "./utils";
import { createCount, finishCount } from "./inventory";
import { importSales, varianceReport } from "./variance";
import type { Recipe } from "./types";

const FLOUR = "Pale malt";
let ale = "";
const recipe = () => findById(db.recipes, ale)!;
const of = (r: Partial<Recipe>) => servingsIn({ type: "Beer", yieldAmount: 5, yieldUnit: "gal", glass: "", ...r });

// A 5 gallon beer with 10 lb of malt; malt is $50 for a 50 lb bag
beforeEach(() => {
    replaceAll(sampleData());
    db.stockCounts = []; db.countLines = []; db.salesImports = []; db.salesLines = []; db.wasteEntries = [];
    ale = createRecipe("House Ale");
    updateRecipe(ale, { type: "Beer", yieldAmount: 5, yieldUnit: "gal", menuPrice: 6 });
    const malt = getOrCreateIngredient(FLOUR).id;
    addLine(ale, malt, null, 10, "lb");
    db.products.push({ ...db.products[0], id: "p-malt", name: FLOUR, ingredientId: malt });
    db.formats.push({ ...db.formats[0], id: "f-malt", productId: "p-malt", unitSize: 50, sizeUnit: "lb", packaging: "bag", yieldPercent: 100 });
    db.purchaseUnits.push({ ...db.purchaseUnits[0], id: "pu-malt", formatId: "f-malt", unitAmount: 1 });
    recordPrice("pu-malt", 50);
});

test("how many servings a batch makes", () => {
    expect(of({})).toBeCloseTo(40, 1);                                          // a pint, unless it says
    expect(of({ glass: "10 oz tulip" })).toBeCloseTo(64, 1);
    expect(of({ servingAmount: 20, servingUnit: "fl oz" })).toBeCloseTo(32, 1);
    expect(of({ servingAmount: 8, servingUnit: "lb" })).toBeCloseTo(40, 1);     // a size that doesn't fit is ignored
    expect(of({ yieldUnit: "serving", yieldAmount: 4 })).toBe(4);
    expect(of({ type: "Dish", yieldUnit: "dozen", yieldAmount: 2 })).toBe(24);
    expect(of({ type: "Cocktail" })).toBeNull();
});

test("cost, profit and cost % are per pint", () => {
    const s = summarize(recipe());
    expect(s).toMatchObject({ perServing: true, complete: true });
    expect(s.ingredientCost).toBeCloseTo(0.25, 2);      // $10 of malt over 40 pints
    expect(s.profit).toBeCloseTo(5.75, 2);
});

describe("between two counts", () => {
    function report() {
        const a = createCount("a"); finishCount(a, "2026-11-01", "close");
        const b = createCount("b"); finishCount(b, "2026-11-30", "close");
        importSales("Sales", "2026-11-02", "2026-11-28", [{ itemName: "House Ale", quantity: 10, revenue: 60 }]);
        return varianceReport(a, b)!;
    }

    test("10 pints use a quarter of a batch, not 10 batches", () => {
        expect(report().rows.find((r) => r.formatId === "f-malt")!.theoretical).toBeCloseTo(0.05, 3);      // 2.5 lb of a 50 lb bag
    });

    test("with no serving size, it's named instead of guessed", () => {
        updateRecipe(ale, { type: "Cocktail" });
        const r = report();
        expect(r.noServing).toEqual(["House Ale"]);
        expect(r.rows.some((x) => x.formatId === "f-malt")).toBe(false);
        expect(summarize(recipe())).toMatchObject({ perServing: false, profit: null, ingredientRatio: null });
    });
});
