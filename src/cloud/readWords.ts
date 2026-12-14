// ===== readWords.ts =====
// Small edits to a recipe by someone using Agave in Spanish: new directions, one more ingredient.
// They're put in English before they're saved, with the cook's words kept beside them, the same as
// a whole typed recipe (pages/TypeRecipe.tsx).
//     IN ENGLISH, or the demo -> saved as typed
//     AN INGREDIENT seen before ("ajo" in another recipe) -> that English word, no need to ask
//     ELSE -> ask the server (one recipe page from the allowance)
//         IF it can't be read right now (no signal, at the limit) -> saved as typed, and say so

import { getOrCreateIngredient, updateRecipe } from "../data/actions";
import { addWords } from "../data/cookWords";
import { directionsToUS } from "../data/measure";
import { draftLineName, tidyName, type RecipeDraft, type RecipeDraftLine } from "../data/recipeScan";
import { db } from "../data/storage";
import { findById } from "../data/utils";
import type { Recipe } from "../data/types";
import { toast } from "../feedback";
import { language, t } from "../language";
import { measures } from "../measures";
import { readTypedRecipe } from "./scan";
import { currentSession } from "./session";

// Where to ask, or null when words are saved as typed
function readingAt(): string | null {
    const session = currentSession();
    return language() === "es" && session.mode === "ready" ? session.place?.id ?? null : null;
}

const asTyped = () => toast(t("Saved the way you typed it"), { sub: t("It couldn't be put in English right now."), tone: "warn" });

// Metric amounts and °C in directions, in US measurements (unless this person uses metric)
const inUS = (words: string, type: Recipe["type"]) => (measures() === "us" ? directionsToUS(words, type === "Cocktail") : words);

// Save directions or notes
export async function saveRecipeWords(recipe: Recipe, part: "directions" | "description", typed: string) {
    const placeId = readingAt();
    if (placeId === null || typed === "") return updateRecipe(recipe.id, { [part]: typed });
    const reply = await readTypedRecipe(placeId, recipe.name + "\n" + (part === "directions" ? "Instrucciones: " : "Descripción: ") + typed).catch(() => null);
    if (currentSession().place?.id !== placeId) return;         // opened another location meanwhile
    const english = reply?.ok ? reply.recipes[0]?.[part] ?? "" : "";
    if (english === "") {
        asTyped();
        return updateRecipe(recipe.id, { [part]: typed });
    }
    const toUs = (words: string) => inUS(words, recipe.type);
    const now = findById(db.recipes, recipe.id) ?? recipe;      // it may have changed while we waited
    const spanish = { ...now.spanish };
    delete spanish[now[part].trim()];
    addWords(spanish, toUs(english), toUs(typed));
    updateRecipe(recipe.id, { [part]: toUs(english), spanish });
}

// The English for words some recipe here already has in Spanish ("Ajo" -> "Garlic"), or null
export function knownWords(typed: string): string | null {
    const want = typed.trim().toLowerCase();
    for (const recipe of db.recipes) {
        for (const [english, spanish] of Object.entries(recipe.spanish ?? {})) if (spanish.toLowerCase() === want) return english;
    }
    return null;
}

// An ingredient's name and note, in English (the same words back if they already were)
//     null = it couldn't be read right now
async function ingredientInEnglish(placeId: string, recipeName: string, name: string, note: string): Promise<{ name: string; note: string } | null> {
    const exists = db.ingredients.some((i) => i.name.toLowerCase() === name.toLowerCase());
    const knownName = exists ? name : knownWords(name), knownNote = note === "" ? "" : knownWords(note);
    if (knownName !== null && knownNote !== null) return { name: knownName, note: knownNote };
    const reply = await readTypedRecipe(placeId, recipeName + "\nIngredientes: " + name + (note ? ", " + note : "")).catch(() => null);
    const found = reply?.ok ? reply.recipes[0]?.ingredients ?? [] : [];
    return found.length === 1 ? { name: tidyName(knownName ?? found[0].name), note: knownNote ?? found[0].note } : null;
}

// An ingredient typed on a saved recipe -> what to save, with the cook's words added to the recipe
//     null = another location was opened while asking, so save nothing
export async function readIngredient(recipe: Recipe, typed: { name: string; note: string }): Promise<{ name: string; note: string } | null> {
    const name = typed.name.trim(), note = typed.note.trim();
    const placeId = readingAt();
    if (placeId === null || name === "") return { name, note };
    const read = await ingredientInEnglish(placeId, recipe.name, name, note);
    if (currentSession().place?.id !== placeId) return null;
    if (read === null) {
        asTyped();
        return { name, note };
    }
    const saved = { name: getOrCreateIngredient(read.name).name, note: read.note };
    const spanish = { ...(findById(db.recipes, recipe.id) ?? recipe).spanish };      // it may have changed while we waited
    addWords(spanish, saved.name, tidyName(name));
    addWords(spanish, saved.note, note);
    updateRecipe(recipe.id, { spanish });
    return saved;
}

// A typed recipe someone fixed while checking it: put what they changed in English too, before it's saved
//     FOR EACH line with a new name or note, and the directions if they were changed -> ask
//     anything that can't be read right now stays as typed (and it says so)
export async function readFixes(draft: RecipeDraft): Promise<RecipeDraft> {
    const placeId = readingAt();
    if (placeId === null) return draft;
    let missed = false;
    const lines: RecipeDraftLine[] = [];
    for (const line of draft.lines) {
        const named = line.ingredientId === null && line.newName.trim() !== tidyName(line.scanned.name);
        const noted = line.note.trim() !== line.scanned.note;
        const name = draftLineName(line).trim();
        if (name === "" || (!named && !noted)) {
            if (name !== "") lines.push(line);           // a line added and left empty isn't an ingredient
            continue;
        }
        const read = await ingredientInEnglish(placeId, draft.name, name, line.note.trim());
        if (read === null) {
            missed = true;
            lines.push(line);
            continue;
        }
        const scanned = {
            ...line.scanned, name: named ? read.name : line.scanned.name, written: named ? name : line.scanned.written,
            note: read.note, writtenNote: noted ? line.note.trim() : line.scanned.writtenNote
        };
        lines.push({ ...line, scanned, newName: named ? read.name : line.newName, note: read.note });
    }
    let fixed: RecipeDraft = { ...draft, lines };
    const typed = draft.directions.trim();
    const before = draft.english?.directions ?? draft.directions;
    if (typed !== "" && typed !== before.trim()) {
        const reply = await readTypedRecipe(placeId, draft.name + "\nInstrucciones: " + typed).catch(() => null);
        const english = inUS(reply?.ok ? reply.recipes[0]?.directions ?? "" : "", draft.type);
        if (english === "") missed = true;
        else {
            const none = { glass: "", garnish: "", description: "" };
            fixed = {
                ...fixed, directions: english,
                english: { ...(draft.english ?? none), directions: english },
                written: { ...(draft.written ?? none), directions: inUS(typed, draft.type) }
            };
        }
    }
    if (missed) asTyped();
    return fixed;
}
