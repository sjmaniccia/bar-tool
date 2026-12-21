// ===== servings.ts =====
// How many servings one batch of a recipe makes, so "10 pints sold" uses 10 pints of beer
// and not 10 whole batches.
//
//     makes 4 servings                      -> 4
//     makes 2 dozen                         -> 24 (one each), unless a serving is more than one
//     makes 5 gal, one serving is 16 fl oz  -> 40
//     makes 5 gal, nobody said              -> a beer: the size in its glass ("10 oz tulip"), ELSE a pint
//                                              anything else: we don't know (null), and screens say so

import { convert, familyOf } from "./units";
import type { Recipe } from "./types";

type Sized = Pick<Recipe, "type" | "yieldAmount" | "yieldUnit" | "glass" | "servingAmount" | "servingUnit">;

// How big one serving is, or null if it isn't known (or the recipe is already counted in servings)
export function servingSize(recipe: Sized): { amount: number; unit: string } | null {
    const family = familyOf(recipe.yieldUnit);
    if (family === null || family === "serving") return null;
    // A size saved before the yield changed from gallons to pounds doesn't fit anymore
    if (recipe.servingAmount && recipe.servingAmount > 0 && recipe.servingUnit && familyOf(recipe.servingUnit) === family) {
        return { amount: recipe.servingAmount, unit: recipe.servingUnit };
    }
    if (family === "count") return { amount: 1, unit: "each" };
    if (recipe.type !== "Beer" || family !== "volume") return null;
    const ounces = /(\d+(?:\.\d+)?)\s*(?:fl\s*)?oz/i.exec(recipe.glass);
    return { amount: ounces && Number(ounces[1]) > 0 ? Number(ounces[1]) : 16, unit: "fl oz" };
}

// Servings in one batch, or null if we can't tell
export function servingsIn(recipe: Sized): number | null {
    if (recipe.yieldAmount <= 0) return null;
    if (recipe.yieldUnit === "serving") return recipe.yieldAmount;
    const size = servingSize(recipe);
    const one = size && convert(size.amount, size.unit, recipe.yieldUnit);
    return one ? recipe.yieldAmount / one : null;
}
