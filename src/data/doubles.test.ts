// ===== doubles.test.ts =====
// One delivery is one invoice, however it was entered, and two real deliveries stay two.
// Rum comes in cases of 12 from v-sg. Ordered Nov 16, 2026, delivered Nov 17.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { invoicesToExport } from "./accounting";
import { matchOrder, notTheseOrders, ordersToAskAbout, setArrived } from "./deliveries";
import { differences, invoicesToCheck, invoiceWithNumber, joinInvoices, notDoubles, possibleDoubles } from "./doubles";
import { createInvoiceFromDraft, type Draft } from "./invoiceScan";
import { createCount, finishCount, setCount } from "./inventory";
import {
    addInvoiceCharge, approveInvoice, createInvoice, createOrder, incomingUnits, invoiceTotal, receiveOrder, setOrderQuantity, setOrderStatus, updateInvoice, updateInvoiceLine
} from "./purchasing";
import { currentPrice } from "./prices";
import { findById } from "./utils";
import { varianceReport } from "./variance";
import { diff, fromSnapshot, snapshot } from "../cloud/records";
import type { Invoice } from "./types";

const RUM = "pu-rum-case";
const at = (day: string) => vi.setSystemTime(new Date(day + "T12:00:00"));
const get = (id: string) => findById(db.invoices, id)!;
const ask = (i: Invoice) => possibleDoubles(i).map((o) => o.id);
const bottles = () => incomingUnits("f-rum");

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    at("2026-11-16");
    Object.assign(db, sampleData());
    db.orders = [];
    db.orderLines = [];
    db.invoices = [];
    db.invoiceLines = [];
    db.invoiceCharges = [];
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function order(cases = 2, day = "2026-11-16"): string {
    at(day);
    const id = createOrder("v-sg");
    setOrderQuantity(id, RUM, cases);
    setOrderStatus(id, "sent");
    at("2026-11-17");
    return id;
}

function scan(number: string, cases = 2, date = "2026-11-17", price = 215): Invoice {
    const line = { use: "product", purchaseUnitId: RUM, quantity: cases, unitPrice: price, scanned: { kind: "item", description: "RUM", sku: "" } };
    return get(createInvoiceFromDraft({ vendorId: "v-sg", vendorName: "", number, date, tax: 5, extraCharges: [], lines: [line] } as unknown as Draft));
}

