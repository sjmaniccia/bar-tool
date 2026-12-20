// ===== push-alerts/index.ts =====
// Sends the notifications for one location:
//
//     PRICES  a manager changed a menu price -> the owners and GM      (price-alerts.sql)
//     NOTES   someone posted a note for tonight -> everyone else there (note-alerts.sql)
//
//     POST {barId} -> {pushed: n} or {pushed: 0, reason}
//
//     CHECK   the caller is signed in and part of this location (their app calls this right after
//             the change syncs; it can only nudge, it can't pick what's said or who hears it)
//     FIND    what's new in the last hour and hasn't been sent, and mark it sent FIRST,
//             so two phones calling at once can't send the same thing twice
//     SEND    to every phone those people turned notifications on for (_shared/apns.ts)
// Phones that are gone (app deleted, notifications off) are forgotten.
//
// Secrets: see _shared/apns.ts. Until they're set this does nothing; everything still shows in the app.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { admin, CORS, json } from "../_shared/scan-server.ts";
import { apnsReady, sendPush } from "../_shared/apns.ts";
import { calledBy, noteWords, priceWords, type Person } from "../_shared/push-words.ts";

interface Member extends Person {
    user_id: string;
    role: string;
    gm?: boolean;
}

// One message to every phone of these people -> how many were sent
async function tell(db: SupabaseClient, people: Member[], title: string, words: (language: string) => string, data: Record<string, string>): Promise<number> {
    if (people.length === 0) return 0;
    const { data: phones } = await db.from("push_tokens").select("*").in("user_id", people.map((p) => p.user_id));
    const results = await Promise.all((phones ?? []).map(async (phone) => {
        const result = await sendPush(phone.token, title, words(phone.language ?? "en"), data);
        if (result === "gone") await db.from("push_tokens").delete().eq("token", phone.token);
        return result;
    }));
    return results.filter((r) => r === "sent").length;
}

async function sendPrices(db: SupabaseClient, barId: string, members: Member[], title: string): Promise<number> {
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    const { data: alerts } = await db.from("alerts").update({ pushed_at: new Date().toISOString() })
        .eq("bar_id", barId).is("pushed_at", null).gte("created_at", since).select("*");
    const bosses = members.filter((m) => m.role === "owner" || (m.role === "manager" && m.gm === true));
    let pushed = 0;
    for (const alert of alerts ?? []) pushed += await tell(db, bosses, title, () => priceWords(alert), { barId, recipeId: alert.recipe_id });
    return pushed;
}

async function sendNotes(db: SupabaseClient, barId: string, members: Member[], title: string): Promise<number> {
    const { data: notes, error } = await db.rpc("claim_tonight_notes", { target: barId });
    if (error) {
        console.error("notes", error.message);      // note-alerts.sql isn't in yet: prices still go
        return 0;
    }
    let pushed = 0;
    for (const note of (notes ?? []) as { posted_by: string | null }[]) {
        const poster = calledBy(members.find((m) => m.user_id === note.posted_by));
        pushed += await tell(db, members.filter((m) => m.user_id !== note.posted_by), title, (language) => noteWords(poster, language), { barId });
    }
    return pushed;
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
        const db = admin();
        const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
        const { data: who } = await db.auth.getUser(token);
        if (!who.user) return json({ error: "Sign in first." }, 401);
        const body = await req.json().catch(() => ({}));
        const barId = String(body.barId ?? "");
        const { data: members } = await db.from("members").select("*").eq("bar_id", barId);
        if (!(members ?? []).some((m) => m.user_id === who.user.id)) return json({ error: "You're not part of this location." }, 403);
        if (!apnsReady()) return json({ pushed: 0, reason: "Push notifications aren't set up yet." });

        const { data: place } = await db.from("bars").select("name").eq("id", barId).maybeSingle();
        const title = place?.name ?? "Agave";
        const team = members as Member[];
        const pushed = await sendPrices(db, barId, team, title) + await sendNotes(db, barId, team, title);
        return json({ pushed });
    } catch (e) {
        console.error(e);
        return json({ error: "Couldn't send the notifications." }, 500);
    }
});
