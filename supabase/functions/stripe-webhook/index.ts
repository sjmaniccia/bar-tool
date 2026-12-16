// ===== stripe-webhook/index.ts =====
// Stripe calls this whenever a payment or subscription changes. It's the ONLY thing that
// turns Pro on or off (supabase/billing.sql).
//
//     CHECK   the Stripe-Signature header, with the webhook's signing secret: anything not
//             signed by Stripe is refused (this function has no sign-in, so this is the lock)
//     READ    which location it's about, from checkout.session.completed or
//             customer.subscription.created/updated/deleted
//     GONE?   the place was deleted but this would still charge them -> cancel it now. Deleting
//             already stops payments; this is the backup if that ever didn't go through
//     LOOK UP everything that customer has, fresh from Stripe (_shared/one-plan.ts). Messages can
//             arrive late or out of order, so what's inside one is never saved
//     SAVE    the place's plan: active, past_due (still Pro while Stripe retries), or canceled
//             (_shared/billing.ts planFromSubscription)
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_..., from the webhook in Stripe)
// supabase/config.toml turns off Supabase's sign-in check for this function (Stripe can't sign in).

import Stripe from "npm:stripe@17";
import { admin, env } from "../_shared/scan-server.ts";
import { planFromSubscription } from "../_shared/billing.ts";
import { planNow } from "../_shared/one-plan.ts";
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
        let barId = "";
        let subId = "";
        let customer = "";
        if (event.type === "checkout.session.completed") {
            const session = event.data.object as Stripe.Checkout.Session;
            barId = session.client_reference_id ?? "";
            subId = idOf(session.subscription);
            customer = idOf(session.customer);
        } else if (event.type.startsWith("customer.subscription.")) {
            const sub = event.data.object as Stripe.Subscription;
            barId = sub.metadata?.barId ?? "";
            subId = sub.id;
            customer = idOf(sub.customer);
        } else {
            return new Response("ignored", { status: 200 });
        }
        if (!barId || !subId) return new Response("nothing to change", { status: 200 });
        const db = admin();
        const subs = stripe.subscriptions as unknown as Subscriptions;

        // GONE? (deleted for good = no row; deleted but restorable = deleted_at)
        const { data: bar, error: barError } = await db.from("bars").select("deleted_at").eq("id", barId).maybeSingle();
        if (barError) throw barError;
        if (!bar || bar.deleted_at) await cancelLeftover(subs, subId);
        if (!bar) return new Response("that place is gone", { status: 200 });       // nowhere to save a plan

        // LOOK UP
        const { data: plan, error: planError } = await db.from("bar_plans").select("stripe_customer_id").eq("bar_id", barId).maybeSingle();
        if (planError) throw planError;
        const sub = await planNow(subs, [customer, plan?.stripe_customer_id]);
        const update = sub ? planFromSubscription(sub) : null;
        if (!update) return new Response("nothing to change", { status: 200 });

        const { error } = await db.from("bar_plans").upsert({ bar_id: barId, ...update, updated_at: new Date().toISOString() });
        if (error) throw error;
        return new Response("ok", { status: 200 });
    } catch (e) {
        console.error(e);
        return new Response("Couldn't save the plan.", { status: 500 });      // Stripe will try again
    }
});

// Stripe sends either an id or the whole thing
function idOf(value: string | { id: string } | null | undefined): string {
    return typeof value === "string" ? value : value?.id ?? "";
}