describe("received, then the paper is scanned", () => {
    test("it asks on both, lists it once, and yes leaves one: the paper's prices, the order and the arrival day", () => {
        const o = order();
        const received = get(receiveOrder(o)!);
        updateInvoice(received.id, { note: "One bottle broken" });
        at("2026-11-18");
        const paper = scan("4471", 2, "2026-11-16");
        expect(bottles()).toBe(48);
        expect([ask(paper), ask(received)]).toEqual([[received.id], [paper.id]]);
        expect(invoicesToCheck().map((i) => i.id)).toEqual([paper.id]);

        expect(joinInvoices(received.id, paper.id)).toEqual({ id: paper.id, books: "" });
        expect(db.invoices).toHaveLength(1);
        expect(db.invoices[0]).toMatchObject({ number: "4471", orderId: o, arrivedOn: "2026-11-17", invoiceDate: "2026-11-16", note: "Scanned from a photo. One bottle broken" });
        expect(invoiceTotal(paper.id)).toBe(435);
        expect(bottles()).toBe(24);
        expect(db.invoiceLines).toHaveLength(1);
        expect(invoicesToCheck()).toEqual([]);
    });

    test("typed in instead of scanned works the same", () => {
        const received = receiveOrder(order())!;
        const typed = createInvoice("v-sg");
        expect(ask(get(typed))).toEqual([]);                  // nothing on it yet
        db.invoiceLines.push({ id: "t", invoiceId: typed, purchaseUnitId: RUM, quantity: 2, unitPrice: 215 });
        expect(ask(get(typed))).toEqual([received]);
        expect(joinInvoices(received, typed)!.id).toBe(typed);
    });

    test("what doesn't match is shown, in bottles", () => {
        const received = get(receiveOrder(order())!);
        updateInvoiceLine(db.invoiceLines[0].id, { quantity: 1 });
        const paper = scan("4471", 2);
        expect(differences(paper, received)).toEqual([{ name: expect.stringContaining("Rum"), stays: 24, goes: 12 }]);
        expect(differences(received, paper)).toEqual(differences(paper, received));
    });

    test("no: both stay, and it isn't asked again from either side", () => {
        const received = get(receiveOrder(order())!);
        const paper = scan("4471");
        notDoubles(received.id, [paper.id]);
        expect([ask(paper), ask(received), invoicesToCheck()]).toEqual([[], [], []]);
        expect(bottles()).toBe(48);
    });

    test("fees only on the one that goes are kept in the note", () => {
        const received = receiveOrder(order())!;
        addInvoiceCharge(received, "Keg deposit", -30);
        const { id } = joinInvoices(received, scan("4471").id)!;
        expect(get(id).note).toContain("Keg deposit -$30.00");
        expect(invoiceTotal(id)).toBe(435);
    });

    test("an arrival day someone typed on the paper isn't overwritten", () => {
        const received = receiveOrder(order())!;
        const paper = scan("4471");
        setArrived(paper.id, "2026-11-18");
        joinInvoices(received, paper.id);
        expect(paper.arrivedOn).toBe("2026-11-18");
    });

    test("nothing looks missing that wasn't", () => {
        const missing = (joined: boolean) => {
            Object.assign(db, sampleData(), { invoices: [], invoiceLines: [], invoiceCharges: [], orders: [], orderLines: [] });
            const received = receiveOrder(order())!;
            const paper = scan("4471");
            if (joined) joinInvoices(received, paper.id);
            at("2026-11-22");
            const id = createCount();
            setCount(id, "a-dry", "f-rum", 0, 24);
            finishCount(id, "2026-11-22", "close");
            return varianceReport("c-1", id)!.rows.find((r) => r.formatId === "f-rum")!.variance;
        };
        expect(missing(false) - missing(true)).toBeCloseTo(24);
    });
});

describe("approved and exported ones", () => {
    test("the received one was approved: the paper stays, still to approve, and its price counts", () => {
        const received = receiveOrder(order())!;
        approveInvoice(received);
        const paper = scan("4471");
        joinInvoices(received, paper.id);
        expect(paper.status).toBe("unreconciled");
        approveInvoice(paper.id);
        expect(currentPrice(RUM)).toBe(215);
    });

    test("already sent to the books: not sent twice, and it says what to fix there", () => {
        const received = receiveOrder(order())!;
        approveInvoice(received);
        get(received).exportedAt = "2026-11-18T00:00:00Z";
        const was = invoiceTotal(received);
        const { id, books } = joinInvoices(received, scan("4471").id)!;
        expect(books).toBe("Your accounting has $" + was.toFixed(2) + " for this one. Change it to $435.00 there.");
        approveInvoice(id);
        expect(invoicesToExport("2026-11-01", "2026-11-30", true)).toEqual([]);
    });

    test("both already sent", () => {
        const a = scan("4471"), b = scan("4471");
        for (const i of [a, b]) { approveInvoice(i.id); i.exportedAt = "2026-11-18T00:00:00Z"; }
        expect(joinInvoices(a.id, b.id)!.books).toContain("Delete one there");
    });
});

