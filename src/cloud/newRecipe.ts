// ===== newRecipe.ts =====
// Where "Type one in" and the + button go:
//     IF Agave isn't in English, and they're signed in and can add recipes
//         -> one box to type the whole recipe in their own words (pages/TypeRecipe.tsx)
//     ELSE -> a new recipe, open and ready to fill in

import { createRecipe } from "../data/actions";
import { language } from "../language";
import { currentSession } from "./session";

export function startNewRecipe(): string {
    const session = currentSession();
    if (language() !== "en" && session.mode === "ready" && session.place && session.place.role !== "staff") return "/recipes/type";
    return "/recipes/" + createRecipe("New recipe") + "?edit=1";
}
