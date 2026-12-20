// ===== stop-billing.ts =====
// Nobody pays for a location that's gone. Used by billing, place-deleted, delete-account and
// stripe-webhook; kept apart from them so it can be tested without Stripe.
//
//     stopPayments(customer)    a location was deleted, and can be restored for 30 days:
//         paid up, or on the trial   -> ends when the time they've paid for runs out, with a note
//                                       that the delete did it, so restoring can undo it
//         a payment is failing       -> cancel now (Stripe could keep trying the card)
//         they'd already cancelled   -> leave it, and no note: restoring mustn't undo THEIR choice
//     resumePayments(customer)  it was restored: undo only what the delete did, if there's time left
//     cancelPayments(customer)  it's gone for good (the account was deleted): cancel now
//     cancelLeftover(id)        Stripe told us about a location that's gone: cancel if it would still charge
//
// Each location has its own Stripe customer, so "everything this customer has" is one location's
// plan, even if they somehow paid twice. All of these are safe to run again.

import type { SubscriptionLike } from "./billing.ts";

// The parts of Stripe's subscriptions we use
export interface Subscriptions {
    list(params: { customer: string; status: "all"; limit: number }): Promise<{ data: SubscriptionLike[] }>;
    retrieve(id: string): Promise<SubscriptionLike>;
    update(id: string, params: { cancel_at_period_end: boolean; metadata: Record<string, string> }): Promise<SubscriptionLike>;
    cancel(id: string): Promise<SubscriptionLike>;
}

const NOTE = "stoppedByDelete";
const OVER = ["canceled", "incomplete_expired"];
const PAID_UP = ["active", "trialing"];

// Stripe doesn't know this customer or subscription (made in test mode, say): nothing there to charge
export function unknownToStripe(error: unknown): boolean {
    return (error as { code?: string } | null)?.code === "resource_missing";
}

// Every subscription that isn't over yet
export async function live(subs: Subscriptions, customer: string): Promise<SubscriptionLike[]> {
    try {
        const { data } = await subs.list({ customer, status: "all", limit: 100 });
        return data.filter((s) => !OVER.includes(s.status));
    } catch (error) {
        if (unknownToStripe(error)) return [];
        throw error;
    }
}

// -> true if there was a plan to stop
export async function stopPayments(subs: Subscriptions, customer: string): Promise<boolean> {
    const plans = await live(subs, customer);
    for (const sub of plans) {
        if (!PAID_UP.includes(sub.status)) await subs.cancel(sub.id);
        else if (!sub.cancel_at_period_end) await subs.update(sub.id, { cancel_at_period_end: true, metadata: { [NOTE]: "yes" } });
    }
    return plans.length > 0;
}

// -> true if a plan is back on
export async function resumePayments(subs: Subscriptions, customer: string): Promise<boolean> {
    let resumed = false;
    for (const sub of await live(subs, customer)) {
        if (!PAID_UP.includes(sub.status) || !sub.cancel_at_period_end || sub.metadata?.[NOTE] !== "yes") continue;
        await subs.update(sub.id, { cancel_at_period_end: false, metadata: { [NOTE]: "" } });
        resumed = true;
    }
    return resumed;
}

export async function cancelPayments(subs: Subscriptions, customer: string): Promise<void> {
    for (const sub of await live(subs, customer)) await subs.cancel(sub.id);
}

// Looks it up fresh, because Stripe's messages can arrive late or out of order
//     -> the subscription as it is now, or null if Stripe doesn't have it
export async function cancelLeftover(subs: Subscriptions, id: string): Promise<SubscriptionLike | null> {
    let sub: SubscriptionLike;
    try {
        sub = await subs.retrieve(id);
    } catch (error) {
        if (unknownToStripe(error)) return null;
        throw error;
    }
    if (OVER.includes(sub.status)) return sub;
    if (PAID_UP.includes(sub.status) && sub.cancel_at_period_end) return sub;     // already ending
    return await subs.cancel(id);
}
