// ===== one-plan.ts =====
// One location, one plan. Used by billing and stripe-webhook; kept apart from them so it can be
// tested without Stripe.
//
//     clearForCheckout(customers)   before opening checkout:
//         close any checkout page that's still open    -> an old tab can't be paid later as well
//         is there a plan going already?               -> TRUE means send them to the billing page
//     planNow(customers)            what Stripe says right now, whatever its messages say
//         Stripe's messages can arrive late, twice or out of order. So a message only means
//         "something changed": everything the customer has is looked up fresh.
//         IF any subscription is still going -> that one (an old one ending doesn't turn Pro off)
//         ELSE the newest one that's over    -> Free
//         nothing decided yet                -> null, leave the plan as it is
//
// A location normally has one Stripe customer. customers is a list in case it ever ended up with two.

import type { SubscriptionLike } from "./billing.ts";
import { live, type Subscriptions, unknownToStripe } from "./stop-billing.ts";

// The parts of Stripe's checkout pages we use
export interface Checkouts {
    list(params: { customer: string; status: "open"; limit: number }): Promise<{ data: { id: string }[] }>;
    expire(id: string): Promise<unknown>;
}

// Best first. Not listed = over, or a first payment that hasn't gone through.
const GOING = ["active", "trialing", "past_due"];
const UNDECIDED = "incomplete";

// -> TRUE if it's fine to open checkout, FALSE if there's a plan to look after instead
//     An "incomplete" one never started: its first payment failed, so trying again is fine
//     IF closing a page fails, it was probably just paid -> the error stops this checkout
export async function clearForCheckout(checkouts: Checkouts, subs: Subscriptions, customer: string): Promise<boolean> {
    const { data: open } = await checkouts.list({ customer, status: "open", limit: 100 });
    for (const page of open) await checkouts.expire(page.id);
    const plans = await live(subs, customer);
    return plans.every((s) => s.status === UNDECIDED);
}

export async function planNow(subs: Subscriptions, customers: (string | null | undefined)[]): Promise<SubscriptionLike | null> {
    let best: SubscriptionLike | null = null;
    for (const customer of new Set(customers)) {
        if (!customer) continue;
        for (const sub of await everything(subs, customer)) {
            if (sub.status !== UNDECIDED && (best === null || rank(sub) > rank(best))) best = sub;
        }
    }
    return best;
}

// Going beats over, paid beats a failing card, staying beats ending, then the newest
function rank(sub: SubscriptionLike): number {
    const going = GOING.includes(sub.status);
    const paid = going && sub.status !== "past_due";
    const staying = going && sub.cancel_at_period_end !== true;
    return (going ? 8e12 : 0) + (paid ? 4e12 : 0) + (staying ? 2e12 : 0) + (sub.created ?? 0);
}

async function everything(subs: Subscriptions, customer: string): Promise<SubscriptionLike[]> {
    try {
        return (await subs.list({ customer, status: "all", limit: 100 })).data;
    } catch (error) {
        if (unknownToStripe(error)) return [];
        throw error;
    }
}
