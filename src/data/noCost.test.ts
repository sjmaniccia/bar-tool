// ===== noCost.test.ts =====
// "Don't cost this" (water, ice): $0 on purpose, which is different from a missing price.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { findById } from "./utils";
import { lineKnownCost, summarize, whyNoCost } from "./costing";
import { setNoCost } from "./library";
import { planCopy } from "./placeCopy";
import { addRecipeUsage, emptyUsage } from "./usage";
import { countTotals, unitCost } from "./inventory";
import { wasteValue } from "./variance";

const daiquiri = () => summarize(findById(db.recipes, "r-daiquiri")!);
const waterLine = () => findById(db.recipeLines, "l-water")!;

// A Daiquiri with a splash of water, which nobody sells
beforeEach(() => {
    Object.assign(db, sampleData());
    db.ingredients.push({ id: "i-water", name: "Water", housePurchaseUnitId: null, houseRecipeId: null });
    db.recipeLines.push({ ...db.recipeLines.find((l) => l.recipeId === "r-daiquiri")!, id: "l-water", ingredientId: "i-water", subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null });
});

describe("recipes", () => {
    test("marking water completes the cost without changing it, and it can be undone", () => {
        const before = daiquiri();
        expect(before).toMatchObject({ complete: false, missing: ["Water"] });
        setNoCost("i-water", true);
        expect(daiquiri()).toMatchObject({ complete: true, missing: [], ingredientCost: before.ingredientCost });
        expect(lineKnownCost(waterLine())).toEqual({ cost: 0, complete: true });
        expect(whyNoCost(waterLine())).toBe("");
        setNoCost("i-water", false);
        expect(daiquiri().complete).toBe(false);
        expect("noCost" in JSON.parse(JSON.stringify(findById(db.ingredients, "i-water")))).toBe(false);
    });

    test("water inside a prep completes the drink too", () => {
        db.recipeLines = db.recipeLines.filter((l) => l.id !== "l-water" || (l.recipeId = "r-limejuice"));
        expect(daiquiri().missing).toEqual(["Water"]);
        setNoCost("i-water", true);
        expect(daiquiri().complete).toBe(true);
    });

    test("other missing prices still show", () => {
        setNoCost("i-water", true);
        db.priceEntries = db.priceEntries.filter((p) => p.purchaseUnitId !== "pu-rum-case");
        expect(daiquiri().complete).toBe(false);
    });

    test("an ingredient made in-house brings no cost, labor or missing prices along", () => {
        db.priceEntries = db.priceEntries.filter((p) => p.purchaseUnitId !== "pu-lime");
        const before = daiquiri();
        expect(before.laborCost).toBeGreaterThan(0);
        setNoCost("i-water", true);
        setNoCost("i-limejuice", true);
        const after = daiquiri();
        expect(after.complete).toBe(true);
        expect(after.laborCost).toBeLessThan(before.laborCost);
    });
});

describe("the rest of the app", () => {
    test("sold vs used doesn't complain about water, but still follows a real bottle", () => {
        const before = emptyUsage();
        addRecipeUsage("r-daiquiri", 10, before);
        expect([...before.problems]).toEqual(["Water"]);
        setNoCost("i-water", true);
        setNoCost("i-rum", true);
        const after = emptyUsage();
        addRecipeUsage("r-daiquiri", 10, after);
        expect(after.problems.size).toBe(0);
        expect(after.units.get("f-rum")).toBe(before.units.get("f-rum"));
    });

    test("a product with a price keeps it; one with none is $0, not missing", () => {
        setNoCost("i-rum", true);
        expect(unitCost("f-rum")).toBeCloseTo(17.5);
        for (const u of db.purchaseUnits) if (u.formatId === "f-rum") db.priceEntries = db.priceEntries.filter((p) => p.purchaseUnitId !== u.id);
        expect(unitCost("f-rum")).toBe(0);
        expect(countTotals("c-1").unpriced).toBe(0);
        expect(wasteValue({ id: "w", date: "2026-11-20", kind: "product", formatId: "f-rum", recipeId: null, quantity: 1, reason: "spill", note: "" })).toBe(0);
    });

    test("sending a recipe to another location takes the setting along", () => {
        setNoCost("i-water", true);
        const there = { ...structuredClone(db), ingredients: [], recipes: [], recipeLines: [] };
        const plan = planCopy(db, "r-daiquiri", there, "p-1", "u-1");
        const sent = plan.changes.filter((c) => c.kind === "ingredients").map((c) => c.data!);
        expect(sent.find((i) => i.name === "Water")).toMatchObject({ noCost: true });
        expect(sent.filter((i) => "noCost" in i).length).toBe(1);
    });
});
