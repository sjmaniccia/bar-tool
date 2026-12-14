// ===== invoicePrices.test.ts =====
// Which prices approving an invoice may change: newer ones, never free cases or old paperwork.
// The sample bar pays $210 for a case of rum, from an approved invoice dated Nov 10.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { addPrice, currentPrice } from "./prices";
import { recordPrice } from "./library";
import { priceChanges } from "./alerts";
import { summarize } from "./costing";
import { approveInvoice, linePrice, newPrices } from "./purchasing";
import { createProductFromLine, type ScannedLine } from "./invoiceScan";
import { dayOf, findById } from "./utils";

const RUM = "pu-rum-case";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-20T12:00:00"));
    Object.assign(db, sampleData());
});
afterEach(() => {
    vi.useRealTimers();
});

// An invoice waiting for approval, with one line per [price, quantity]
function invoice(id: string, invoiceDate: string, lines: [number, number?][], unit = RUM): string {
    db.invoices.push({ id, vendorId: "v-sg", orderId: null, number: "", invoiceDate, status: "reconciled", note: "" });
    lines.forEach(([unitPrice, quantity = 1], i) => db.invoiceLines.push({ id: id + "-" + i, invoiceId: id, purchaseUnitId: unit, quantity, unitPrice }));
    return id;
}
const status = (id: string) => linePrice(findById(db.invoiceLines, id + "-0")!);

describe("free cases and credits", () => {
    test("a free case leaves the price alone", () => {
        invoice("free", "2026-11-18", [[0]]);
        expect(status("free")).toBe("free");
        expect(approveInvoice("free")).toBe(0);
        expect(currentPrice(RUM)).toBe(210);
    });

    test("a paid case and a free one on the same invoice record the paid price", () => {
        invoice("deal", "2026-11-18", [[220], [0]]);
        expect(approveInvoice("deal")).toBe(1);
        expect(currentPrice(RUM)).toBe(220);
    });

    test("a returned case doesn't set the price", () => {
        invoice("return", "2026-11-18", [[190, -1]]);
        expect(approveInvoice("return")).toBe(0);
        expect(currentPrice(RUM)).toBe(210);
    });

    test("a $0 saved before this fix is skipped, so the real price comes back", () => {
        addPrice(RUM, 0, "2026-11-19T10:00:00Z");
        expect(currentPrice(RUM)).toBe(210);
        expect(summarize(findById(db.recipes, "r-daiquiri")!).complete).toBe(true);
        expect(priceChanges("2026-11-20").find((c) => c.purchaseUnitId === RUM)?.after).not.toBe(0);
    });
});

describe("old invoices", () => {
    test("an invoice older than the last one approved keeps the newer price", () => {
        invoice("late", "2026-10-20", [[180]]);
        expect(status("late")).toBe("old");
        expect(approveInvoice("late")).toBe(0);
        expect(currentPrice(RUM)).toBe(210);
        expect(findById(db.invoices, "late")!.status).toBe("approved");
    });

    test("a newer invoice sets the price", () => {
        invoice("new", "2026-11-18", [[220]]);
        expect(approveInvoice("new")).toBe(1);
        expect(currentPrice(RUM)).toBe(220);
    });

    test("any order of approving ends on the latest delivery's price", () => {
        invoice("a", "2026-11-12", [[215]]);
        invoice("b", "2026-11-15", [[225]]);
        invoice("c", "2026-11-18", [[220]]);
        for (const id of ["c", "a", "b"]) approveInvoice(id);
        expect(currentPrice(RUM)).toBe(220);
    });

    test("approving last week's late doesn't block this week's", () => {
        // Dated the 12th, approved the 17th; then a delivery dated the 14th
        vi.setSystemTime(new Date("2026-11-17T12:00:00"));
        invoice("last", "2026-11-12", [[215]]);
        approveInvoice("last");
        vi.setSystemTime(new Date("2026-11-20T12:00:00"));
        invoice("this", "2026-11-14", [[222]]);
        expect(approveInvoice("this")).toBe(1);
        expect(currentPrice(RUM)).toBe(222);
    });

    test("a later invoice at the same price still counts as newer", () => {
        invoice("same", "2026-11-18", [[210]]);
        expect(approveInvoice("same")).toBe(0);
        invoice("between", "2026-11-14", [[230]]);
        expect(status("between")).toBe("old");
    });

    test("an invoice date typed far in the future doesn't block the ones after it", () => {
        approveInvoice(invoice("typo", "2027-11-12", [[215]]));
        vi.setSystemTime(new Date("2026-11-25T12:00:00"));
        invoice("next", "2026-11-24", [[225]]);
        expect(approveInvoice("next")).toBe(1);
        expect(currentPrice(RUM)).toBe(225);
    });
});

describe("prices typed by hand", () => {
    test("a price typed after the delivery stays; a later delivery changes it", () => {
        recordPrice(RUM, 240);
        invoice("before", "2026-11-18", [[220]]);
        expect(approveInvoice("before")).toBe(0);
        expect(currentPrice(RUM)).toBe(240);
        vi.setSystemTime(new Date("2026-11-22T12:00:00"));
        expect(approveInvoice(invoice("after", "2026-11-21", [[225]]))).toBe(1);
    });

    test("the same day, the invoice wins", () => {
        recordPrice(RUM, 240);
        expect(approveInvoice(invoice("today", "2026-11-20", [[220]]))).toBe(1);
        expect(currentPrice(RUM)).toBe(220);
    });

    test("an item with no price takes one from any invoice", () => {
        db.priceEntries = db.priceEntries.filter((p) => p.purchaseUnitId !== RUM);
        db.invoiceLines = db.invoiceLines.filter((l) => l.purchaseUnitId !== RUM);
        expect(approveInvoice(invoice("old", "2026-01-05", [[199]]))).toBe(1);
        expect(currentPrice(RUM)).toBe(199);
    });

    test("days are local: a price typed in the evening isn't tomorrow's", () => {
        const evening = new Date(2026, 10, 15, 23, 30).toISOString();
        expect(dayOf(evening)).toBe("2026-11-15");
        expect(dayOf("2026-11-15")).toBe("2026-11-15");
    });
});

describe("products made while scanning", () => {
    const scanned = { kind: "item", description: "BLUE CURACAO LIQUEUR 12/1L", packSize: "", sku: "", quantity: 1, unitPrice: 96, amount: 96 } as unknown as ScannedLine;

    test("a misread price fixed on an older invoice still counts", () => {
        const unit = createProductFromLine(scanned, "v-sg", false, "2026-11-02")!;
        expect(currentPrice(unit)).toBe(96);
        expect([...newPrices(invoice("scan", "2026-11-02", [[99]], unit))]).toEqual([[unit, 99]]);
        approveInvoice("scan");
        expect(currentPrice(unit)).toBe(99);
    });

    test("then a newer invoice scanned the same day changes it", () => {
        const unit = createProductFromLine(scanned, "v-sg", false, "2026-11-02")!;
        approveInvoice(invoice("first", "2026-11-02", [[96]], unit));
        approveInvoice(invoice("second", "2026-11-09", [[104]], unit));
        expect(currentPrice(unit)).toBe(104);
    });

    test("matching a product you already have waits for approval", () => {
        const unit = createProductFromLine(scanned, "v-sg", false, "2026-11-02")!;
        expect(createProductFromLine({ ...scanned, unitPrice: 120 }, "v-sg", false, "2026-11-12")).toBe(unit);
        expect(currentPrice(unit)).toBe(96);
    });
});
