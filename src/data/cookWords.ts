// ===== cookWords.ts =====
// A recipe typed in Spanish is saved in English, with the cook's own words kept beside it
// (recipe.spanish). Someone using Agave in Spanish reads the cook's words; everyone else, the
// costing, search and training use the English.
//
//     recipe.spanish = { "Garlic": "ajo", "Boil for 10 minutes.": "Hierve 10 minutos." }
//
// The English is the key, so if someone changes the English later, the old Spanish no longer
// matches and the new English shows. Nobody can cook from words that are out of date.

import { language } from "../language";
import type { Recipe } from "./types";

// What to show for a piece of a recipe: the cook's words IF reading in Spanish and there are some
export function cookWords(recipe: Recipe, english: string): string {
    const words = recipe.spanish ?? {}, key = english.trim();
    return language() === "es" && Object.hasOwn(words, key) ? words[key] || english : english;
}

// Add a pair, leaving out blanks and words that are the same in both ("Cilantro")
export function addWords(words: Record<string, string>, english: string, spanish: string | undefined) {
    const en = english.trim(), es = (spanish ?? "").trim();
    if (en !== "" && es !== "" && en !== es) words[en] = es;
}

// The cook's words anywhere in a recipe, for search ("ajo" finds a recipe with garlic)
export function spanishWords(recipe: Recipe): string[] {
    return Object.values(recipe.spanish ?? {});
}
