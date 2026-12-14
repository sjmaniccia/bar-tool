// ===== cookWords.ts =====
// A recipe typed in another language is saved in English, with the cook's own words kept beside it.
// Someone using Agave in that language reads the cook's words; everyone else, the costing, search
// and training use the English.
//
//     "Garlic" -> "ajo", "Boil for 10 minutes." -> "Hierve 10 minutos."
//
// The English is the key, so if someone changes the English later, the old words no longer
// match and the new English shows. Nobody can cook from words that are out of date.
//
// WHERE they're kept: Spanish in recipe.spanish (recipes already saved have it there), every other
// language in recipe.otherWords under its code ("pt"). Only this file needs to know that.

import { language } from "../language";
import type { Recipe } from "./types";

export type Words = Record<string, string>;        // English -> the cook's own

// The cook's words in one language, {} for none
export function savedWords(recipe: Recipe, lang: string = language()): Words {
    if (lang === "en") return {};
    return (lang === "es" ? recipe.spanish : recipe.otherWords?.[lang]) ?? {};
}

// The change to a recipe that keeps these words, leaving its other languages alone
export function keepWords(recipe: Recipe, words: Words, lang: string = language()): Partial<Recipe> {
    if (lang === "en") return {};
    return lang === "es" ? { spanish: words } : { otherWords: { ...recipe.otherWords, [lang]: words } };
}

// What to show for a piece of a recipe: the cook's words IF there are some in this person's language
export function cookWords(recipe: Recipe, english: string): string {
    const words = savedWords(recipe), key = english.trim();
    return Object.hasOwn(words, key) ? words[key] || english : english;
}

// Add a pair, leaving out blanks and words that are the same in both ("Cilantro")
export function addWords(words: Words, english: string, written: string | undefined) {
    const en = english.trim(), own = (written ?? "").trim();
    if (en !== "" && own !== "" && en !== own) words[en] = own;
}

// The cook's words anywhere in a recipe, in any language, for search ("ajo" finds a recipe with garlic)
export function allCookWords(recipe: Recipe): string[] {
    return [recipe.spanish ?? {}, ...Object.values(recipe.otherWords ?? {})].flatMap((words) => Object.values(words));
}
