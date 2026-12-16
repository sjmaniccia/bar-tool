// ===== examplesApart.test.ts =====
// The worked example stays apart from the owner's own work:
//     its made-up prices don't end up in their costs, staff don't see it, and it isn't counted as theirs.

import { beforeEach, describe, expect, test } from "vitest";
import { db, replaceAll } from "./storage";
import { exampleData, ownRecipes, removeExamples } from "./examples";
import { lineIngredientCost, sourceForLine, summarize, whyNoCost } from "./costing";
import { recordPrice } from "./library";
import { addLine, createRecipe, getOrCreateIngredient, updateRecipe } from "./actions";
import { staffCanSee, visibleMenus, visibleRecipes } from "./visibility";
import { prepLeft } from "./glance";
import { wasteItems } from "./wasteSearch";
import { findById } from "./utils";

let margarita = "";
const mine = () => summarize(findById(db.recipes, margarita)!);
const gimlet = () => summarize(findById(db.recipes, "ex-r-gimlet")!);

// Their Margarita uses the example's lime juice (a scan matches it by name)
beforeEach(() => {
    replaceAll(exampleData("2026-11-30"));
    margarita = createRecipe("House Margarita");
    updateRecipe(margarita, { menuPrice: 12 });
    addLine(margarita, getOrCreateIngredient("Lime juice").id, null, 1, "fl oz");
});

describe("made-up prices", () => {
    test("don't cost the owner's recipe, even through a prep", () => {
        expect(mine()).toMatchObject({ ingredientCost: 0, complete: false, missing: ["Lime"] });
        expect(mine().laborCost).toBe(0);
    });

    test("don't cost it directly either, and the line says it needs a price", () => {
        addLine(margarita, "ex-i-gin", null, 2, "fl oz");
        expect(mine().missing).toEqual(["Lime", "Gin"]);
        const line = db.recipeLines.find((l) => l.recipeId === margarita && l.ingredientId === "ex-i-gin")!;
        expect(lineIngredientCost(line)).toBeNull();
        expect(whyNoCost(line)).toBe("price");
        expect(sourceForLine(line)).not.toBeNull();     // what it uses can still be traced
    });

    test("still cost the example itself", () => {
        expect(gimlet()).toMatchObject({ complete: true, missing: [] });
        expect(gimlet().ingredientCost).toBeGreaterThan(0.9);
    });

    test("a real price on the example limes counts right away", () => {
        recordPrice("ex-pu-lime", 50);              // 200 limes, so $0.25 each and an ounce a lime
        expect(mine()).toMatchObject({ complete: true, missing: [] });
        expect(mine().ingredientCost).toBeCloseTo(0.25);
    });
});

describe("who sees the example", () => {
    test("managers do; staff see only the owner's recipes", () => {
        expect(visibleRecipes(db, false)).toHaveLength(4);
        expect(visibleRecipes(db, true).map((r) => r.name)).toEqual(["House Margarita"]);
        expect(visibleMenus(db, false)).toHaveLength(1);
        expect(visibleMenus(db, true)).toEqual([]);
        expect(wasteItems(db, true).map((i) => i.name)).toEqual(["House Margarita"]);
        expect(prepLeft(db, true).total).toBe(0);
        expect(prepLeft(db).total).toBe(2);
        expect(wasteItems(db, false).length).toBeGreaterThan(1);
    });

    test("one the owner renamed, or kept when removing the rest, is theirs: staff see it", () => {
        updateRecipe("ex-r-gimlet", { name: "Our Gimlet" });
        expect(staffCanSee(findById(db.recipes, "ex-r-gimlet")!)).toBe(true);
        const after = removeExamples(db);
        expect(visibleRecipes(after, true).map((r) => r.name)).toContain("Fresh Lime Juice");
    });

    test("only their own recipes are counted", () => {
        expect(ownRecipes(db).map((r) => r.name)).toEqual(["House Margarita"]);
        updateRecipe(margarita, { archived: true });
        expect(ownRecipes(db)).toEqual([]);
    });
});

describe("water and ice", () => {
    test("start as not costed", () => {
        for (const name of ["Water", "hot water", "Crushed ice", "Ice cubes", "Agua caliente", "Hielo"]) expect(getOrCreateIngredient(name).noCost).toBe(true);
    });

    test("things that only sound like them don't", () => {
        for (const name of ["Soda water", "Rose water", "Coconut water", "Ice cream", "Agua de coco"]) expect(getOrCreateIngredient(name).noCost).toBeUndefined();
    });
});
