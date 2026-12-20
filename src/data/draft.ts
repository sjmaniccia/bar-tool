// ===== draft.ts =====
// Changes to a recipe wait here until someone taps Save (components/recipe/SaveBar.tsx).
//
//     ON SCREEN       the recipe page shows the changes right away, costs and all (they're in `db`)
//     EVERYONE ELSE   still gets the saved version. Saving and syncing read `db` through the layer
//                     at the bottom of this file, which swaps the saved version back in
//     THIS DEVICE     keeps a copy of the changes, so closing the app doesn't lose them
//
// What waits: the recipe, its lines, and any ingredient made up while adding to it.
// What doesn't (RIGHT_AWAY): hiding it from staff, archiving, its picture. See updateRecipeNow in actions.ts.
//
// Three versions of the recipe:
//     STARTED   how it was when the changes began
//     SAVED     how it is now for everyone else (someone may have changed it meanwhile)
//     MINE      what's on this screen, in `db`
//     unsaved = MINE isn't STARTED          changed by someone else = SAVED isn't STARTED

import { stable } from "../cloud/records";
import { setPairs } from "./selling";
import { commit, db, redraw, setLayer } from "./storage";
import type { Database, Ingredient, Recipe, RecipeLine } from "./types";

interface Rows { recipe: Recipe | null; lines: RecipeLine[] }

interface Draft {
    key: string;                // where this device keeps it
    recipeId: string;
    touched: boolean;           // something was changed, so SAVED and STARTED are filled in
    saved: Rows;
    started: Rows;
    newIngredients: string[];   // ids of ingredients made up along the way
}

interface Kept { started: Rows; mine: Rows; ingredients: Ingredient[] }

// Set from their own buttons or other pages, so they never wait for Save
const RIGHT_AWAY = ["staffCanSee", "archived", "photo", "specStamp", "prepPar"] as const;

const KEY = "agave.draft.";     // + person + "/" + location + "/" + recipe
const NOTHING: Rows = { recipe: null, lines: [] };

let draft: Draft | null = null;     // the recipe page that's open (null = no recipe open)
let thrownAway = 0;                 // goes up at every Discard


// ===== The recipe page opening and closing =====

// The page opened -> TRUE if it brought back changes from before
//     owner: "person/location", so nobody else on a shared tablet gets them
export function openDraft(owner: string, recipeId: string): boolean {
    closeDraft();
    draft = { key: KEY + owner + "/" + recipeId, recipeId, touched: false, saved: NOTHING, started: NOTHING, newIngredients: [] };
    const kept = readKept(draft.key);
    const now = rowsOf(db, recipeId);
    if (kept === null || now.recipe === null || kept.mine.recipe === null) return false;
    draft.saved = structuredClone(now);
    draft.started = kept.started;
    draft.touched = true;
    matchRightAway(now.recipe, draft.started.recipe, kept.mine.recipe);
    // IF someone has made the same new ingredient since -> use theirs
    const made: Ingredient[] = [];
    for (const ingredient of kept.ingredients) {
        const same = db.ingredients.find((i) => i.id === ingredient.id || i.name.toLowerCase() === ingredient.name.toLowerCase());
        if (same === undefined) made.push(ingredient);
        else {
            for (const line of kept.mine.lines) if (line.ingredientId === ingredient.id) line.ingredientId = same.id;
            if (kept.mine.recipe.producesIngredientId === ingredient.id) kept.mine.recipe.producesIngredientId = same.id;
        }
    }
    draft.newIngredients = made.map((i) => i.id);
    Object.assign(db, withRows(db, recipeId, kept.mine), { ingredients: [...db.ingredients, ...made] });
    if (!draftChanged()) {
        discardDraft();
        return false;
    }
    redraw();
    return true;
}

// The page closed. Unsaved changes stay on this device, and the app shows the saved version again
export function closeDraft() {
    if (draft === null) return;
    const putBack = draft.touched;
    if (putBack) Object.assign(db, forEveryone(db));
    draft = null;
    if (putBack) redraw();
}


// ===== Changing it =====

// Just BEFORE a change to a recipe: remember how it was
export function beforeEdit(recipeId: string) {
    if (draft === null || draft.recipeId !== recipeId || draft.touched) return;
    draft.saved = structuredClone(rowsOf(db, recipeId));
    draft.started = structuredClone(draft.saved);
    draft.touched = true;
}

// Just AFTER it
//     IF it's the recipe that's open -> keep it here until Save
//     ELSE -> save it now, like everything else
export function afterEdit(recipeId: string) {
    if (draft === null || draft.recipeId !== recipeId || !draft.touched) return commit();
    keep();
    redraw();
}

// An ingredient made up while a recipe is open waits along with it
export function newIngredientInDraft(id: string) {
    if (draft === null) return;
    beforeEdit(draft.recipeId);
    draft.newIngredients.push(id);
}

// A change that doesn't wait: everyone's version gets it too
export function alsoSaved(recipeId: string, changes: Partial<Recipe>) {
    if (draft === null || draft.recipeId !== recipeId || !draft.touched) return;
    for (const rows of [draft.saved, draft.started]) if (rows.recipe) Object.assign(rows.recipe, changes);
    keep();
}

export function draftChanged(): boolean {
    return draft !== null && draft.touched && asText(rowsOf(db, draft.recipeId)) !== asText(draft.started);
}

// Someone else changed or deleted this recipe since these changes began
export function changedElsewhere(): boolean {
    return draft !== null && draft.touched && asText(draft.saved) !== asText(draft.started);
}


// ===== Save and Discard =====

