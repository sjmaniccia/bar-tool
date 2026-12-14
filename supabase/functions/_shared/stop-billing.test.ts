import { describe, expect, test } from "vitest";
import type { SubscriptionLike } from "./billing";
import { cancelLeftover, cancelPayments, resumePayments, stopPayments, type Subscriptions } from "./stop-billing";

// A pretend Stripe with one customer's subscriptions
class FakeStripe implements Subscriptions {
    calls: string[] = [];
    error: unknown = null;
    subs: SubscriptionLike[];
    constructor(...subs: SubscriptionLike[]) { this.subs = subs; }
    private find(id: string) { return this.subs.find((s) => s.id === id)!; }
    async list() { if (this.error) throw this.error; return { data: this.subs.map((s) => ({ ...s })) }; }
    async retrieve(id: string) { if (this.error) throw this.error; return { ...this.find(id) }; }
    async update(id: string, params: { cancel_at_period_end: boolean; metadata: Record<string, string> }) {
        this.calls.push("update " + id);
        const sub = this.find(id);
        sub.cancel_at_period_end = params.cancel_at_period_end;
        sub.metadata = { ...sub.metadata, ...params.metadata };
        return { ...sub };
    }
    async cancel(id: string) {
        this.calls.push("cancel " + id);
        this.find(id).status = "canceled";
        return { ...this.find(id) };
    }
}
const sub = (id: string, status: string, ending = false): SubscriptionLike => ({ id, status, cancel_at_period_end: ending, metadata: { barId: "b1" } });

describe("deleting a location stops its payments", () => {
    test("delete, then restore: it ends at the period's end, then it's back on", async () => {
        for (const status of ["active", "trialing"]) {
            const stripe = new FakeStripe(sub("s", status));
            expect(await stopPayments(stripe, "c")).toBe(true);
            expect(stripe.subs[0]).toMatchObject({ status, cancel_at_period_end: true });
            expect(await resumePayments(stripe, "c")).toBe(true);
            expect(stripe.subs[0]).toMatchObject({ status, cancel_at_period_end: false, metadata: { barId: "b1" } });
        }
    });

    test("they'd already cancelled: restoring doesn't start charging them again", async () => {
        const stripe = new FakeStripe(sub("s", "active", true));
        await stopPayments(stripe, "c");
        expect(await resumePayments(stripe, "c")).toBe(false);
        expect(stripe.calls).toEqual([]);
        expect(stripe.subs[0].cancel_at_period_end).toBe(true);
    });

    test("a failing payment is cancelled now, so the card isn't tried again", async () => {
        for (const status of ["past_due", "unpaid", "incomplete", "paused"]) {
            const stripe = new FakeStripe(sub("s", status, true));
            await stopPayments(stripe, "c");
            expect(stripe.calls).toEqual(["cancel s"]);
            expect(await resumePayments(stripe, "c")).toBe(false);
        }
    });

    test("paid twice by accident: both stop; a second delete changes nothing more", async () => {
        const stripe = new FakeStripe(sub("s1", "active"), sub("old", "canceled"), sub("s2", "active"));
        await stopPayments(stripe, "c");
        await stopPayments(stripe, "c");
        expect(stripe.calls).toEqual(["update s1", "update s2"]);
    });

    test("nothing to stop, or a customer Stripe doesn't know, is fine; Stripe being down isn't", async () => {
        expect(await stopPayments(new FakeStripe(sub("s", "canceled")), "c")).toBe(false);
        const stripe = new FakeStripe();
        stripe.error = { code: "resource_missing" };
        expect(await stopPayments(stripe, "c")).toBe(false);
        stripe.error = new Error("no connection");
        await expect(stopPayments(stripe, "c")).rejects.toThrow("no connection");
        await expect(cancelPayments(stripe, "c")).rejects.toThrow("no connection");
    });

    test("deleting the account cancels everything now, even what was already ending", async () => {
        const stripe = new FakeStripe(sub("s1", "active"), sub("s2", "active", true), sub("s3", "past_due"));
        await cancelPayments(stripe, "c");
        expect(stripe.subs.map((s) => s.status)).toEqual(["canceled", "canceled", "canceled"]);
    });

    test("the backup: a live plan for a location that's gone is cancelled, one already ending is left", async () => {
        const stripe = new FakeStripe(sub("live", "active"), sub("ending", "active", true), sub("failing", "past_due", true), sub("over", "canceled"));
        for (const s of ["live", "ending", "failing", "over"]) await cancelLeftover(stripe, s);
        expect(stripe.calls).toEqual(["cancel live", "cancel failing"]);
        stripe.error = { code: "resource_missing" };
        expect(await cancelLeftover(stripe, "live")).toBeNull();
    });
});
