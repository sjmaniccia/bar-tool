// ===== recipeLoops.test.ts =====
// A recipe that uses itself can't be costed, but nothing may crash because of it.
// Two phones with no signal can make one: each saves a change that's fine alone, then they sync.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { lineLoops, linesFor, recipeLaborCost, summarize, usesItself, whyNoCost } from "./costing";
import { addRecipeUsage, emptyUsage } from "./usage";
import { recipesOverTarget, priceChanges, snapshotCosts } from "./alerts";
import { recipesCsv } from "./backup";
import { eventMath } from "./events";
import { ingredientCost } from "./library";
import { menuRows } from "./menus";
import { closedCounts, varianceReport } from "./variance";
import { findById } from "./utils";
import type { EventPlan, RecipeLine } from "./types";

beforeEach(() => {
    Object.assign(db, sampleData());
});

const recipe = (id: string) => findById(db.recipes, id)!;

function line(recipeId: string, uses: { ingredientId?: string; subRecipeId?: string }, amount = 1): RecipeLine {
    const added: RecipeLine = {
        id: recipeId + "-" + (uses.ingredientId ?? uses.subRecipeId), recipeId, ingredientId: uses.ingredientId ?? null, subRecipeId: uses.subRecipeId ?? null,
        choicePurchaseUnitId: null, choiceRecipeId: null, amount, unit: "fl oz", countWord: "", note: ""
    };
    db.recipeLines.push(added);
    return added;
}

// One phone puts syrup in the lime juice, the other puts lime juice in the syrup
function twoPhones() {
    return [line("r-limejuice", { subRecipeId: "r-syrup" }), line("r-syrup", { subRecipeId: "r-limejuice" })];
}

describe("two recipes that use each other", () => {
    test("both say so, and so do the lines that do it", () => {
        const [inJuice, inSyrup] = twoPhones();
        expect([usesItself("r-limejuice"), usesItself("r-syrup")]).toEqual([true, true]);
        expect(summarize(recipe("r-limejuice"))).toMatchObject({ loops: true, complete: false });
        expect([whyNoCost(inJuice), whyNoCost(inSyrup)]).toEqual(["loop", "loop"]);
        expect(linesFor("r-limejuice").filter(lineLoops)).toEqual([inJuice]);      // the limes are fine
    });

    test("a drink made with them isn't a loop: it costs at least what's known", () => {
        const before = summarize(recipe("r-daiquiri"));
        expect(before).toMatchObject({ loops: false, complete: true });
        twoPhones();
        const after = summarize(recipe("r-daiquiri"));
        expect(after).toMatchObject({ loops: false, complete: false });
        expect(after.ingredientCost).toBeGreaterThan(0);
        expect(after.missing.length).toBeGreaterThan(0);
    });

    test("labor isn't counted round and round", () => {
        const alone = recipeLaborCost("r-limejuice");
        twoPhones();
        expect(recipeLaborCost("r-limejuice")).toBeGreaterThanOrEqual(alone);
        expect(recipeLaborCost("r-limejuice")).toBeLessThan(alone + recipeLaborCost("r-syrup") + 0.01);
    });

    test("every screen's numbers still come out", () => {
        twoPhones();
        const [from, to] = closedCounts().slice(-2);
        expect(varianceReport(from.id, to.id)!.rows.length).toBeGreaterThan(0);
        expect(menuRows("m-fall").length).toBeGreaterThan(0);
        expect(recipesCsv()).toContain("Daiquiri");
        expect(snapshotCosts().has("r-limejuice")).toBe(false);
        expect(() => { recipesOverTarget(); priceChanges("2026-12-16"); ingredientCost(findById(db.ingredients, "i-limejuice")!); }).not.toThrow();
        const party = { id: "e", name: "Party", date: "2026-12-31", guests: 50, hours: 3, drinks: [{ recipeId: "r-daiquiri", share: 1 }], notes: "", staffNote: "", shared: false };
        expect(eventMath(party as unknown as EventPlan, db).drinks[0].complete).toBe(false);
    });

    test("usage names the recipe, and still counts the rest", () => {
        twoPhones();
        const used = emptyUsage();
        addRecipeUsage("r-daiquiri", 10, used);
        expect([...used.problems].some((p) => p.endsWith("(uses itself)"))).toBe(true);
        expect(used.units.get("f-rum")).toBeCloseTo(20 * 29.5735 / 1000, 2);
    });
});

describe("a prep that uses the ingredient it makes", () => {
    test("with a bottled one to buy: it uses the bottle, so it isn't a loop", () => {
        findById(db.ingredients, "i-rum")!.housePurchaseUnitId = null;
        recipe("r-syrup").producesIngredientId = "i-rum";
        const rum = line("r-syrup", { ingredientId: "i-rum" });
        expect(whyNoCost(rum)).toBe("");
        expect(summarize(recipe("r-syrup"))).toMatchObject({ loops: false, complete: true });
    });

    test("with nothing to buy: it's a loop", () => {
        db.ingredients.push({ id: "i-starter", name: "Starter", housePurchaseUnitId: null, houseRecipeId: "r-syrup" });
        recipe("r-syrup").producesIngredientId = "i-starter";
        const starter = line("r-syrup", { ingredientId: "i-starter" });
        expect(whyNoCost(starter)).toBe("loop");
        expect(summarize(recipe("r-syrup")).loops).toBe(true);
    });
});
