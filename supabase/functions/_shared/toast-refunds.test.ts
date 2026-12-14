// ===== toast-refunds.test.ts =====
// Finding the nights that had a refund, against a stand-in Toast.

import { expect, test } from "vitest";
import { refundedNights } from "./toast-refunds.ts";

// answers: address -> what Toast says (missing = it doesn't have it)
function toast(answers: Record<string, unknown>) {
    const asked: string[] = [];
    let now = 0, most = 0;
    return {
        asked, most: () => most,
        get: async (path: string) => {
            asked.push(path);
            most = Math.max(most, ++now);
            await new Promise((done) => setTimeout(done, 0));
            now--;
            return answers[path.replace("/orders/v2", "")] ?? null;
        }
    };
}

test("a payment refunded on the 21st leads back to the night it was sold", async () => {
    const t = toast({
        "/payments?refundBusinessDate=20261121": ["p1", "p2"],
        "/payments?refundBusinessDate=20261122": ["p3", "p1"],
        "/payments/p1": { orderGuid: "o1", refund: { refundDate: "2026-11-21T19:00:00.000+0000" } },
        "/payments/p2": { orderGuid: "o1", refund: { refundDate: "2026-11-21T20:30:00.000+0000" } },      // the other half of a split check
        "/payments/p3": { orderGuid: "o2", refund: { refundDate: "2026-11-22T12:00:00.000-0500" } },
        "/orders/o1": { guid: "o1", businessDate: 20261120 },
        "/orders/o2": { guid: "o2", businessDate: 20261103 }
    });
    expect(await refundedNights(["2026-11-21", "2026-11-22"], t.get)).toEqual([
        { night: "2026-11-03", refundedAt: "2026-11-22T17:00:00.000Z" },
        { night: "2026-11-20", refundedAt: "2026-11-21T20:30:00.000Z" }
    ]);
    expect(t.asked.length).toBe(2 + 3 + 2);         // nothing asked twice
});

test("two orders on one night: the latest time, and none IF one of them has none", async () => {
    const answers: Record<string, unknown> = {
        "/payments?refundBusinessDate=20261121": ["p1", "p2"],
        "/payments/p1": { orderGuid: "o1", refund: { refundDate: "2026-11-21T22:00:00.000+0000" } },
        "/payments/p2": { orderGuid: "o2", refund: { refundDate: "2026-11-21T19:00:00.000+0000" } },
        "/orders/o1": { businessDate: 20261120 }, "/orders/o2": { businessDate: 20261120 }
    };
    expect(await refundedNights(["2026-11-21"], toast(answers).get)).toEqual([{ night: "2026-11-20", refundedAt: "2026-11-21T22:00:00.000Z" }]);
    answers["/payments/p2"] = { orderGuid: "o2" };
    expect(await refundedNights(["2026-11-21"], toast(answers).get)).toEqual([{ night: "2026-11-20", refundedAt: null }]);
});

test("no refunds, or ones Toast no longer has: nothing to do", async () => {
    expect(await refundedNights(["2026-11-21"], toast({ "/payments?refundBusinessDate=20261121": [] }).get)).toEqual([]);
    expect(await refundedNights(["2026-11-21"], toast({ "/payments?refundBusinessDate=20261121": ["gone", "p1"], "/payments/p1": { orderGuid: "gone" } }).get)).toEqual([]);
});

test("a busy week asks a few at a time, and a failure isn't mistaken for no refunds", async () => {
    const ids = Array.from({ length: 40 }, (_, i) => "p" + i);
    const answers: Record<string, unknown> = { "/payments?refundBusinessDate=20261121": ids };
    for (const id of ids) {
        answers["/payments/" + id] = { orderGuid: "o-" + id };
        answers["/orders/o-" + id] = { businessDate: 20261120 };
    }
    const t = toast(answers);
    expect(await refundedNights(["2026-11-21"], t.get)).toEqual([{ night: "2026-11-20", refundedAt: null }]);
    expect(t.most()).toBe(5);
    await expect(refundedNights(["2026-11-21"], async () => { throw new Error("403"); })).rejects.toThrow("403");
});
