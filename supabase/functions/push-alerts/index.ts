// ===== push-alerts/index.ts =====
// Sends the GM and owners a push notification for each new alert (price-alerts.sql),
// like "Jess changed Gimlet: $12.00 → $13.00".
//
//     POST {barId} -> {pushed: n} or {pushed: 0, reason}
//
//     CHECK   the caller is signed in and part of this location (the manager's app calls this
//             right after the change syncs; it can only nudge, it can't write or read alerts)
//     FIND    alerts for this location from the last hour that haven't been pushed yet
//     SEND    one notification per alert to every phone of every owner and GM (_shared/apns.ts)
//     MARK    them pushed (even if nobody has a phone set up: they still show on Home in Agave)
// Phones that are gone (app deleted, notifications off) are forgotten.
//
// Secrets: see _shared/apns.ts. Until they're set this does nothing, and alerts still show in the app.

import { admin, CORS, json } from "../_shared/scan-server.ts";
import { apnsReady, sendPush } from "../_shared/apns.ts";

function money(n: number | null): string {
    return n === null ? "no price" : "$" + Number(n).toFixed(2);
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
        const { data: me } = await db.from("members").select("role").eq("bar_id", barId).eq("user_id", who.user.id).maybeSingle();
        if (!me) return json({ error: "You're not part of this location." }, 403);

        const since = new Date(Date.now() - 3600 * 1000).toISOString();
        const { data: alerts } = await db.from("alerts").select("*").eq("bar_id", barId).is("pushed_at", null).gte("created_at", since).order("created_at");
        if (!alerts || alerts.length === 0) return json({ pushed: 0 });
        // Mark them first, so two phones calling at once can't send the same alert twice
        const ids = alerts.map((a) => a.id);
        await db.from("alerts").update({ pushed_at: new Date().toISOString() }).in("id", ids);
        if (!apnsReady()) return json({ pushed: 0, reason: "Push notifications aren't set up yet." });

        // Who hears about it: owners and the GM
        const { data: bosses } = await db.from("members").select("*").eq("bar_id", barId);
        const bossIds = (bosses ?? []).filter((m) => m.role === "owner" || (m.role === "manager" && m.gm === true)).map((m) => m.user_id);
        if (bossIds.length === 0) return json({ pushed: 0 });
        const { data: phones } = await db.from("push_tokens").select("token").in("user_id", bossIds);
        const { data: place } = await db.from("bars").select("name").eq("id", barId).maybeSingle();

        let pushed = 0;
        for (const alert of alerts) {
            const title = place?.name ?? "Agave";
            const text = alert.by_name + " changed " + alert.recipe_name + ": " + money(alert.old_price) + " → " + money(alert.new_price);
            for (const phone of phones ?? []) {
                const result = await sendPush(phone.token, title, text, { barId, recipeId: alert.recipe_id });
                if (result === "sent") pushed++;
                if (result === "gone") await db.from("push_tokens").delete().eq("token", phone.token);
            }
        }
        return json({ pushed });
    } catch (e) {
        console.error(e);
        return json({ error: "Couldn't send the notifications." }, 500);
    }
});
