// ===== toast-refunds.ts =====
// Which nights had a refund AFTER they were brought in? Toast keeps a refund on the original
// order, and that order counts on the night it was sold, so a night that's already in Agave
// can change days later.
//
//     FOR each day being checked: ask Toast for the payments refunded that day (only their ids)
//     FOR each payment: look up its order's id
//     FOR each order: look up the night it was sold
//     -> the nights, each with the time of its latest refund
//
// The app then asks for those nights' sales again (action "sync"), so the math stays in
// toast-orders.ts. `get` does the asking, so the app's tests can check this with no network.

import { businessDay, toastDate, type ToastOrder } from "./toast-orders.ts";

export const MAX_REFUND_DAYS = 7;       // days checked per request; the app asks again for more
const AT_ONCE = 5;                      // Toast allows 20 requests a second

export interface RefundedNight {
    night: string;              // "2026-11-20"
    refundedAt: string | null;  // the latest refund, or null IF Toast didn't say
}

// Asks Toast for one address -> its answer, or null IF Toast doesn't have it
export type ToastGet = (path: string) => Promise<unknown>;

interface RefundedPayment {
    orderGuid?: string;
    refund?: { refundDate?: string } | null;
}

// "2026-11-21T19:00:00.000+0000" -> a time every phone can read, or null
function readTime(text: string | undefined): string | null {
    const time = Date.parse(text ?? "");
    return Number.isNaN(time) ? null : new Date(time).toISOString();
}

// Run a question for each one, a few at a time, answers in the same order
async function askEach<T, A>(list: T[], ask: (one: T) => Promise<A>): Promise<A[]> {
    const answers: A[] = [];
    for (let i = 0; i < list.length; i += AT_ONCE) {
        answers.push(...await Promise.all(list.slice(i, i + AT_ONCE).map(ask)));
    }
    return answers;
}

export async function refundedNights(days: string[], get: ToastGet): Promise<RefundedNight[]> {
    const lists = await askEach(days, (day) => get("/orders/v2/payments?refundBusinessDate=" + toastDate(day)));
    const ids = [...new Set(lists.flatMap((list) => (list ?? []) as string[]))];
    const payments = await askEach(ids, (id) => get("/orders/v2/payments/" + encodeURIComponent(id))) as (RefundedPayment | null)[];

    // One order can have several refunded payments (a split check): keep the latest time,
    // and null IF any of them has no time, so the night is always looked at again
    const orders = new Map<string, string | null>();
    for (const payment of payments) {
        if (!payment?.orderGuid) continue;
        const time = readTime(payment.refund?.refundDate);
        orders.set(payment.orderGuid, orders.has(payment.orderGuid) ? later(orders.get(payment.orderGuid)!, time) : time);
    }

    const found = await askEach([...orders.keys()], (id) => get("/orders/v2/orders/" + encodeURIComponent(id))) as (ToastOrder | null)[];
    const nights = new Map<string, string | null>();
    [...orders.values()].forEach((time, i) => {
        const date = found[i]?.businessDate;
        if (!date) return;
        const night = businessDay(date);
        nights.set(night, nights.has(night) ? later(nights.get(night)!, time) : time);
    });
    return [...nights].map(([night, refundedAt]) => ({ night, refundedAt })).sort((a, b) => a.night.localeCompare(b.night));
}

function later(a: string | null, b: string | null): string | null {
    if (a === null || b === null) return null;
    return a > b ? a : b;
}
