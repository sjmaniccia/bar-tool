// ===== allergens.ts =====
// What's in a drink that someone might be allergic to, so staff can answer a guest
// without guessing.
//
//     ON INGREDIENTS   a manager confirms each ingredient's allergens once (Ingredient.allergens);
//                      until then Agave GUESSES from the name ("egg white" -> egg) and says so
//     ON RECIPES       a recipe contains everything its ingredients and sub-recipes contain,
//                      so a new drink can't be forgotten
//     NOT SURE         ingredients nobody has checked, and preps staff can't see, are said out loud:
//                      no "Contains" line must never read as "nothing in it"
//
// The nine major US food allergens (FDA), in the words staff use.

import { commit, db } from "./storage";
import { findById } from "./utils";
import { t } from "../language";
import type { Database, Ingredient, RecipeLine } from "./types";

export const ALLERGENS = ["Milk", "Egg", "Peanuts", "Tree nuts", "Gluten", "Soy", "Sesame", "Fish", "Shellfish"] as const;
export type Allergen = typeof ALLERGENS[number];

// Words in an ingredient's name that usually mean an allergen.
// Gluten: beer, malt and grain (distilled spirits are generally considered gluten-free).
// These are only first guesses, shown as guesses until a manager confirms them.
// Spanish names count too. Accents are taken off first ("Gruyère" -> "gruyere").
const CLUES: [RegExp, Allergen][] = [
    [/\b(milk|buttermilk|cream(?! of coconut)|creme fraiche|butter|ghee|cheese|yogh?urt|whey|casein|kefir|half[ -]and[ -]half|half & half|condensed|baileys|dairy|custard|gelato|ranch|alfredo|bechamel|pesto|parmesan|parmigiano|parm|pecorino|cheddar|mozzarella|ricotta|feta|mascarpone|gouda|gruyere|brie|burrata|halloumi|provolone|manchego|gorgonzola|asiago|cotija|paneer|queso|leche|crema|mantequilla)s?\b/i, "Milk"],
    [/\b(egg|egg white|eggnog|meringue|mayo|mayonnaise|aioli|hollandaise|custard|brioche|huevo)s?\b/i, "Egg"],
    [/\b(peanut|satay|cacahuate|cacahuete)/i, "Peanuts"],
    [/\b(almond|orgeat|amaretto|disaronno|frangelico|hazelnut|pecan|walnut|pistachio|cashew|macadamia|brazil nut|pine nut|mixed nut|tree nut|nocino|nutella|praline|marzipan|frangipane|pesto|almendra|nuez|nueces|avellana)/i, "Tree nuts"],
    [/\b(beer|(?<!ginger )ale|lager|stout|ipa|pilsner|porter|hefeweizen|witbier|kolsch|saison|malt|malted|wheat|barley|flour|bread|breadcrumb|crumb|panko|pasta|noodle|spaghetti|penne|linguine|fettuccine|macaroni|ravioli|orzo|gnocchi|couscous|bulgur|farro|semolina|seitan|bun|brioche|pita|naan|baguette|sourdough|focaccia|ciabatta|crouton|cracker|pretzel|pastry|dough|soy sauce|teriyaki|hoisin|cerveza|harina|trigo)s?\b/i, "Gluten"],
    [/\b(soy|soya|soybean|tofu|edamame|miso|tempeh|tamari|shoyu|teriyaki|hoisin)s?\b/i, "Soy"],
    [/\b(sesame|tahini|hummus|halva|ajonjoli)\b/i, "Sesame"],
    [/\b(anchov|worcestershire|caesar dressing|tuna|salmon|sardine|halibut|tilapia|haddock|swordfish|catfish|mackerel|caviar|bonito|dashi|(fish|cod|trout|mahi|snapper|sea bass|grouper|flounder|herring|branzino|eel|roe|pescado|atun)\b)/i, "Fish"],
    [/\b(shrimp|prawn|crab|crawfish|crayfish|lobster|langoustine|clam|oyster|mussel|scallop|squid|calamari|octopus|camaron|cangrejo|langosta)/i, "Shellfish"]
];