// Make it everyone's version -> the menu price before and after (a manager's price change sends an alert)
export function saveDraft(): { before: number | null; after: number | null } {
    const recipe = draft === null ? null : rowsOf(db, draft.recipeId).recipe;
    if (draft === null || !draft.touched || recipe === null) return { before: null, after: null };
    const was = draft.saved.recipe;
    const prices = { before: was?.menuPrice ?? null, after: recipe.menuPrice };
    // "Goes well with" works both ways, so the other recipes change too
    const pairs = recipe.pairsWith ?? [];
    if (stable(pairs) !== stable(was?.pairsWith ?? [])) {
        recipe.pairsWith = was?.pairsWith;
        setPairs(recipe.id, pairs);
    }
    draft.touched = false;
    draft.newIngredients = [];
    commit();
    forget(draft.key);          // after commit(), so closing the app in between can't lose it
    return prices;
}

// Put the saved version back
export function discardDraft() {
    if (draft === null) return;
    thrownAway++;
    if (draft.touched) Object.assign(db, forEveryone(db));
    draft.touched = false;
    draft.newIngredients = [];
    forget(draft.key);
    redraw();
}

// The recipe is being deleted: its changes go too
export function dropDraft(recipeId: string) {
    if (draft === null || draft.recipeId !== recipeId) return;
    discardDraft();
    draft = null;
}

// For answers that take a while (reading Spanish): IF this number moved, the change was thrown away meanwhile
export function discards(): number {
    return thrownAway;
}


// ===== The copies on this device =====

// Signed out on purpose, or lost a location: its unsaved recipes go too
//     keep: the locations to leave alone (none = forget all of this person's)
export function forgetDrafts(userId: string, keepPlaces: string[] = []) {
    try {
        for (const key of Object.keys(localStorage)) {
            if (!key.startsWith(KEY + userId + "/")) continue;
            if (!keepPlaces.includes(key.slice(KEY.length).split("/")[1])) localStorage.removeItem(key);
        }
    } catch {
        // storage blocked: nothing was kept
    }
}

function keep() {
    if (draft === null) return;
    if (!draftChanged()) return forget(draft.key);
    const kept: Kept = {
        started: draft.started,
        mine: rowsOf(db, draft.recipeId),
        ingredients: db.ingredients.filter((i) => draft!.newIngredients.includes(i.id))
    };
    try {
        localStorage.setItem(draft.key, JSON.stringify(kept));
    } catch {
        // storage full or blocked: it's still on the screen
    }
}

function readKept(key: string): Kept | null {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null") as Kept | null;
    } catch {
        return null;
    }
}

function forget(key: string) {
    try { localStorage.removeItem(key); } catch { /* nothing was kept */ }
}


// ===== Swapping versions =====

function rowsOf(data: Database, recipeId: string): Rows {
    return { recipe: data.recipes.find((r) => r.id === recipeId) ?? null, lines: data.recipeLines.filter((l) => l.recipeId === recipeId) };
}

// The same data with another version of one recipe (everything else keeps its place in the lists)
function withRows(data: Database, recipeId: string, rows: Rows): Database {
    const there = data.recipes.some((r) => r.id === recipeId);
    const recipes = there
        ? data.recipes.flatMap((r) => r.id !== recipeId ? [r] : rows.recipe ? [rows.recipe] : [])
        : rows.recipe ? [...data.recipes, rows.recipe] : [...data.recipes];
    const first = data.recipeLines.findIndex((l) => l.recipeId === recipeId);
    const recipeLines = data.recipeLines.filter((l) => l.recipeId !== recipeId);
    recipeLines.splice(first === -1 ? recipeLines.length : first, 0, ...rows.lines);
    return { ...data, recipes, recipeLines };
}

// To compare two versions: the order of the lines doesn't count
function asText(rows: Rows): string {
    return stable({ recipe: rows.recipe, lines: [...rows.lines].sort((a, b) => a.id.localeCompare(b.id)) });
}

function matchRightAway(from: Recipe, ...others: (Recipe | null)[]) {
    for (const other of others) {
        if (other) Object.assign(other, Object.fromEntries(RIGHT_AWAY.map((field) => [field, from[field]])));
    }
}

// What everyone else should get: the saved version, without ingredients that aren't saved yet
function forEveryone(data: Database): Database {
    if (draft === null || !draft.touched) return data;
    const { recipeId } = draft;
    // IF something else uses a new ingredient already -> it can't wait
    const made = draft.newIngredients.filter((id) => !data.recipeLines.some((l) => l.ingredientId === id && l.recipeId !== recipeId)
        && !data.products.some((p) => p.ingredientId === id));
    return { ...withRows(data, recipeId, draft.saved), ingredients: data.ingredients.filter((i) => !made.includes(i.id)) };
}

// New data arrived (another device changed something): that's SAVED now, and MINE stays on the screen
function withMine(data: Database): Database {
    if (draft === null || !draft.touched) return data;
    if (!draftChanged()) {
        draft.touched = false;      // nothing of mine to protect
        draft.newIngredients = [];
        return data;
    }
    const made = draft.newIngredients;
    const mine = rowsOf(db, draft.recipeId);
    draft.saved = rowsOf(data, draft.recipeId);
    if (draft.saved.recipe) matchRightAway(draft.saved.recipe, draft.started.recipe, mine.recipe);
    const missing = db.ingredients.filter((i) => made.includes(i.id) && !data.ingredients.some((d) => d.id === i.id));
    return { ...withRows(data, draft.recipeId, mine), ingredients: [...data.ingredients, ...missing] };
}

setLayer({ out: forEveryone, in: withMine, drop: () => { draft = null; } });
