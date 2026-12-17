// ===== placeBring.test.ts =====
// Bringing recipes from My recipes into a location (placeCopy.ts planBring).

import { expect, test } from "vitest";
import { alreadyThere, applyAdditions, planBring } from "./placeCopy";
import { emptyData } from "./storage";
import type { Database, Recipe, RecipeLine } from "./types";

const recipe = (id: string, name: string, extra: Partial<Recipe> = {}) => ({ id, name, type: "Cocktail", menuPrice: null, photo: "", ...extra }) as Recipe;
const line = (id: string, recipeId: string, ingredientId: string | null, subRecipeId: string | null = null) =>
    ({ id, recipeId, ingredientId, subRecipeId, choicePurchaseUnitId: null, choiceRecipeId: null, amount: 1, unit: "fl oz", countWord: "", note: "" }) as RecipeLine;

// Two sours that share lemon and a house syrup
function book(): Database {
    const data = emptyData();
    data.ingredients.push({ id: "lemon", name: "Lemon", housePurchaseUnitId: null, houseRecipeId: null });
    data.recipes.push(recipe("a", "Gold Rush"), recipe("b", "Whiskey Sour"), recipe("syrup", "Honey Syrup"));
    data.recipeLines.push(line("1", "a", "lemon"), line("2", "a", null, "syrup"), line("3", "b", "lemon"), line("4", "b", null, "syrup"));
    return data;
}

test("brings several at once, sharing their ingredients and preps", () => {
    const here = emptyData();
    applyAdditions(here, planBring(book(), ["a", "b"], here, "mine", "me").changes);
    expect(here.recipes.map((r) => r.name).sort()).toEqual(["Gold Rush", "Honey Syrup", "Whiskey Sour"]);
    expect(here.ingredients.map((i) => i.name)).toEqual(["Lemon"]);
    expect(here.recipeLines).toHaveLength(4);
    const syrup = here.recipes.find((r) => r.name === "Honey Syrup")!.id;
    expect(here.recipeLines.filter((l) => l.subRecipeId === syrup)).toHaveLength(2);
});

test("leaves what the location already has alone, and a second time adds nothing", () => {
    const here = emptyData();
    here.recipes.push(recipe("house", "honey syrup", { menuPrice: 3 }));
    applyAdditions(here, planBring(book(), ["a"], here, "mine", "me").changes);
    expect(here.recipes.find((r) => r.id === "house")).toEqual(recipe("house", "honey syrup", { menuPrice: 3 }));
    expect(here.recipeLines.some((l) => l.subRecipeId === "house")).toBe(true);
    expect(planBring(book(), ["a"], here, "mine", "me").changes).toEqual([]);
    expect(alreadyThere(recipe("a", "Renamed since"), here, "mine")?.name).toBe("Gold Rush");
});

test("my own book isn't touched", () => {
    const mine = book();
    const before = structuredClone(mine);
    applyAdditions(emptyData(), planBring(mine, ["a", "b"], emptyData(), "mine", "me").changes);
    expect(mine).toEqual(before);
});
