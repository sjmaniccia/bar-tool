// ===== allergens.ts =====
// What's in a drink that someone might be allergic to, so staff can answer a guest
// without guessing.
//
//     ON INGREDIENTS   a manager confirms each ingredient's allergens once (Ingredient.allergens);
//                      until then Agave GUESSES from the name ("egg white" -> egg) and says so
//     ON RECIPES       a recipe contains everything its ingredients and sub-recipes contain,
//                      so a new drink can't be forgotten
//
// The nine major US food allergens (FDA), in the words staff use.

import { commit, db } from "./storage";
import { findById } from "./utils";
import { t } from "../language";
import type { Database, Ingredient } from "./types";

export const ALLERGENS = ["Milk", "Egg", "Peanuts", "Tree nuts", "Gluten", "Soy", "Sesame", "Fish", "Shellfish"] as const;
export type Allergen = typeof ALLERGENS[number];

// Words in an ingredient's name that usually mean an allergen.
// Gluten: beer, malt and grain (distilled spirits are generally considered gluten-free).
// These are only first guesses, shown as guesses until a manager confirms them.
const CLUES: [RegExp, Allergen][] = [
    [/\b(milk|cream(?! of coconut)|butter|cheese|yogurt|whey|half and half|half & half|condensed|baileys|dairy)\b/i, "Milk"],
    [/\b(eggs?|egg whites?|eggnog|meringue)\b/i, "Egg"],
    [/\bpeanut/i, "Peanuts"],
    [/\b(almond|orgeat|amaretto|frangelico|hazelnut|pecan|walnut|pistachio|cashew|macadamia|nocino|praline)/i, "Tree nuts"],
    [/\b(beer|(?<!ginger )ale|lager|stout|ipa|pilsner|porter|malt|wheat|barley|flour|bread)\b/i, "Gluten"],
    [/\b(soy|tofu|edamame)\b/i, "Soy"],
    [/\b(sesame|tahini)\b/i, "Sesame"],
    [/\b(anchov|worcestershire|fish sauce|tuna|salmon)/i, "Fish"],
    [/\b(shrimp|crab|lobster|clam|oyster|clamato|scallop)/i, "Shellfish"]
];

// Guessed from the name (for ingredients nobody has confirmed yet)
export function guessAllergens(name: string): Allergen[] {
    return ALLERGENS.filter((a) => CLUES.some(([re, allergen]) => allergen === a && re.test(name)));
}

// An ingredient's allergens, and whether they're only a guess
export function ingredientAllergens(ingredient: Ingredient): { list: Allergen[]; guessed: boolean } {
    if (ingredient.allergens) return { list: ALLERGENS.filter((a) => ingredient.allergens!.includes(a)), guessed: false };
    return { list: guessAllergens(ingredient.name), guessed: true };
}

export function setAllergens(ingredientId: string, list: string[]) {
    const ingredient = findById(db.ingredients, ingredientId);
    if (!ingredient) return;
    ingredient.allergens = ALLERGENS.filter((a) => list.includes(a));
    commit();
}

// Everything a recipe contains, through its sub-recipes, and which of it is still a guess
export function recipeAllergens(recipeId: string, data: Database = db, seen = new Set<string>()): { list: Allergen[]; guessed: Allergen[] } {
    const found = new Set<Allergen>(), guessed = new Set<Allergen>();
    if (seen.has(recipeId)) return { list: [], guessed: [] };
    seen.add(recipeId);
    for (const line of data.recipeLines.filter((l) => l.recipeId === recipeId)) {
        if (line.subRecipeId) {
            const sub = recipeAllergens(line.subRecipeId, data, seen);
            sub.list.forEach((a) => found.add(a));
            sub.guessed.forEach((a) => guessed.add(a));
            continue;
        }
        const ingredient = findById(data.ingredients, line.ingredientId);
        if (!ingredient) continue;
        const { list, guessed: isGuess } = ingredientAllergens(ingredient);
        // An ingredient made in-house: what its recipe contains counts too
        if (ingredient.houseRecipeId) {
            const sub = recipeAllergens(ingredient.houseRecipeId, data, seen);
            sub.list.forEach((a) => found.add(a));
            sub.guessed.forEach((a) => guessed.add(a));
        }
        for (const a of list) {
            found.add(a);
            if (isGuess) guessed.add(a);
        }
    }
    // A guess stays a guess only if nothing confirmed it
    const confirmed = new Set([...found].filter((a) => !guessed.has(a)));
    return { list: ALLERGENS.filter((a) => found.has(a)), guessed: ALLERGENS.filter((a) => guessed.has(a) && !confirmed.has(a)) };
}

// "Contains egg, milk" ("" = nothing known)
export function containsLine(list: string[]): string {
    return list.length === 0 ? "" : t("Contains {list}", { list: list.map((a) => t(a).toLowerCase()).join(", ") });
}
