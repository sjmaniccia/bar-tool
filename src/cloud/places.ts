// ===== places.ts =====
// More than one location: read another location's data, and send it recipes.
//     Only places where you're an owner or manager (staff can't send house recipes anywhere),
//     and never a "My recipes" book or a family recipe book.
// Also the other way around: bring recipes from my own My recipes book into the open location.

import { supabaseTransport } from "./client";
import { loadCopy } from "./deviceCopy";
import { savePhoto } from "./photos";
import { fromSnapshot, snapshotOfRows, withChanges, type Change } from "./records";
import { currentSession, myRecipesBook, stillOpen, type PlaceInfo } from "./session";
import { updateRecipeNow } from "../data/actions";
import { commit, db, emptyData } from "../data/storage";
import { applyAdditions, planBring, planCopy, type CopyPlan } from "../data/placeCopy";
import type { Database } from "../data/types";

// The business places I run (the open one included)
export function placesIManage(places: PlaceInfo[]): PlaceInfo[] {
    return places.filter((b) => b.role !== "staff" && !b.personal && !b.recipeBook);
}

// A place's data: the open one from memory, any other fetched fresh from the server
export async function placeData(placeId: string): Promise<Database> {
    if (placeId === currentSession().place?.id) return db;
    const rows = await supabaseTransport.fetchAll(placeId);
    return fromSnapshot(snapshotOfRows(rows));
}

// What sending would do there (to show before sending)
export async function previewSend(recipeId: string, placeId: string): Promise<CopyPlan> {
    const session = currentSession();
    return planCopy(db, recipeId, await placeData(placeId), session.place?.id ?? "", session.userId);
}

// Send it: write the plan's changes into that location, each picture copied into its folder
export async function sendRecipe(recipeId: string, placeId: string): Promise<CopyPlan> {
    const plan = await previewSend(recipeId, placeId);
    await photosOfTheirOwn(placeId, plan.changes);
    await supabaseTransport.push(placeId, plan.changes);
    return plan;
}

// Sent recipes get their own copy of each picture. Sharing one file, a new picture at
// either location would delete the other's.
//     IF one can't be copied (no signal) -> it keeps the original (and nobody deletes it: photos.ts)
async function photosOfTheirOwn(placeId: string, changes: Change[]) {
    for (const change of changes) {
        const recipe = change.kind === "recipes" ? change.data as { photo?: string } | null : null;
        const photo = recipe?.photo ?? "";
        if (!photo.includes("/recipe-photos/") || photo.includes("/recipe-photos/" + placeId + "/")) continue;
        try {
            const kept = await savePhoto(placeId, await (await fetch(photo)).blob());
            if ("url" in kept) recipe!.photo = kept.url;
        } catch { /* keeps the original */ }
    }
}

// Everything in my own book, even a recipe typed a moment ago that hasn't been sent yet
//     = what the server has (no signal: this device's copy), with this device's unsent changes on top
export async function myBookData(): Promise<Database> {
    const book = myRecipesBook();
    if (book === null) return emptyData();
    if (book.id === currentSession().place?.id) return db;
    const copy = await loadCopy(book.id);
    try {
        return withChanges(snapshotOfRows(await supabaseTransport.fetchAll(book.id)), copy?.unsent ?? []);
    } catch (error) {
        if (copy === null || copy.unreadable) throw error;
        return withChanges(copy.base, copy.unsent);
    }
}

// Copy these from my book into the open location (saved and sent like anything typed here)
export function bringRecipes(book: Database, recipeIds: string[]) {
    const session = currentSession();
    const placeId = session.place?.id ?? null;
    const { changes } = planBring(book, recipeIds, db, myRecipesBook()?.id ?? "", session.userId);
    applyAdditions(db, changes);
    commit();
    void keepPhotosHere(placeId, changes);
}

// Give the location its own copy of each picture, so deleting one in My recipes doesn't take it from here
//     IF one can't be copied (no signal) -> it keeps showing the original
async function keepPhotosHere(placeId: string | null, changes: Change[]) {
    for (const { kind, id, data } of changes) {
        const photo = kind === "recipes" ? (data as { photo?: string } | null)?.photo : "";
        if (!photo || !photo.includes("/recipe-photos/")) continue;
        try {
            const kept = await savePhoto(placeId, await (await fetch(photo)).blob());
            if (!(await stillOpen(placeId))) return;
            if ("url" in kept && db.recipes.some((r) => r.id === id && r.photo === photo)) updateRecipeNow(id, { photo: kept.url });
        } catch { /* keeps the original */ }
    }
}
