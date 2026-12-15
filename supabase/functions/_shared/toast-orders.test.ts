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

    describe("refunds", () => {
        // Two $12 daiquiris and a $6 lager, $3 tax, paid in full
        const rows = (check: Partial<NonNullable<ToastOrder["checks"]>[number]>) => salesByDay([{ businessDate: 20261120, checks: [{
            amount: 30, taxAmount: 3, payments: [{ amount: 33 }],
            selections: [{ displayName: "Daiquiri", quantity: 2, price: 24 }, { displayName: "Lager", quantity: 1, price: 6 }], ...check
        }] }])[0].rows;
        const SOLD = [{ itemName: "Daiquiri", quantity: 2, revenue: 24 }, { itemName: "Lager", quantity: 1, revenue: 6 }];

        test("one item: the money is noted before tax, once, and the drinks still count as sold", () => {
            expect(rows({
                payments: [{ amount: 33, refund: { refundAmount: 13.2 } }],
                selections: [{ displayName: "Daiquiri", quantity: 2, price: 24, refundDetails: { refundAmount: 12, taxRefundAmount: 1.2 } }, { displayName: "Lager", quantity: 1, price: 6 }]
            })).toEqual([{ ...SOLD[0], refunded: 12 }, SOLD[1]]);
        });

        test("just an amount, with no item, gets its own row, before tax", () => {
            expect(rows({ payments: [{ amount: 33, refund: { refundAmount: 11 } }] })).toEqual([...SOLD, { itemName: "Refund (no item)", quantity: 0, revenue: 0, refunded: 10 }]);
        });

        test("an item voided and its money returned isn't taken off twice", () => {
            expect(rows({
                amount: 24, taxAmount: 2.4,
                payments: [{ amount: 33, refund: { refundAmount: 6.6 } }],
                selections: [{ displayName: "Daiquiri", quantity: 2, price: 24 }, { displayName: "Lager", quantity: 1, price: 6, voided: true }]
            })).toEqual([SOLD[0]]);
        });

        test("a service charge given back isn't a drink refund", () => {
            expect(rows({
                amount: 35, taxAmount: 3,
                payments: [{ amount: 38, refund: { refundAmount: 5 } }], appliedServiceCharges: [{ refundDetails: { refundAmount: 5 } }]
            })).toEqual(SOLD);
        });

        test("a card that was declined, then paid another way", () => {
            expect(rows({ payments: [{ amount: 33, paymentStatus: "DENIED" }, { amount: 33 }] })).toEqual(SOLD);
        });

        test("an add-on refunded by itself comes off its drink", () => {
            expect(rows({
                payments: [{ amount: 33, refund: { refundAmount: 2.2 } }],
                selections: [{ displayName: "Daiquiri", quantity: 2, price: 24, modifiers: [{ displayName: "Float", refundDetails: { refundAmount: 2, taxRefundAmount: 0.2 } }] }, { displayName: "Lager", quantity: 1, price: 6 }]
            })[0]).toEqual({ ...SOLD[0], refunded: 2, addOns: { Float: 2 } });
        });

        test("null refund fields are fine", () => {
            expect(rows({ payments: [{ amount: 33, refund: null }], selections: [{ displayName: "Daiquiri", quantity: 2, price: 24, refundDetails: null }] })).toEqual([SOLD[0]]);
        });
    });

    describe("add-ons", () => {
        const day = (selections: ToastOrder["checks"]) => salesByDay([{ guid: "a", businessDate: 20261120, checks: selections }])[0].rows;

        test("come in with their drink, by name, and add no money", () => {
            expect(day([{ selections: [
                { displayName: "Margarita", quantity: 2, price: 30, modifiers: [{ displayName: "Double", quantity: 2, price: 6 }, { displayName: "Rocks", quantity: 2, price: 0 }] },
                { displayName: "Margarita", quantity: 1, price: 12, modifiers: [{ displayName: "Double", quantity: 1, price: 3 }] },
                { displayName: "Lager", quantity: 1, price: 6 }
            ] }])).toEqual([
                { itemName: "Margarita", quantity: 3, revenue: 42, addOns: { Double: 3, Rocks: 2 } },
                { itemName: "Lager", quantity: 1, revenue: 6 }
            ]);
        });

        test("voided ones don't count, and ones inside an add-on do", () => {
            expect(day([{ selections: [
                { displayName: "Old Fashioned", quantity: 1, price: 16, modifiers: [
                    { displayName: "Double", quantity: 1, voided: true },
                    { displayName: "Upgrade", quantity: 1, modifiers: [{ displayName: "Blanton's", quantity: 1 }] }
                ] }
            ] }])[0].addOns).toEqual({ Upgrade: 1, "Blanton's": 1 });
        });
    });
});
