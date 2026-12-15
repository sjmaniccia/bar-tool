// ===== square-orders.test.ts =====
// Checks that Square orders become the right sales per day.

import { describe, expect, test } from "vitest";
import { itemName, localDay, salesByDay, type SquareOrder } from "./square-orders";

const NEW_YORK = -300;   // UTC-5

describe("square orders", () => {
    test("item names drop Square's default variation", () => {
        expect(itemName({ name: "Daiquiri", variation_name: "Regular" })).toBe("Daiquiri");
        expect(itemName({ name: "Lager", variation_name: "Pint" })).toBe("Lager (Pint)");
        expect(itemName({ item_type: "CUSTOM_AMOUNT" })).toBe("Custom amount");
    });

    test("a 11:30 pm order counts on that night, not the next day", () => {
        // 11:30 pm Nov 20 in New York = 04:30 Nov 21 in UTC
        expect(localDay("2026-11-21T04:30:00Z", NEW_YORK)).toBe("2026-11-20");
    });

    test("orders add up per day and item, before tax, after discounts", () => {
        const orders: SquareOrder[] = [
            {
                state: "COMPLETED", closed_at: "2026-11-20T23:00:00Z",
                line_items: [
                    { name: "Daiquiri", variation_name: "Regular", quantity: "2", gross_sales_money: { amount: 2200 } },
                    { name: "Lager", variation_name: "Pint", quantity: "1", gross_sales_money: { amount: 600 }, total_discount_money: { amount: 100 } }
                ]
            },
            {
                state: "COMPLETED", closed_at: "2026-11-21T03:00:00Z",   // 10 pm Nov 20 local
                line_items: [{ name: "Daiquiri", quantity: "1", gross_sales_money: { amount: 1100 } }]
            },
            { state: "OPEN", closed_at: "2026-11-21T03:30:00Z", line_items: [{ name: "Daiquiri", quantity: "9" }] },
            {
                state: "COMPLETED", closed_at: "2026-11-21T20:00:00Z",
                line_items: [{ name: "Daiquiri", quantity: "1", gross_sales_money: { amount: 1100 } }]
            }
        ];
        const days = salesByDay(orders, NEW_YORK);
        expect(days.map((d) => d.date)).toEqual(["2026-11-20", "2026-11-21"]);
        expect(days[0].orders).toBe(2);
        expect(days[0].rows).toEqual([
            { itemName: "Daiquiri", quantity: 3, revenue: 33 },
            { itemName: "Lager (Pint)", quantity: 1, revenue: 5 }
        ]);
        expect(days[1].rows).toEqual([{ itemName: "Daiquiri", quantity: 1, revenue: 11 }]);
    });

    describe("refunds", () => {
        const sale: SquareOrder = { state: "COMPLETED", closed_at: "2026-11-20T23:00:00Z", line_items: [{ name: "Daiquiri", quantity: "2", gross_sales_money: { amount: 2400 } }] };
        const back = (closed_at: string, more: Partial<SquareOrder> = {}): SquareOrder => ({
            state: "COMPLETED", closed_at, refunds: [{ status: "COMPLETED" }],
            returns: [{ return_line_items: [{ name: "Daiquiri", variation_name: "Regular", item_type: "ITEM", gross_return_money: { amount: 1200 }, total_discount_money: { amount: 200 } }] }], ...more
        });

        test("the money is noted, the drink still counts as sold, and it isn't another order", () => {
            expect(salesByDay([sale, back("2026-11-21T01:00:00Z")], NEW_YORK)).toEqual([
                { date: "2026-11-20", orders: 1, rows: [{ itemName: "Daiquiri", quantity: 2, revenue: 24, refunded: 10 }] }
            ]);
        });

        test("one given on a later day counts on that day", () => {
            const days = salesByDay([sale, back("2026-11-23T20:00:00Z")], NEW_YORK);
            expect(days[0].rows).toEqual([{ itemName: "Daiquiri", quantity: 2, revenue: 24 }]);
            expect(days[1]).toEqual({ date: "2026-11-23", orders: 0, rows: [{ itemName: "Daiquiri", quantity: 0, revenue: 0, refunded: 10 }] });
        });

        test("a swap: the new drink is sold, the old one is refunded", () => {
            const swap = back("2026-11-21T01:00:00Z", { line_items: [{ name: "Lager", quantity: "1", gross_sales_money: { amount: 600 } }] });
            expect(salesByDay([swap], NEW_YORK)[0]).toEqual({
                date: "2026-11-20", orders: 1,
                rows: [{ itemName: "Lager", quantity: 1, revenue: 6 }, { itemName: "Daiquiri", quantity: 0, revenue: 0, refunded: 10 }]
            });
        });

        test("just an amount, with no item, gets its own row", () => {
            const amount = back("2026-11-21T01:00:00Z", { returns: [{ return_line_items: [{ item_type: "CUSTOM_AMOUNT", gross_return_money: { amount: 500 }, total_discount_money: { amount: 0 } }] }] });
            expect(salesByDay([amount], NEW_YORK)[0].rows).toEqual([{ itemName: "Refund (no item)", quantity: 0, revenue: 0, refunded: 5 }]);
        });

        test("one that was turned down changes nothing", () => {
            expect(salesByDay([sale, back("2026-11-21T01:00:00Z", { refunds: [{ status: "FAILED" }] })], NEW_YORK)[0].rows).toEqual([{ itemName: "Daiquiri", quantity: 2, revenue: 24 }]);
        });
    });

    test("add-ons come in with their drink: each modifier's quantity is for one drink", () => {
        const order: SquareOrder = {
            state: "COMPLETED", closed_at: "2026-11-20T23:00:00Z",
            line_items: [
                { name: "Margarita", quantity: "2", gross_sales_money: { amount: 3000 }, modifiers: [{ name: "Double", quantity: "1" }, { name: "Tajin rim" }] },
                { name: "Margarita", quantity: "1", gross_sales_money: { amount: 1500 }, modifiers: [{ name: "Double", quantity: "2" }] }
            ]
        };
        expect(salesByDay([order], NEW_YORK)[0].rows).toEqual([{ itemName: "Margarita", quantity: 3, revenue: 45, addOns: { Double: 4, "Tajin rim": 2 } }]);
    });
});
