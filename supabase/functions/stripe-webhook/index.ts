// ===== stripe-webhook/index.ts =====
// Stripe calls this whenever a payment or subscription changes. It's the ONLY thing that
// turns Pro on or off (supabase/billing.sql).
//
//     CHECK   the Stripe-Signature header, with the webhook's signing secret: anything not
//             signed by Stripe is refused (this function has no sign-in, so this is the lock)
//     READ    checkout.session.completed            -> look up the new subscription
//             customer.subscription.created/updated/deleted
//     GONE?   the place was deleted but this would still charge them -> cancel it now. Deleting
//             already stops payments; this is the backup if that ever didn't go through
//     SAVE    the place's plan: active, past_due (still Pro while Stripe retries), or canceled
//             (_shared/billing.ts planFromSubscription)
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_..., from the webhook in Stripe)
// supabase/config.toml turns off Supabase's sign-in check for this function (Stripe can't sign in).

import Stripe from "npm:stripe@17";
import { admin, env } from "../_shared/scan-server.ts";
import { planFromSubscription, type SubscriptionLike } from "../_shared/billing.ts";
import { cancelLeftover, type Subscriptions } from "../_shared/stop-billing.ts";

Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response("Use POST.", { status: 405 });
    const secret = env("STRIPE_WEBHOOK_SECRET");
    if (!env("STRIPE_SECRET_KEY") || !secret) return new Response("Not set up.", { status: 503 });
    const stripe = new Stripe(env("STRIPE_SECRET_KEY"), { httpClient: Stripe.createFetchHttpClient() });

    // CHECK: signed by Stripe?
    let event: Stripe.Event;
    try {
        const raw = await req.text();
        event = await stripe.webhooks.constructEventAsync(raw, req.headers.get("Stripe-Signature") ?? "", secret, undefined, Stripe.createSubtleCryptoProvider());
    } catch {
        return new Response("Bad signature.", { status: 400 });
    }

    try {
        let sub: SubscriptionLike | null = null;
        let barId = "";
        if (event.type === "checkout.session.completed") {
            const session = event.data.object as Stripe.Checkout.Session;
            barId = session.client_reference_id ?? "";
            if (typeof session.subscription === "string") sub = await stripe.subscriptions.retrieve(session.subscription) as unknown as SubscriptionLike;
        } else if (event.type.startsWith("customer.subscription.")) {
            sub = event.data.object as unknown as SubscriptionLike;
            barId = sub.metadata?.barId ?? "";
        } else {
            return new Response("ignored", { status: 200 });
        }
        // GONE? (deleted for good = no row; deleted but restorable = deleted_at)
        if (barId && sub) {
            const { data: bar, error: barError } = await admin().from("bars").select("deleted_at").eq("id", barId).maybeSingle();
            if (barError) throw barError;
            if (!bar || bar.deleted_at) sub = await cancelLeftover(stripe.subscriptions as unknown as Subscriptions, sub.id);
            if (!bar) return new Response("that place is gone", { status: 200 });       // nowhere to save a plan
        }
        const update = sub ? planFromSubscription(sub) : null;
        if (!barId || !update) return new Response("nothing to change", { status: 200 });

        const { error } = await admin().from("bar_plans").upsert({ bar_id: barId, ...update, updated_at: new Date().toISOString() });
        if (error) throw error;
        return new Response("ok", { status: 200 });
    } catch (e) {
        console.error(e);
        return new Response("Couldn't save the plan.", { status: 500 });      // Stripe will try again
    }
});