// Guessed from the name (for ingredients nobody has confirmed yet)
export function guessAllergens(name: string): Allergen[] {
    const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return ALLERGENS.filter((a) => CLUES.some(([re, allergen]) => allergen === a && re.test(plain)));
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

export interface RecipeAllergens {
    list: Allergen[];
    guessed: Allergen[];        // the part of the list nobody has confirmed
    unchecked: string[];        // ingredients nobody has checked yet (a missing warning isn't an all clear)
    hidden: boolean;            // a prep in it isn't on this phone: managers only, so ask one
}

// Everything a recipe contains, through its sub-recipes, and what isn't known for sure
//     FOR each line:
//         a sub-recipe             -> everything in it
//         an ingredient            -> its own list, plus everything in the prep that makes it
//     IF a prep isn't on this device (staff don't get managers-only recipes) -> hidden
export function recipeAllergens(recipeId: string, data: Database = db, seen = new Set<string>()): RecipeAllergens {
    const found = new Set<Allergen>(), guessed = new Set<Allergen>(), unchecked = new Set<string>();
    let hidden = false;
    if (seen.has(recipeId)) return { list: [], guessed: [], unchecked: [], hidden };
    seen.add(recipeId);
    const addPrep = (id: string) => {
        if (!findById(data.recipes, id)) {
            hidden = true;
            return;
        }
        const sub = recipeAllergens(id, data, seen);
        sub.list.forEach((a) => found.add(a));
        sub.guessed.forEach((a) => guessed.add(a));
        sub.unchecked.forEach((name) => unchecked.add(name));
        hidden ||= sub.hidden;
    };
    for (const line of data.recipeLines.filter((l) => l.recipeId === recipeId)) {
        if (line.subRecipeId) {
            addPrep(line.subRecipeId);
            continue;
        }
        const ingredient = findById(data.ingredients, line.ingredientId);
        if (!ingredient) continue;
        const { list, guessed: isGuess } = ingredientAllergens(ingredient);
        for (const id of prepsMaking(line, ingredient, data)) addPrep(id);
        for (const a of list) {
            found.add(a);
            if (isGuess) guessed.add(a);
        }
        // Water and ice ("don't cost this") don't need checking
        if (isGuess && !ingredient.noCost) unchecked.add(ingredient.name);
    }
    // A guess stays a guess only if nothing confirmed it
    const confirmed = new Set([...found].filter((a) => !guessed.has(a)));
    return {
        list: ALLERGENS.filter((a) => found.has(a)),
        guessed: ALLERGENS.filter((a) => guessed.has(a) && !confirmed.has(a)),
        unchecked: [...unchecked], hidden
    };
}

// The preps an ingredient on this line could come from
//     the line's own pick, and the ingredient's house choice
//     IF nobody picked anything -> every prep that makes it (costing could use any of them)
function prepsMaking(line: RecipeLine, ingredient: Ingredient, data: Database): string[] {
    const picked = [line.choiceRecipeId, ingredient.houseRecipeId].filter((id): id is string => id !== null);
    if (picked.length > 0) return [...new Set(picked)];
    if (line.choicePurchaseUnitId || ingredient.housePurchaseUnitId) return [];
    return data.recipes.filter((r) => r.producesIngredientId === ingredient.id && !r.archived).map((r) => r.id);
}

// The checklist (pages/AllergenCheck.tsx): every ingredient a recipe uses that nobody has
// checked, the most used first, so a few minutes covers most of the menu
//     water and ice ("don't cost this") don't need checking
export function toCheck(data: Database = db): { ingredient: Ingredient; recipes: number }[] {
    const uses = new Map<string, Set<string>>();
    for (const line of data.recipeLines) {
        if (line.ingredientId === null) continue;
        const recipes = uses.get(line.ingredientId) ?? new Set<string>();
        recipes.add(line.recipeId);
        uses.set(line.ingredientId, recipes);
    }
    return data.ingredients
        .filter((i) => !i.allergens && !i.noCost && uses.has(i.id))
        .map((ingredient) => ({ ingredient, recipes: uses.get(ingredient.id)!.size }))
        .sort((a, b) => b.recipes - a.recipes || a.ingredient.name.localeCompare(b.ingredient.name));
}

const NAMED = 3;        // how many unchecked ingredients to name before "and 4 more"

// What to say about the parts nobody is sure of ("" = everything has been checked)
export function uncheckedLine({ unchecked, hidden }: Pick<RecipeAllergens, "unchecked" | "hidden">): string {
    if (hidden) return t("There's a house prep in this you can't see. Ask a manager about allergens.");
    if (unchecked.length === 0) return "";
    const names = unchecked.slice(0, NAMED).join(", ");
    const more = unchecked.length - NAMED;
    return more > 0
        ? t("Not checked for allergens yet: {list} and {n} more", { list: names, n: more })
        : t("Not checked for allergens yet: {list}", { list: names });
}

// "Contains egg, milk" ("" = nothing known)
export function containsLine(list: string[]): string {
    return list.length === 0 ? "" : t("Contains {list}", { list: list.map((a) => t(a).toLowerCase()).join(", ") });
}
