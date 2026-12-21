// ===== selling.ts =====
// Server training: knowing how to SELL what's on the menu, not just how it's made.
//
//     FRONT   the drink or dish, and the guest's question: "What's that like?"
//     SAY IT  out loud, in your own words (saying it beats reading it, every time)
//     BACK    the house's selling line, what's in it, allergens, what goes with it
//     CHECK   tick what you covered: described it · knew the allergens · suggested a pairing
//
// Managers write the selling line and pick pairings on each recipe (Edit details).
// Everything sold is in the deck: cocktails, beer and food (preps aren't sold).

import { db } from "./storage";
import { linesFor } from "./costing";
import { itemsOf } from "./menus";
import { findById } from "./utils";
import { recipeAllergens, type RecipeAllergens } from "./allergens";
import { staffCanSee } from "./visibility";
import type { Database, Recipe } from "./types";

export interface SellCard {
    id: string;
    name: string;
    type: Recipe["type"];
    price: number | null;
    sellLine: string;       // "" = none written yet
    story: string;          // the description, when there's no selling line
    inIt: string[];         // ingredient names, no amounts (guests don't care about ¾ oz)
    allergens: RecipeAllergens;
    pairs: { id: string; name: string }[];
}

// What a server can be asked to sell: on a menu, or has a menu price; not a prep, not retired
function sold(recipe: Recipe, data: Database): boolean {
    if (recipe.type === "Prep" || recipe.archived) return false;
    return recipe.menuPrice !== null || data.menuItems.some((i) => i.recipeId === recipe.id);
}

// The deck: one menu's items, or everything sold. Ones with a selling line first (they're ready to learn).
export function sellCards(menuId: string | null, staff: boolean, data: Database = db): SellCard[] {
    const recipes = menuId === null
        ? data.recipes.filter((r) => sold(r, data))
        : itemsOf(menuId).map((item) => findById(data.recipes, item.recipeId)).filter((r): r is Recipe => r !== null && !r.archived && r.type !== "Prep");
    return recipes
        .filter((r) => !staff || staffCanSee(r))
        .map((recipe) => cardOf(recipe, staff, data))
        .sort((a, b) => Number(b.sellLine !== "") - Number(a.sellLine !== "") || a.name.localeCompare(b.name));
}

export function cardOf(recipe: Recipe, staff: boolean, data: Database = db): SellCard {
    const inIt: string[] = [];
    for (const line of linesFor(recipe.id)) {
        const name = line.ingredientId !== null
            ? findById(data.ingredients, line.ingredientId)?.name
            : findById(data.recipes, line.subRecipeId)?.name;
        if (name && !inIt.includes(name)) inIt.push(name);
    }
    const pairs = (recipe.pairsWith ?? [])
        .map((id) => findById(data.recipes, id))
        .filter((r): r is Recipe => r !== null && !r.archived && (!staff || staffCanSee(r)))
        .map((r) => ({ id: r.id, name: r.name }));
    return {
        id: recipe.id, name: recipe.name, type: recipe.type, price: recipe.menuPrice,
        sellLine: recipe.sellLine?.trim() ?? "",
        story: recipe.description,
        inIt,
        allergens: recipeAllergens(recipe.id, data),
        pairs
    };
}

// What to tick off after saying it out loud (only the parts this card has)
export type SellPart = "describe" | "allergens" | "pairing";

export function sellParts(card: SellCard): SellPart[] {
    const parts: SellPart[] = ["describe"];
    if (card.allergens.list.length > 0) parts.push("allergens");
    if (card.pairs.length > 0) parts.push("pairing");
    return parts;
}

// Things that go well together, both ways: pairing A with B also suggests A on B's card
//     SET a's pairs; ADD a to each new pair's list; REMOVE a from any pair taken off
export function setPairs(recipeId: string, pairIds: string[], data: Database = db) {
    const recipe = findById(data.recipes, recipeId);
    if (recipe === null) return;
    const before = new Set(recipe.pairsWith ?? []);
    const after = new Set(pairIds.filter((id) => id !== recipeId));
    recipe.pairsWith = [...after];
    for (const other of data.recipes) {
        if (other.id === recipeId) continue;
        const list = new Set(other.pairsWith ?? []);
        if (after.has(other.id)) list.add(recipeId);
        else if (before.has(other.id)) list.delete(recipeId);
        else continue;
        other.pairsWith = [...list];
    }
}
