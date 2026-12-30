// ===== billing/index.ts =====
// Agave Pro: the owner taps Start Pro (or Manage billing) in the app, and this opens Stripe.
//
//     POST {barId, action: "checkout", interval: "month" | "year"} -> {url}   Stripe's checkout page
//     POST {barId, action: "portal"}                                -> {url}   Stripe's billing page
//     POST {action: "selling"}         -> {open}      can Pro be bought yet? (PAYMENTS_OPEN, below)
//     POST {barId, action: "stop"}     -> {stopped}   about to delete the location: no more charges
//     POST {barId, action: "resume"}   -> {resumed}   it was restored (_shared/stop-billing.ts)
//
//     CHECK   signed in, and an OWNER of the place (managers and staff can't buy or cancel)
//     FIND    the place's Stripe customer, or make one (its id is kept in bar_plans, never sent out)
//     OPEN    checkout for the monthly or yearly price, with a box for promotion codes
//             (the founding-bar offer is a promotion code made in Stripe: no code change)
//             already paying? -> the billing page instead, so nobody pays twice. Stripe is asked,
//             not just our own note, which can be a few seconds behind (_shared/one-plan.ts)
//             still on the free trial? -> nothing is charged until the trial ends
//     BACK    either way the person lands on pro-thanks.html (it says what happened, and
//             works in the iPhone app's in-app browser, where the web app isn't signed in)
//     The plan itself changes only when Stripe tells stripe-webhook the payment went through.
//
// Secrets (Supabase > Edge Functions > Secrets, see SETUP-BILLING.md):
//     STRIPE_SECRET_KEY        a restricted key from Stripe (never the app; never GitHub)
//     STRIPE_PRICE_MONTHLY     the $29.99/month price's id (price_...)
//     STRIPE_PRICE_YEARLY      the $299.88/year price's id (price_...)
//     PAYMENTS_OPEN            the switch for selling Pro: "yes" = on. Anything else, or missing = off:
//                              checkout is refused, and the app says plans aren't open yet

import Stripe from "npm:stripe@17";
import { admin, CORS, env, json } from "../_shared/scan-server.ts";
import { priceFor, trialEndForCheckout } from "../_shared/billing.ts";
import { type Checkouts, clearForCheckout } from "../_shared/one-plan.ts";
import { resumePayments, stopPayments, type Subscriptions } from "../_shared/stop-billing.ts";

const selling = () => env("PAYMENTS_OPEN").trim().toLowerCase() === "yes" && env("STRIPE_SECRET_KEY") !== "";

const WEB_ADDRESS = "https://www.getagaveapp.com/";

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
        const body = await req.json().catch(() => ({}));
        if (body.action === "selling") return json({ open: selling() });
        if (body.action === "checkout" && !selling()) return json({ error: "Paid plans aren't open yet. Nothing was charged." }, 503);
        if (!env("STRIPE_SECRET_KEY")) return json({ error: "Payments aren't set up yet." }, 503);
        const stripe = new Stripe(env("STRIPE_SECRET_KEY"), { httpClient: Stripe.createFetchHttpClient() });
        const db = admin();

        // CHECK: signed in, and the owner
        const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
        const { data: who } = await db.auth.getUser(token);
        if (!who?.user) return json({ error: "Sign in first." }, 401);
        const barId = String(body.barId ?? "");
        const { data: member } = await db.from("members").select("role").eq("bar_id", barId).eq("user_id", who.user.id).maybeSingle();
        if (member?.role !== "owner") return json({ error: "Only the owner can change the plan." }, 403);

        const { data: bar, error: barError } = await db.from("bars").select("name, deleted_at").eq("id", barId).single();
        if (barError) throw barError;
        const { data: plan, error: planError } = await db.from("bar_plans").select("*").eq("bar_id", barId).maybeSingle();
        if (planError) throw planError;

        // STOP or RESUME with the location being deleted or restored
        //     never paid (no Stripe customer) -> nothing to do
        //     resume only once it's really back, so a deleted location can't start charging
        if (body.action === "stop" || body.action === "resume") {
            const subs = stripe.subscriptions as unknown as Subscriptions;
            const payer = plan?.stripe_customer_id as string | null;
            if (body.action === "stop") return json({ stopped: payer ? await stopPayments(subs, payer) : false });
            return json({ resumed: payer && !bar.deleted_at ? await resumePayments(subs, payer) : false });
        }
        if (bar.deleted_at && body.action === "checkout") return json({ error: "This location was deleted. Restore it first." }, 409);

        // FIND or make the Stripe customer
        let customer = plan?.stripe_customer_id as string | null;
        if (!customer) {
            // Two taps at once get the same customer back, not two (that's what the key does)
            const made = await stripe.customers.create({ email: who.user.email, name: bar?.name ?? undefined, metadata: { barId } },
                { idempotencyKey: "customer-" + barId + "-" + who.user.id });
            customer = made.id;
            const { error } = await db.from("bar_plans").upsert({ bar_id: barId, stripe_customer_id: customer, updated_at: new Date().toISOString() });
            if (error) throw error;
        }

        const billingPage = async () => {
            const portal = await stripe.billingPortal.sessions.create({ customer: customer!, return_url: WEB_ADDRESS + "pro-thanks.html?from=billing" });
            return json({ url: portal.url });
        };
        const paying = plan?.status === "active" || plan?.status === "past_due";
        if (body.action === "portal" || (body.action === "checkout" && paying)) return await billingPage();

        if (body.action !== "checkout") return json({ error: "Unknown action." }, 400);
        const price = priceFor(body.interval, { month: env("STRIPE_PRICE_MONTHLY"), year: env("STRIPE_PRICE_YEARLY") });
        if (!price) return json({ error: "Pick monthly or yearly." }, 400);
        const clear = await clearForCheckout(stripe.checkout.sessions as unknown as Checkouts, stripe.subscriptions as unknown as Subscriptions, customer);
        if (!clear) return await billingPage();
        const session = await stripe.checkout.sessions.create({
            mode: "subscription",
            customer,
            client_reference_id: barId,
            line_items: [{ price, quantity: 1 }],
            allow_promotion_codes: true,
            // Still on the free trial? Card now, first charge when the trial ends
            subscription_data: { metadata: { barId }, trial_end: trialEndForCheckout(plan?.status, plan?.trial_ends_at) ?? undefined },
            success_url: WEB_ADDRESS + "pro-thanks.html",
            cancel_url: WEB_ADDRESS + "pro-thanks.html?canceled=1"
        });
        return json({ url: session.url });
    } catch (e) {
        console.error(e);
        return json({ error: "Couldn't open checkout. Try again in a minute." }, 500);
    }
});
