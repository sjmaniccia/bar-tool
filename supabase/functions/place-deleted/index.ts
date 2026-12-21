// ===== place-deleted/index.ts =====
// Right after an owner deletes a place in the app, this makes sure its payments stopped and
// emails them a restore link.
//
//     POST {barId} -> {emailed: true} or {emailed: false, reason}
//
//     CHECK   who's asking, from their sign-in token
//     FIND    the place: it must be deleted, BY THEM (so nobody can get someone else's link)
//     STOP    its Agave Pro payments (_shared/stop-billing.ts). The app already did this before
//             deleting; older iPhone apps don't, so it's done here too (twice is harmless)
//     SEND    one email to their own address, with the restore link (_shared/place-email.ts),
//             a few a day at most (server-limits.sql)
// The delete itself already happened in the database (place-delete.sql). If this email
// fails, the place can still be restored from Account > Recently deleted.
//
// Secrets (Supabase > Edge Functions > Secrets):
//     STRIPE_SECRET_KEY  already set for billing
//     RESEND_API_KEY   already set for feedback
//     EMAIL_FROM       who it's from, e.g. "Agave <hello@getagaveapp.com>"
//                      (falls back to INVOICE_FROM if that's the only one set)

import Stripe from "npm:stripe@17";
import { admin, CORS, env, json } from "../_shared/scan-server.ts";
import { sendEmail } from "../_shared/send-email.ts";
import { stopPayments, type Subscriptions } from "../_shared/stop-billing.ts";
import { deletedPlaceEmail } from "../_shared/place-email.ts";

const WEB_ADDRESS = "https://www.getagaveapp.com/";
const RESTORE_DAYS = 30;       // same as restore_days() in place-delete.sql

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
        const db = admin();
        const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
        const { data: who, error: whoError } = await db.auth.getUser(token);
        if (whoError || !who.user?.email) return json({ error: "Sign in first." }, 401);

        const body = await req.json().catch(() => ({}));
        const barId = String(body.barId ?? "");
        const { data: bar } = await db.from("bars").select("name, deleted_at, deleted_by, restore_code").eq("id", barId).maybeSingle();
        if (!bar || !bar.deleted_at || bar.deleted_by !== who.user.id || !bar.restore_code) {
            return json({ emailed: false, reason: "That place wasn't deleted by you." }, 404);
        }

        // STOP payments. IF Stripe can't be reached, still send the email (stripe-webhook is the backup)
        let hadPlan = false;
        try {
            const { data: plan } = await db.from("bar_plans").select("stripe_customer_id").eq("bar_id", barId).maybeSingle();
            if (plan?.stripe_customer_id && env("STRIPE_SECRET_KEY")) {
                const stripe = new Stripe(env("STRIPE_SECRET_KEY"), { httpClient: Stripe.createFetchHttpClient() });
                hadPlan = await stopPayments(stripe.subscriptions as unknown as Subscriptions, plan.stripe_customer_id);
            }
        } catch (e) {
            console.error("couldn't stop payments for deleted place", barId, e);
        }

        const key = env("RESEND_API_KEY");
        const from = env("EMAIL_FROM") || env("INVOICE_FROM");
        if (!key || !from) return json({ emailed: false, reason: "Email isn't set up yet." });
        const { data: mayGo, error: limitError } = await db.rpc("claim_emails", { email_kind: "deleted", target_bar: barId, who: who.user.id, how_many: 1 });
        if (limitError) console.error("claim_emails", limitError);      // server-limits.sql isn't in yet
        if (mayGo !== true) return json({ emailed: false, reason: "That email was already sent today." });
        const { count } = await db.from("members").select("user_id", { count: "exact", head: true }).eq("bar_id", barId);

        const mail = deletedPlaceEmail({
            placeName: bar.name,
            restoreUrl: WEB_ADDRESS + "#/restore/" + bar.restore_code,
            restoreUntil: new Date(Date.parse(bar.deleted_at) + RESTORE_DAYS * 86400000),
            people: Math.max(0, (count ?? 1) - 1),
            paymentsStopped: hadPlan
        });
        const sent = await sendEmail(key, { from, to: [who.user.email], subject: mail.subject, text: mail.text, html: mail.html });
        return json(sent ? { emailed: true } : { emailed: false, reason: "The email didn't send." });
    } catch (e) {
        console.error(e);
        return json({ error: "Couldn't send the email." }, 500);
    }
});
