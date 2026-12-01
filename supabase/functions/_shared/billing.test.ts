import { describe, expect, test } from "vitest";
import { planFromSubscription, priceFor, trialEndForCheckout } from "./billing";

const base = { id: "sub_1", cancel_at_period_end: false, items: { data: [{ current_period_end: 1767225600, price: { recurring: { interval: "year" } } }] } };

describe("Stripe subscription -> Agave plan", () => {
    test("paying is Pro, with its renewal date and yearly billing", () => {
        expect(planFromSubscription({ ...base, status: "active" })).toEqual({
            status: "active", period_end: "2026-01-01T00:00:00.000Z", billing_interval: "year", cancel_at_period_end: false, stripe_subscription_id: "sub_1"
        });
    });

    test("a card being retried stays Pro", () => {
        expect(planFromSubscription({ ...base, status: "past_due" })?.status).toBe("past_due");
    });

    test("cancelled, unpaid, expired and paused all go back to Free", () => {
        for (const status of ["canceled", "unpaid", "incomplete_expired", "paused"]) {
            expect(planFromSubscription({ ...base, status })?.status).toBe("canceled");
        }
    });

    test("not decided yet changes nothing", () => {
        expect(planFromSubscription({ ...base, status: "incomplete" })).toBeNull();
        expect(planFromSubscription({ ...base, status: "something new" })).toBeNull();
    });

    test("cancelling at the end of the period is remembered, and older Stripe periods still read", () => {
        const sub = { id: "sub_2", status: "active", cancel_at_period_end: true, current_period_end: 1767225600, items: { data: [{ price: { recurring: { interval: "month" } } }] } };
        const plan = planFromSubscription(sub)!;
        expect(plan.cancel_at_period_end).toBe(true);
        expect(plan.billing_interval).toBe("month");
        expect(plan.period_end).toBe("2026-01-01T00:00:00.000Z");
    });

    test("the right price for monthly or yearly, and nothing for anything else", () => {
        const prices = { month: "price_m", year: "price_y" };
        expect(priceFor("month", prices)).toBe("price_m");
        expect(priceFor("year", prices)).toBe("price_y");
        expect(priceFor("week", prices)).toBeNull();
        expect(priceFor("year", { month: "price_m", year: "" })).toBeNull();
    });

    test("signing up during our trial counts as Pro (card on file, charged when the trial ends)", () => {
        expect(planFromSubscription({ ...base, status: "trialing" })?.status).toBe("active");
    });

    test("checkout keeps the rest of the free trial, if there's enough of it left for Stripe", () => {
        const now = Date.parse("2026-12-01T00:00:00Z");
        expect(trialEndForCheckout("trialing", "2026-12-20T00:00:00Z", now)).toBe(Date.parse("2026-12-20T00:00:00Z") / 1000);
        expect(trialEndForCheckout("trialing", "2026-12-02T00:00:00Z", now)).toBeNull();     // under 2 days: charge now
        expect(trialEndForCheckout("canceled", "2026-12-20T00:00:00Z", now)).toBeNull();
        expect(trialEndForCheckout("trialing", null, now)).toBeNull();
    });
});
