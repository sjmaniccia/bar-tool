// ===== toast-orders.test.ts =====
// Checks that Toast orders become the right sales per day.

import { describe, expect, test } from "vitest";
import { businessDay, isGuid, salesByDay, toastDate, toastHost, type ToastOrder } from "./toast-orders";

describe("toast orders", () => {
    test("Toast's business dates become plain days and back", () => {
        expect(businessDay(20261120)).toBe("2026-11-20");
        expect(toastDate("2026-11-20")).toBe("20261120");
    });

    test("items add up per business day: after discounts, before tax, nothing voided", () => {
        const orders: ToastOrder[] = [
            {
                guid: "o1", businessDate: 20261120,
                checks: [{
                    selections: [
                        { displayName: "Daiquiri", quantity: 2, price: 22 },
                        { displayName: "Lager", quantity: 1, price: 5 },          // $6, $1 off
                        { displayName: "Daiquiri", quantity: 1, price: 11, voided: true }
                    ]
                }]
            },
            {
                // 1am sale: Toast already puts it on the night before
                guid: "o2", businessDate: 20261120,
                checks: [
                    { selections: [{ displayName: "Daiquiri", quantity: 1, price: 11 }] },
                    { voided: true, selections: [{ displayName: "Daiquiri", quantity: 5, price: 55 }] }
                ]
            },
            { guid: "o3", businessDate: 20261120, voided: true, checks: [{ selections: [{ displayName: "Daiquiri", quantity: 9, price: 99 }] }] },
            {
                guid: "o4", businessDate: 20261121,
                checks: [{
                    selections: [
                        { displayName: "Daiquiri", quantity: 1, price: 11 },
                        { displayName: "Gift card", quantity: 1, price: 50, selectionType: "TOAST_CARD_SELL" }
                    ]
                }]
            },
            // the same order twice (paging): counted once
            { guid: "o4", businessDate: 20261121, checks: [{ selections: [{ displayName: "Daiquiri", quantity: 1, price: 11 }] }] }
        ];
        expect(salesByDay(orders)).toEqual([
            {
                date: "2026-11-20", orders: 2,
                rows: [{ itemName: "Daiquiri", quantity: 3, revenue: 33 }, { itemName: "Lager", quantity: 1, revenue: 5 }]
            },
            { date: "2026-11-21", orders: 1, rows: [{ itemName: "Daiquiri", quantity: 1, revenue: 11 }] }
        ]);
    });

    test("money is rounded to cents", () => {
        const days = salesByDay([{ businessDate: 20261120, checks: [{ selections: [
            { displayName: "Shot", quantity: 1, price: 0.1 }, { displayName: "Shot", quantity: 1, price: 0.2 }
        ] }] }]);
        expect(days[0].rows[0].revenue).toBe(0.3);
    });

    test("only Toast's own servers are accepted", () => {
        expect(toastHost("")).toBe("https://ws-api.toasttab.com");
        expect(toastHost("https://ws-api.toasttab.com/")).toBe("https://ws-api.toasttab.com");
        expect(toastHost("ws-sandbox-api.eng.toasttab.com")).toBe("https://ws-sandbox-api.eng.toasttab.com");
        expect(toastHost("https://toasttab.com.evil.example")).toBeNull();
        expect(toastHost("http://ws-api.toasttab.com")).toBeNull();
        expect(toastHost("https://eviltoasttab.com")).toBeNull();
    });

    test("location IDs", () => {
        expect(isGuid("a1b2c3d4-e5f6-4a1b-8c2d-123456789abc")).toBe(true);
        expect(isGuid("not-a-guid")).toBe(false);
    });
});
