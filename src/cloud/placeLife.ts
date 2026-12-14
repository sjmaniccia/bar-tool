// ===== placeLife.ts =====
// Leaving a location, deleting one, and bringing a deleted one back (supabase/place-delete.sql).
//
//     leavePlace(id)       I leave; the last owner can't (they hand it over or delete it)
//     deletePlace(id)      owners: hidden from everyone at once, restorable for 30 days,
//                          and a restore link is emailed to me (place-deleted function)
//     deletedPlaces()      what I can still restore ("Recently deleted" in Account)
//     restorePlace(...)    by the code in the email, or by id from Account
// After leaving or deleting, the location is gone from this device (session.goneFrom).

import { supabase } from "./client";
import { goneFrom, refreshPlaces, switchPlace } from "./session";

export interface DeletedPlace {
    id: string;
    name: string;
    restoreUntil: Date;
}

// Postgres messages come back as "Only an owner can..." -> show them as they are
const reason = (message: string) => message.replace(/^.*?:\s*/, "").trim() || message;

export async function leavePlace(placeId: string, userId: string, name: string): Promise<string | null> {
    const { error } = await supabase!.rpc("remove_member", { target_bar: placeId, target_user: userId });
    if (error) {
        return /at least one owner/i.test(error.message)
            ? "You're the only owner. Hand " + name + " over or make someone else an owner first."
            : reason(error.message);
    }
    await goneFrom(placeId, "You left " + name + ".");
    return null;
}

// -> {emailed} if it worked (emailed = the restore link went out), or an error message
export async function deletePlace(placeId: string, name: string): Promise<{ emailed: boolean } | string> {
    const { error } = await supabase!.rpc("delete_place", { target: placeId });
    if (error) {
        return /function .* does not exist|could not find the function/i.test(error.message)
            ? "Deleting locations isn't set up yet: run supabase/place-delete.sql."
            : reason(error.message);
    }
    let emailed = false;
    try {
        const { data } = await supabase!.functions.invoke("place-deleted", { body: { barId: placeId } });
        emailed = (data as { emailed?: boolean } | null)?.emailed === true;
    } catch {
        // no email: it can still be restored from Account > Recently deleted
    }
    await goneFrom(placeId, name + " was deleted. " + (emailed ? "We emailed you a link to restore it for 30 days." : "You can restore it from Settings for 30 days."));
    return { emailed };
}

export async function deletedPlaces(): Promise<DeletedPlace[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("my_deleted_places");
    if (error || !Array.isArray(data)) return [];      // place-delete.sql not run yet: nothing to show
    return (data as { bar_id: string; bar_name: string; restore_until: string }[])
        .map((row) => ({ id: row.bar_id, name: row.bar_name, restoreUntil: new Date(row.restore_until) }));
}

// -> the restored place's name, or {error}
export async function restorePlace(by: { code: string } | { id: string }): Promise<{ name: string } | { error: string }> {
    const args = "code" in by ? { code: by.code } : { code: null, target: by.id };
    const { data, error } = await supabase!.rpc("restore_place", args);
    if (error) return { error: reason(error.message) };
    const row = (data as { bar_id: string; bar_name: string }[] | null)?.[0];
    if (!row) return { error: "Couldn't restore it. Try again." };
    await refreshPlaces();
    await switchPlace(row.bar_id);
    return { name: row.bar_name };
}

// How many days are left, for "Restore by Dec 30 (12 days)"
export function daysLeft(until: Date, now = new Date()): number {
    return Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 86400000));
}
