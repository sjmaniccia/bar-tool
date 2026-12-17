import { beforeEach, describe, expect, test } from "vitest";
import { db, replaceAll, emptyData } from "./storage";
import { exampleData, hasExamples, isExample, removeExamples } from "./examples";
import { summarize } from "./costing";
import { setupSteps } from "./setup";

const TODAY = "2026-11-30";

describe("the worked example a new place starts with", () => {
    beforeEach(() => replaceAll(exampleData(TODAY)));

    test("one drink, start to finish, every name marked (Example)", () => {
        const names = [...db.recipes, ...db.products, ...db.vendors.map((v) => ({ name: v.companyName })), ...db.menus].map((r) => r.name);
        expect(names.length).toBeGreaterThan(5);
        for (const name of names) expect(name).toMatch(/\(Example\)$/);
        expect(db.recipes.map((r) => r.name)).toEqual(["Fresh Lime Juice (Example)", "Simple Syrup (Example)", "Gimlet (Example)"]);
        expect(hasExamples(db)).toBe(true);
    });

    test("the Gimlet is costed through its simple syrup and lime juice", () => {
        const gimlet = db.recipes.find((r) => r.id === "ex-r-gimlet")!;
        const summary = summarize(gimlet);
        // 2 oz gin at $15/L + 0.75 oz lime juice + 0.75 oz simple syrup + a minute of labor
        expect(summary.totalCost).toBeGreaterThan(1);
        expect(summary.totalCost).toBeLessThan(2.5);
        expect(summary.missing).toEqual([]);
        expect(summary.ingredientRatio).toBeGreaterThan(0.05);
        expect(summary.ingredientRatio).toBeLessThan(0.2);
    });

    test("examples don't tick off the owner's setup steps", () => {
        const steps = setupSteps(db, 1, true);
        expect(steps.find((s) => s.id === "recipes")?.done).toBe(false);
        expect(steps.find((s) => s.id === "costs")?.done).toBe(false);
    });

    test("on Free, connecting a register (Pro) isn't a setup step, unless sales are already in", () => {
        const ids = (pro: boolean, data = db) => setupSteps(data, 1, pro).map((s) => s.id);
        expect(ids(true)).toEqual(["recipes", "team", "costs", "sales", "count"]);
        expect(ids(false)).toEqual(["recipes", "team", "costs", "count"]);
        const sold = { ...db, salesImports: [{} as (typeof db.salesImports)[number]] };
        expect(ids(false, sold)).toContain("sales");
    });

    test("removing takes every example out and leaves nothing pointing at them", () => {
        const after = removeExamples(db);
        for (const rows of Object.values(after)) {
            for (const row of rows as { id: string }[]) expect(isExample(row.id)).toBe(false);
        }
        expect(hasExamples(after)).toBe(false);
    });

    test("an example their own recipe uses stays, as theirs", () => {
        db.recipes.push({ ...db.recipes.find((r) => r.id === "ex-r-gimlet")!, id: "r-margarita", name: "Margarita", menuPrice: 13 });
        db.recipeLines.push({ id: "l-m1", recipeId: "r-margarita", ingredientId: "ex-i-limejuice", subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null, amount: 1, unit: "fl oz", countWord: "", note: "" });
        const after = removeExamples(db);
        // Their recipe and its line survive; the lime juice prep and what it's made from come along, renamed
        expect(after.recipes.map((r) => r.name).sort()).toEqual(["Fresh Lime Juice", "Margarita"]);
        expect(after.recipeLines.some((l) => l.id === "l-m1")).toBe(true);
        expect(after.ingredients.map((i) => i.name).sort()).toEqual(["Lime", "Lime juice"]);
        // The made-up prices, products and distributor still go
        expect(after.products).toEqual([]);
        expect(after.priceEntries).toEqual([]);
        expect(after.vendors).toEqual([]);
    });

    test("a count of the example gin goes with it; their other count lines stay", () => {
        db.stockCounts.push({ id: "c-1", name: "Weekly", countedAt: TODAY, status: "closed" });
        db.areas.push({ id: "a-1", name: "Bar" });
        db.formats.push({ id: "f-mine", productId: "p-mine", unitSize: 750, sizeUnit: "ml", packaging: "bottle", yieldPercent: 100, par: 1, barcode: "" });
        db.countLines.push(
            { id: "cl-1", countId: "c-1", areaId: "a-1", formatId: "ex-f-gin", cases: 0, units: 3 },
            { id: "cl-2", countId: "c-1", areaId: "a-1", formatId: "f-mine", cases: 0, units: 2 }
        );
        const after = removeExamples(db);
        expect(after.countLines.map((l) => l.id)).toEqual(["cl-2"]);
        expect(after.stockCounts).toHaveLength(1);
    });

    test("an empty place has no examples to remove", () => {
        expect(hasExamples(emptyData())).toBe(false);
    });
});
