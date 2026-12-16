// ===== billing.ts =====
// What the two Stripe functions (billing, stripe-webhook) share. Kept apart from them so it can
// be tested without Stripe.
//
//     planFromSubscription(sub)   a Stripe subscription -> the row we keep in bar_plans
//         active                -> active      (Pro)
//         past_due              -> past_due    (still Pro while Stripe retries the card)
//         canceled, unpaid,
//         incomplete_expired,
//         paused                -> canceled    (Free; nothing is deleted)
//         incomplete            -> null        (not decided yet: leave the plan as it is)
//     priceFor(interval)          which Stripe price to charge: monthly or yearly

export type PlanStatus = "trialing" | "active" | "past_due" | "canceled";

export interface PlanUpdate {
    status: PlanStatus;
    period_end: string | null;
    billing_interval: "month" | "year" | null;
    cancel_at_period_end: boolean;
    stripe_subscription_id: string;
}

// The parts of a Stripe subscription we read (Stripe moved the period end onto the item in 2025)
export interface SubscriptionLike {
    id: string;
    status: string;
    created?: number;           // seconds
    cancel_at_period_end?: boolean;
    current_period_end?: number | null;
    metadata?: Record<string, string>;
    items?: { data?: { current_period_end?: number | null; price?: { recurring?: { interval?: string } | null } }[] };
}

export function planFromSubscription(sub: SubscriptionLike): PlanUpdate | null {
    const map: Record<string, PlanStatus | null> = {
        active: "active",
        past_due: "past_due",
        canceled: "canceled",
        unpaid: "canceled",
        incomplete_expired: "canceled",
        paused: "canceled",
        incomplete: null,
        trialing: "active"
    };
    const status = map[sub.status];
    if (!status) return null;
    const item = sub.items?.data?.[0];
    const end = sub.current_period_end ?? item?.current_period_end ?? null;
    const interval = item?.price?.recurring?.interval;
    return {
        status,
        period_end: end ? new Date(end * 1000).toISOString() : null,
        billing_interval: interval === "year" ? "year" : interval === "month" ? "month" : null,
        cancel_at_period_end: sub.cancel_at_period_end === true,
        stripe_subscription_id: sub.id
    };
}

export function priceFor(interval: unknown, prices: { month: string; year: string }): string | null {
    if (interval === "year") return prices.year || null;
    if (interval === "month") return prices.month || null;
    return null;
}

// Signing up during the free trial: Stripe waits until the trial ends to charge.
//     Stripe needs the date at least 2 days ahead; closer than that, charging now is fine.
export function trialEndForCheckout(status: string | null | undefined, trialEndsAt: string | null | undefined, now = Date.now()): number | null {
    if (status !== "trialing" || !trialEndsAt) return null;
    const end = Date.parse(trialEndsAt);
    if (!Number.isFinite(end) || end - now < 2 * 86400000 + 3600000) return null;
    return Math.floor(end / 1000);
}
