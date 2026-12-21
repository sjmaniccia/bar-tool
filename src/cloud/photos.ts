// ===== photos.ts =====
// Recipe pictures: cut one out of a scanned page, or take one, and keep it.
//
//     cropPhoto(file, box)   the part of a photo inside a box (from the scanner), as a JPEG
//     shrinkForRecipe(file)  a whole photo, made small enough to keep
//     savePhoto(...)         signed in: upload to Supabase Storage (recipe-photos.sql) -> its web address
//                            the demo (no account): a small picture kept inside the recipe itself
//     removePhoto(url)       deletes an uploaded picture (best effort)
//     saveLogo(...)          a location's logo, as PNG (data/brand.ts)
//     changeRecipePhoto, changeLogo
//                            save the new picture, show it, THEN delete the old one
//
// Uploading takes a few seconds. IF another location was opened meanwhile, the new picture is
// thrown away and the old one is left alone.

import { supabase } from "./client";
import { currentSession, stillOpen } from "./session";
import { db } from "../data/storage";
import { updateRecipeNow } from "../data/actions";
import { savedBrand, setPlaceBrand } from "../data/brand";
import { findById } from "../data/utils";
import type { PhotoBox } from "../../supabase/functions/_shared/recipe-scan";
import { t } from "../language";

const KEEP_SIDE = 1000;      // big enough for a phone screen, small enough to load fast
const DEMO_SIDE = 420;       // kept in this browser's storage, so smaller

// Draw part of an image onto a canvas, at most maxSide on its long side -> a JPEG blob
async function draw(file: Blob, box: PhotoBox | null, maxSide: number): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    const sx = box ? box.x * bitmap.width : 0;
    const sy = box ? box.y * bitmap.height : 0;
    const sw = box ? box.w * bitmap.width : bitmap.width;
    const sh = box ? box.h * bitmap.height : bitmap.height;
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the picture"))), "image/jpeg", 0.84));
}

export function cropPhoto(file: Blob, box: PhotoBox): Promise<Blob> {
    return draw(file, box, KEEP_SIDE);
}

export function shrinkForRecipe(file: Blob): Promise<Blob> {
    return draw(file, null, KEEP_SIDE);
}

function asDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

// Keep a picture -> its address to put on the recipe, or an error message
//     placeId null = the demo: a small copy stored in the recipe itself
export async function savePhoto(placeId: string | null, picture: Blob): Promise<{ url: string } | { error: string }> {
    if (placeId === null || !supabase) {
        try {
            return { url: await asDataUrl(await draw(picture, null, DEMO_SIDE)) };
        } catch (e) {
            return { error: e instanceof Error ? e.message : "Couldn't keep the picture" };
        }
    }
    const path = placeId + "/" + crypto.randomUUID() + ".jpg";
    const { error } = await supabase.storage.from("recipe-photos").upload(path, picture, { contentType: "image/jpeg", cacheControl: "31536000" });
    if (error) {
        if (/bucket not found/i.test(error.message)) return { error: "Recipe photos aren't set up yet: run supabase/recipe-photos.sql." };
        return { error: error.message };
    }
    return { url: supabase.storage.from("recipe-photos").getPublicUrl(path).data.publicUrl };
}

export async function removePhoto(url: string) {
    if (!supabase || !url.includes("/recipe-photos/")) return;
    const path = url.split("/recipe-photos/")[1];
    if (path) await supabase.storage.from("recipe-photos").remove([path]);
}

// Delete a recipe's old picture, unless another recipe still shows it
//     Only one in this location's own folder: a copied recipe that kept another location's
//     picture (or My recipes') must never delete it out from under them
export function dropIfUnused(url: string, recipeId: string) {
    const here = currentSession().place?.id;
    if (!here || !url.includes("/recipe-photos/" + here + "/")) return;
    if (!db.recipes.some((r) => r.id !== recipeId && r.photo === url)) void removePhoto(url);
}

// Why a picture wasn't kept. switched = another location is open now, so don't try any more
export interface NotKept { error: string; switched?: boolean }
const SWITCHED = (): NotKept => ({ error: t("Another location was opened before it finished."), switched: true });

// Give a recipe a new picture -> null, or why it wasn't kept
//     IF the recipe was deleted meanwhile -> throw the new picture away
export async function changeRecipePhoto(placeId: string | null, recipeId: string, picture: Blob): Promise<NotKept | null> {
    const kept = await savePhoto(placeId, picture).catch(() => ({ error: "Couldn't reach the server." }));
    if ("error" in kept) return kept;
    const open = await stillOpen(placeId);
    const recipe = open ? findById(db.recipes, recipeId) : null;
    if (recipe === null) {
        void removePhoto(kept.url);
        return open ? { error: t("That recipe was deleted.") } : SWITCHED();
    }
    const old = recipe.photo;
    updateRecipeNow(recipeId, { photo: kept.url });
    dropIfUnused(old, recipeId);
    return null;
}

// Give the location a new logo -> null, or why it wasn't kept
export async function changeLogo(placeId: string | null, file: Blob): Promise<NotKept | null> {
    const kept = await saveLogo(placeId, file).catch(() => ({ error: "Couldn't reach the server." }));
    if ("error" in kept) return kept;
    if (!(await stillOpen(placeId))) {
        void removePhoto(kept.url);
        return SWITCHED();
    }
    const old = savedBrand(db).logo;
    setPlaceBrand({ logo: kept.url });
    if (old) void removePhoto(old);
    return null;
}


// A place's logo: at most 512px on its long side, kept as PNG (a transparent logo stays
// transparent on dark mode). Signed in: uploaded beside the recipe photos; the demo: kept inline.
export async function saveLogo(placeId: string | null, file: Blob): Promise<{ url: string } | { error: string }> {
    let picture: Blob;
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, (placeId === null ? 256 : 512) / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        picture = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png"));
    } catch {
        return { error: "Couldn't read that picture. Try a PNG or JPEG." };
    }
    if (placeId === null || !supabase) return { url: await asDataUrl(picture) };
    const path = placeId + "/logo-" + crypto.randomUUID() + ".png";
    const { error } = await supabase.storage.from("recipe-photos").upload(path, picture, { contentType: "image/png", cacheControl: "31536000" });
    if (error) return { error: /bucket not found/i.test(error.message) ? "Pictures aren't set up yet: run supabase/recipe-photos.sql." : error.message };
    return { url: supabase.storage.from("recipe-photos").getPublicUrl(path).data.publicUrl };
}
