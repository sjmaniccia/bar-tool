// ===== push-alerts/index.ts =====
// Sends the notifications for one location:
//
//     PRICES  a manager changed a menu price -> the owners and GM      (price-alerts.sql)
//     NOTES   someone posted a note for tonight -> everyone else there (note-alerts.sql)
//     JOINS   someone used an invite code -> who can approve them      (migrations/..._lock_down_invites.sql)
//
//     POST {barId} -> {pushed: n} or {pushed: 0, reason}
//
//     CHECK   the caller is signed in and part of this location (their app calls this right after
//             the change syncs; it can only nudge, it can't pick what's said or who hears it)
//             OR they're waiting to be approved here: that only sends the joins
//     FIND    what's new in the last hour and hasn't been sent, and mark it sent FIRST,
//             so two phones calling at once can't send the same thing twice
//     SEND    to every phone those people turned notifications on for (_shared/apns.ts)
//             IF it reached nobody because sending failed -> unmark it, so the next nudge tries again
// Phones that are gone (app deleted, notifications off) are forgotten.
//
// Secrets: see _shared/apns.ts. Until they're set this does nothing; everything still shows in the app.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { admin, CORS, json, memberOf } from "../_shared/scan-server.ts";
import { apnsReady, sendPush } from "../_shared/apns.ts";
import { calledBy, joinWords, noteWords, priceWords, type Person } from "../_shared/push-words.ts";

interface Member extends Person {
    user_id: string;
    role: string;
    gm?: boolean;
}

// One message to every phone of these people -> how many were sent, and whether to try again later
//     (only when every send failed: IF one phone got it, trying again would tell them twice)
async function tell(db: SupabaseClient, people: Member[], title: string, words: (language: string) => string, data: Record<string, string>): Promise<{ sent: number; tryAgain: boolean }> {
    if (people.length === 0) return { sent: 0, tryAgain: false };
    const { data: phones } = await db.from("push_tokens").select("*").in("user_id", people.map((p) => p.user_id));
    const results = await Promise.all((phones ?? []).map(async (phone) => {
        const result = await sendPush(phone.token, title, words(phone.language ?? "en"), data);
        if (result === "gone") await db.from("push_tokens").delete().eq("token", phone.token);
        return result;
    }));
    const sent = results.filter((r) => r === "sent").length;
    return { sent, tryAgain: sent === 0 && results.includes("failed") };
}

async function sendPrices(db: SupabaseClient, barId: string, members: Member[], title: string): Promise<number> {
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    const { data: alerts } = await db.from("alerts").update({ pushed_at: new Date().toISOString() })
        .eq("bar_id", barId).eq("kind", "price").is("pushed_at", null).gte("created_at", since).select("*");
    const bosses = members.filter((m) => m.role === "owner" || (m.role === "manager" && m.gm === true));
    let pushed = 0;
    for (const alert of alerts ?? []) {
        const { sent, tryAgain } = await tell(db, bosses, title, () => priceWords(alert), { barId, recipeId: alert.recipe_id });
        pushed += sent;
        if (tryAgain) await db.from("alerts").update({ pushed_at: null }).eq("id", alert.id);
    }
    return pushed;
}

// Someone asked to join: a staff request goes to the owners, GM and managers; a manager one to the owners and GM
//     IF it's been answered already -> nothing to say
async function sendJoins(db: SupabaseClient, barId: string, members: Member[], title: string): Promise<number> {
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    const { data: alerts } = await db.from("alerts").update({ pushed_at: new Date().toISOString() })
        .eq("bar_id", barId).eq("kind", "join_request").is("pushed_at", null).gte("created_at", since).select("*");
    let pushed = 0;
    for (const alert of alerts ?? []) {
        const { data: request } = await db.from("join_requests").select("*").eq("id", alert.join_request).maybeSingle();
        if (request?.status !== "pending") continue;
        const who = members.filter((m) => m.role === "owner" || (m.role === "manager" && (m.gm === true || request.role === "staff")));
        const { sent, tryAgain } = await tell(db, who, title, (language) => joinWords(alert.by_name, language), { barId, page: "team" });
        pushed += sent;
        if (tryAgain) await db.from("alerts").update({ pushed_at: null }).eq("id", alert.id);
    }
    return pushed;
}

// Not on the team yet, but asked to be? They may only nudge their own kind of alert
async function isWaiting(db: SupabaseClient, req: Request, barId: string): Promise<boolean> {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data } = await db.auth.getUser(token);
    if (!data.user) return false;
    const { data: request } = await db.from("join_requests").select("*").eq("bar_id", barId).eq("user_id", data.user.id).eq("status", "pending").maybeSingle();
    const { data: place } = await db.from("bars").select("*").eq("id", barId).maybeSingle();
    return !!request && !!place && !place.deleted_at;
}

async function sendNotes(db: SupabaseClient, barId: string, members: Member[], title: string): Promise<number> {
    const { data: notes, error } = await db.rpc("claim_tonight_notes", { target: barId });
    if (error) {
        console.error("notes", error.message);      // note-alerts.sql isn't in yet: prices still go
        return 0;
    }
    let pushed = 0;
    for (const note of (notes ?? []) as { note_id: string; posted_by: string | null }[]) {
        const poster = calledBy(members.find((m) => m.user_id === note.posted_by));
        const { sent, tryAgain } = await tell(db, members.filter((m) => m.user_id !== note.posted_by), title, (language) => noteWords(poster, language), { barId });
        pushed += sent;
        if (tryAgain) await db.from("note_pushes").delete().eq("bar_id", barId).eq("note_id", note.note_id);
    }
    return pushed;
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
        const db = admin();
        const body = await req.json().catch(() => ({}));
        const barId = String(body.barId ?? "");
        const caller = await memberOf(db, req, barId);
        const waiting = caller instanceof Response && caller.status === 403 && await isWaiting(db, req, barId);
        if (caller instanceof Response && !waiting) return caller;
        if (!apnsReady()) return json({ pushed: 0, reason: "Push notifications aren't set up yet." });

        const { data: members } = await db.from("members").select("*").eq("bar_id", barId);
        const { data: place } = await db.from("bars").select("name").eq("id", barId).maybeSingle();
        const title = place?.name ?? "Agave";
        const team = (members ?? []) as Member[];
        const joins = await sendJoins(db, barId, team, title);
        if (waiting) return json({ pushed: joins });
        const pushed = joins + await sendPrices(db, barId, team, title) + await sendNotes(db, barId, team, title);
        return json({ pushed });
    } catch (e) {
        console.error(e);
        return json({ error: "Couldn't send the notifications." }, 500);
    }
});
