// ===== needsLook.test.ts =====
// Which recipes get called out on the Recipes page, and how many recipes we say there are.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { findById } from "./utils";
import { summarize } from "./costing";
import { needsLook, recipesToLookAt } from "./needsLook";
import { recipeCount } from "./examples";

beforeEach(() => {
    Object.assign(db, sampleData());   // fresh sample data before every test
});

const daiquiri = () => findById(db.recipes, "r-daiquiri")!;

describe("recipes that need a look", () => {
    test("a drink that's priced and on target is left alone", () => {
        expect(needsLook(daiquiri())).toBe(false);
    });
    test("a drink sold far too cheaply is called out", () => {
        daiquiri().menuPrice = 2;
        expect(needsLook(daiquiri())).toBe(true);
        expect(recipesToLookAt(db).map((r) => r.id)).toContain("r-daiquiri");
    });
    test("a little over the target is fine", () => {
        const s = summarize(daiquiri());
        daiquiri().menuPrice = s.ingredientCost / (s.targetCost + 0.03);
        expect(needsLook(daiquiri())).toBe(false);
    });
    test("a missing price is called out", () => {
        db.priceEntries = [];
        expect(needsLook(daiquiri())).toBe(true);
    });
    test("archived recipes don't count", () => {
        daiquiri().menuPrice = 2;
        daiquiri().archived = true;
        expect(recipesToLookAt(db).map((r) => r.id)).not.toContain("r-daiquiri");
    });
});

describe("how many recipes there are", () => {
    const example = () => ({ ...daiquiri(), id: "ex-r-gimlet", name: "Gimlet (Example)" });
    test("examples aren't counted next to real ones", () => {
        expect(recipeCount([daiquiri(), example()])).toBe(1);
    });
    test("examples count while there's nothing else", () => {
        expect(recipeCount([example()])).toBe(1);
        expect(recipeCount([])).toBe(0);
    });
});
