// ===== avatar.ts =====
// Your picture, so the team sees a face instead of initials (supabase/avatars.sql).
//
//     squareAvatar(file)   the middle square of a photo, 400 x 400, as a JPEG
//     saveAvatar(file)     UPLOAD to avatars/<my id>/<random>.jpg
//                          THEN put its address on my account
//                          THEN delete the old one (if it was ours, not Google's)
//     removeAvatar()       back to initials

import { supabase } from "./client";

const SIDE = 400;
const BUCKET = "avatars";

export async function squareAvatar(file: Blob): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(SIDE, side);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that picture."))), "image/jpeg", 0.86));
}

// Only pictures in our own bucket get deleted (a Google picture isn't ours to delete)
function ourPath(url: string): string | null {
    const marker = "/" + BUCKET + "/";
    return url.includes("/storage/") && url.includes(marker) ? url.split(marker)[1] : null;
}

// -> the new picture's address, or {error}
export async function saveAvatar(file: Blob, userId: string, oldUrl: string): Promise<{ url: string } | { error: string }> {
    let picture: Blob;
    try {
        picture = await squareAvatar(file);
    } catch {
        return { error: "Couldn't read that picture. Try a JPEG or PNG." };
    }
    const path = userId + "/" + crypto.randomUUID() + ".jpg";
    const { error } = await supabase!.storage.from(BUCKET).upload(path, picture, { contentType: "image/jpeg", cacheControl: "31536000" });
    if (error) {
        return { error: /bucket not found/i.test(error.message) ? "Pictures aren't set up yet: run supabase/avatars.sql." : error.message };
    }
    const url = supabase!.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    const saved = await supabase!.auth.updateUser({ data: { agave_avatar: url } });
    if (saved.error) return { error: saved.error.message };
    const old = ourPath(oldUrl);
    if (old) await supabase!.storage.from(BUCKET).remove([old]);
    return { url };
}

export async function removeAvatar(oldUrl: string): Promise<string | null> {
    // "" = no picture, not even Google's (cloud/profile.ts avatarOf)
    const { error } = await supabase!.auth.updateUser({ data: { agave_avatar: "" } });
    if (error) return error.message;
    const old = ourPath(oldUrl);
    if (old) await supabase!.storage.from(BUCKET).remove([old]);
    return null;
}
