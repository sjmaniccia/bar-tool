// ===== needsLook.ts =====
// The recipes a manager should look at, for the one line on the Recipes page and its list.
//
//     FOR EACH recipe that isn't archived
//         IF it uses itself, or something in it has no price yet -> yes
//         ELSE IF it costs well over the target for its kind     -> yes

import { summarize } from "./costing";
import type { Database, Recipe } from "./types";

const ROOM = 0.05;      // over the target by this much is still fine

export function needsLook(recipe: Recipe): boolean {
    const s = summarize(recipe);
    if (s.loops || s.missing.length > 0) return true;
    return recipe.menuPrice !== null && s.ingredientRatio !== null && s.ingredientRatio > s.targetCost + ROOM;
}

export function recipesToLookAt(data: Database): Recipe[] {
    return data.recipes.filter((r) => !r.archived && needsLook(r));
}