describe("the same paper twice", () => {
    test("it's noticed before saving, however the number is written", () => {
        const first = scan("0044-71a");
        expect(invoiceWithNumber("v-sg", " #0044-71A ", "2026-11-18")?.id).toBe(first.id);
        expect(invoiceWithNumber("v-sg", "0044-72", "2026-11-18")).toBeNull();
        expect(invoiceWithNumber("v-sg", "", "2026-11-18")).toBeNull();
        expect(invoiceWithNumber(null, "0044-71a", "2026-11-18")).toBeNull();
        expect(invoiceWithNumber("v-other", "0044-71a", "2026-11-18")).toBeNull();
        expect(invoiceWithNumber("v-sg", "0044-71a", "2027-11-18")).toBeNull();      // numbers that started over
    });

    test("saved anyway: the approved one stays", () => {
        const o = order();
        const first = scan("4471");
        matchOrder(first.id, o);
        approveInvoice(first.id);
        const again = scan("4471");
        expect(ask(again)).toEqual([first.id]);
        expect(joinInvoices(again.id, first.id)!.id).toBe(first.id);
        expect(get(first.id)).toMatchObject({ status: "approved", orderId: o });
    });

    test("a credit with the invoice's number isn't a copy of it", () => {
        scan("4471");
        expect(ask(scan("4471", -1))).toEqual([]);
    });
});

describe("Receive delivery", () => {
    test("pressed twice, or on two phones at once: one invoice", () => {
        const o = order();
        const base = structuredClone(db);
        const all = snapshot(db);
        for (let phone = 0; phone < 2; phone++) {
            Object.assign(db, structuredClone(base));
            receiveOrder(o);
            for (const c of diff(snapshot(base), snapshot(db))) all.set(c.kind + "/" + c.id, JSON.stringify(c.data));
        }
        const merged = fromSnapshot(all);
        expect([merged.invoices.length, merged.invoiceLines.length]).toEqual([1, 1]);
        expect(receiveOrder(o)).toBe(db.invoices[0].id);
        expect(db.invoices).toHaveLength(1);
    });

    test("after the scan was matched to the order, it opens that one", () => {
        const o = order();
        const paper = scan("4471");
        matchOrder(paper.id, o);
        expect(receiveOrder(o)).toBe(paper.id);
        expect(db.invoices).toHaveLength(1);
    });

    test("said no to the scan first: received separately, and not asked again", () => {
        const o = order();
        const paper = scan("4471");
        expect(ordersToAskAbout(paper)).toHaveLength(1);
        notTheseOrders(paper.id, [o]);
        receiveOrder(o);
        expect(invoicesToCheck()).toEqual([]);
    });

    test("two made by older phones are found", () => {
        const o = order();
        const first = get(receiveOrder(o)!);
        db.invoices.push({ ...structuredClone(first), id: "old" });
        db.invoiceLines.push({ ...db.invoiceLines[0], id: "old-line", invoiceId: "old" });
        expect(invoicesToCheck()).toHaveLength(1);
        joinInvoices(first.id, "old");
        expect(bottles()).toBe(24);
    });

    test("one phone received it, another matched the scan to the order", () => {
        const o = order();
        const received = receiveOrder(o)!;
        const paper = scan("4471");
        paper.orderId = o;
        expect(ask(paper)).toEqual([received]);
    });
});

describe("two real deliveries", () => {
    test("one order in two parts: the first paper is joined, the second isn't asked about", () => {
        const received = receiveOrder(order())!;
        joinInvoices(received, scan("4471", 1).id);
        expect(ask(scan("4472", 1, "2026-11-19"))).toEqual([]);
    });

    test("two orders in one week: both are offered, the one that matches first", () => {
        const small = receiveOrder(order(1))!;
        const big = receiveOrder(order(3))!;
        expect(ask(scan("4471", 3))).toEqual([big, small]);
    });

    test("last week's, another vendor's, or one with nothing in common: not asked", () => {
        receiveOrder(order());
        expect(ask(scan("4471", 2, "2026-11-24"))).toEqual([]);
        const other = scan("4472");
        other.vendorId = "v-other";
        expect(ask(other)).toEqual([]);
        const wine = scan("4473");
        db.invoiceLines.find((l) => l.invoiceId === wine.id)!.purchaseUnitId = db.purchaseUnits.find((u) => u.formatId !== "f-rum")!.id;
        expect(ask(wine)).toEqual([]);
    });

    test("two papers with different numbers are never the same", () => {
        scan("4471");
        expect(ask(scan("4472"))).toEqual([]);
    });
});
