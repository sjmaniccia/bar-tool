import { describe, expect, test } from "vitest";
import { planFromSubscription, type SubscriptionLike } from "./billing";
import { type Checkouts, clearForCheckout, planNow } from "./one-plan";
import type { Subscriptions } from "./stop-billing";

const sub = (id: string, status: string, created: number, ending = false): SubscriptionLike => ({ id, status, created, cancel_at_period_end: ending });

// A pretend Stripe: each customer's subscriptions. Only looking things up is allowed.
function stripe(customers: Record<string, SubscriptionLike[]>): Subscriptions {
    const no = () => { throw new Error("shouldn't change anything"); };
    return {
        list: async ({ customer }) => {
            if (!customers[customer]) throw { code: "resource_missing" };
            return { data: customers[customer] };
        },
        retrieve: no, update: no, cancel: no
    };
}
function pages(...ids: string[]): Checkouts & { open: string[] } {
    const open = [...ids];
    return { open, list: async () => ({ data: open.map((id) => ({ id })) }), expire: async (id) => { open.splice(open.indexOf(id), 1); } };
}
const status = async (...subs: SubscriptionLike[]) => {
    const now = await planNow(stripe({ c: subs }), ["c"]);
    return now ? planFromSubscription(now)?.status ?? null : null;
};

describe("the plan is what Stripe says now, not what a message says", () => {
    test("a late \"active\" message after a cancel: it's looked up, and it's Free", async () => {
        expect(await status(sub("s", "canceled", 1))).toBe("canceled");
    });

    test("an old plan ending doesn't turn off the one they're paying for", async () => {
        expect((await planNow(stripe({ c: [sub("old", "canceled", 1), sub("new", "active", 2)] }), ["c"]))?.id).toBe("new");
        expect((await planNow(stripe({ c: [sub("new", "canceled", 2), sub("old", "active", 1)] }), ["c"]))?.id).toBe("old");
        expect(await status(sub("a", "active", 1), sub("b", "past_due", 2))).toBe("active");
        expect(await status(sub("a", "past_due", 1), sub("b", "unpaid", 2))).toBe("past_due");
    });

    test("two going: the one that's staying is the one to show", async () => {
        expect((await planNow(stripe({ c: [sub("ending", "active", 2, true), sub("staying", "active", 1)] }), ["c"]))?.id).toBe("staying");
    });

    test("nothing decided, or nothing there, changes nothing", async () => {
        expect(await status(sub("s", "incomplete", 1))).toBeNull();
        expect(await status()).toBeNull();
        expect(await planNow(stripe({}), ["gone", null, undefined])).toBeNull();
    });

    test("two customers for one location: both are looked at", async () => {
        expect((await planNow(stripe({ a: [sub("x", "canceled", 5)], b: [sub("y", "active", 1)] }), ["a", "b"]))?.id).toBe("y");
    });

    test("Stripe being down is an error (so Stripe sends the message again), not \"Free\"", async () => {
        const down = { ...stripe({}), list: async () => { throw new Error("no connection"); } };
        await expect(planNow(down, ["c"])).rejects.toThrow("no connection");
    });
});

describe("nobody pays twice", () => {
    test("already paying, even before our own note says so: no second checkout", async () => {
        for (const s of ["active", "trialing", "past_due", "unpaid", "paused"]) {
            expect(await clearForCheckout(pages(), stripe({ c: [sub("s", s, 1)] }), "c")).toBe(false);
        }
    });

    test("new, cancelled, or a first payment that failed: go ahead", async () => {
        expect(await clearForCheckout(pages(), stripe({ c: [] }), "c")).toBe(true);
        expect(await clearForCheckout(pages(), stripe({ c: [sub("a", "canceled", 1), sub("b", "incomplete", 2), sub("c", "incomplete_expired", 3)] }), "c")).toBe(true);
    });

    test("checkout pages left open in another tab are closed first", async () => {
        const open = pages("p1", "p2");
        expect(await clearForCheckout(open, stripe({ c: [] }), "c")).toBe(true);
        expect(open.open).toEqual([]);
    });

    test("a page that can't be closed was probably just paid: stop", async () => {
        const stuck = { ...pages("p1"), expire: async () => { throw new Error("already complete"); } };
        await expect(clearForCheckout(stuck, stripe({ c: [] }), "c")).rejects.toThrow();
    });
});
