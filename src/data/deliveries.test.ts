// ===== deliveries.test.ts =====
// A delivery that's been counted isn't "coming" anymore, and one that hasn't been still is.
// Rum: par 18, cases of 12, from v-sg. Nov 16, 2026 is a Monday.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { createCount, finishCount, notCounted, setCount, updateCount, deleteCount } from "./inventory";
import {
    answerArrival, arrivalDay, countToAskAbout, countWords, deliveredOn, deliveriesToCheck, matchOrder, notTheseOrders, ordersToAskAbout, setArrived
} from "./deliveries";
import { addInvoiceLine, approveInvoice, createInvoice, createOrder, incomingUnits, receiveOrder, setOrderQuantity, setOrderStatus, suggestions, updateInvoice } from "./purchasing";
import { createInvoiceFromDraft, type Draft } from "./invoiceScan";
import { invoicesToExport } from "./accounting";
import { findById } from "./utils";
import { varianceReport } from "./variance";
import { diff, fromSnapshot, snapshot } from "../cloud/records";
import type { CountTime, Database, Invoice } from "./types";

const RUM = "pu-rum-case";
const at = (time: string) => vi.setSystemTime(new Date(time));
const toOrder = () => [...suggestions().values()].flat().find((s) => s.unit.formatId === "f-rum")?.quantity ?? 0;
const coming = () => incomingUnits("f-rum");
const rum = (a: string, b: string) => varianceReport(a, b)!.rows.find((r) => r.formatId === "f-rum")!;

beforeEach(() => {
    vi.useFakeTimers();
    at("2026-11-16T09:00:00");
    Object.assign(db, sampleData());
    db.orders = [];
    db.orderLines = [];
    findById(db.formats, "f-rum")!.par = 18;
});
afterEach(() => { vi.useRealTimers(); });

function count(day: string, when: CountTime, bottles: number): string {
    const id = createCount();
    setCount(id, "a-dry", "f-rum", 0, bottles);
    finishCount(id, day, when);
    return id;
}

// An invoice made by scanning
function scan(invoiceDate: string, cases = 1): Invoice {
    const line = { use: "product", purchaseUnitId: RUM, quantity: cases, unitPrice: 210, scanned: { kind: "item", description: "RUM", sku: "" } };
    const id = createInvoiceFromDraft({ vendorId: "v-sg", vendorName: "", number: "1", date: invoiceDate, tax: null, extraCharges: [], lines: [line] } as unknown as Draft);
    return findById(db.invoices, id)!;
}

function sentOrder(cases = 2): string {
    const id = createOrder("v-sg");
    setOrderQuantity(id, RUM, cases);
    setOrderStatus(id, "sent");
    return id;
}

describe("same day as the count", () => {
    test("delivered, then counted after closing: it's on the shelf, so reorder, and nothing is asked", () => {
        const invoice = scan("2026-11-16");
        count("2026-11-16", "close", 6);
        expect(coming()).toBe(0);
        expect(toOrder()).toBe(1);
        expect(countToAskAbout(invoice)).toBe(null);
    });

    test("counted before opening, delivered after: still to add", () => {
        const id = count("2026-11-16", "open", 2);
        const invoice = scan("2026-11-16");
        expect(countToAskAbout(invoice)?.id).toBe(id);
        answerArrival(invoice.id, id, false);
        expect(coming()).toBe(12);
        expect(toOrder()).toBe(1);
        expect(countToAskAbout(invoice)).toBe(null);
    });

    test("delivered at 10am, counted at 1pm: once someone says it was there, no bottles go missing", () => {
        const invoice = scan("2026-11-16");
        const monday = count("2026-11-16", "open", 14);
        expect(countToAskAbout(invoice)?.id).toBe(monday);
        answerArrival(invoice.id, monday, true);
        expect(coming()).toBe(0);
        expect(rum("c-1", monday).purchased).toBe(12);
        const next = count("2026-11-22", "close", 14);
        expect(rum(monday, next)).toMatchObject({ purchased: 0, variance: 0 });
        expect(countToAskAbout(invoice)).toBe(null);
    });
});

describe("the invoice date isn't the day it came", () => {
    test("printed Sunday, came Monday, counted Sunday night: one case short, not two", () => {
        db.stockCounts = [];
        const sunday = count("2026-11-15", "close", 3);
        const invoice = scan("2026-11-15");
        expect(countToAskAbout(invoice)?.id).toBe(sunday);
        answerArrival(invoice.id, sunday, false);
        expect(coming()).toBe(12);
        expect(toOrder()).toBe(1);
        expect(arrivalDay(invoice)).toBe("2026-11-15");                     // late that night, not a made-up day
        expect(rum(sunday, count("2026-11-22", "close", 5)).purchased).toBe(12);
    });

    test("typing the day it arrived settles it, even after approval, and leaves the invoice date alone", () => {
        db.stockCounts = [];
        count("2026-11-15", "close", 3);
        const invoice = scan("2026-11-15");
        approveInvoice(invoice.id);
        const before = invoicesToExport("2026-11-15", "2026-11-15", false).map((i) => i.id);
        setArrived(invoice.id, "2026-11-16");
        expect(coming()).toBe(12);
        expect(countToAskAbout(invoice)).toBe(null);
        expect(invoice.invoiceDate).toBe("2026-11-15");
        expect(invoicesToExport("2026-11-15", "2026-11-15", false).map((i) => i.id)).toEqual(before);
        setArrived(invoice.id, "2026-11-14");
        expect(coming()).toBe(0);
    });

    test("an invoice typed in by hand is asked about once its date is close to a count", () => {
        const id = createInvoice("v-sg");
        const invoice = findById(db.invoices, id)!;
        addInvoiceLine(id, RUM);
        expect(countToAskAbout(invoice)).toBe(null);                        // Monday's, after Sunday's count
        updateInvoice(id, { invoiceDate: "2026-11-15" });
        expect(countToAskAbout(invoice)?.id).toBe("c-1");
        updateInvoice(id, { invoiceDate: "2026-11-11" });
        expect(countToAskAbout(invoice)).toBe(null);                        // well before it
    });

    test("an old invoice with no new fields works by its date, like before", () => {
        db.invoices.push({ id: "old", vendorId: "v-sg", orderId: null, number: "", invoiceDate: "2026-11-12", status: "approved", note: "" });
        db.invoiceLines.push({ id: "old-1", invoiceId: "old", purchaseUnitId: RUM, quantity: 1, unitPrice: 210 });
        expect(rum("c-0", "c-1").purchased).toBe(24);
        expect(coming()).toBe(0);
        expect(deliveriesToCheck()).toEqual([]);
    });
});

describe("receiving an order", () => {
    test("counted Tuesday, Receive pressed Wednesday: asks, and yes takes it off what's coming", () => {
        const order = sentOrder();
        const tuesday = (at("2026-11-17T23:00:00"), count("2026-11-17", "close", 4));
        at("2026-11-18T10:00:00");
        const invoice = findById(db.invoices, receiveOrder(order)!)!;
        expect(countToAskAbout(invoice)?.id).toBe(tuesday);
        expect(countWords(countToAskAbout(invoice)!)).toBe("Tuesday after closing");
        answerArrival(invoice.id, tuesday, true);
        expect(coming()).toBe(0);
        expect(toOrder()).toBe(2);
    });

    test("no count since it was ordered: nothing to ask", () => {
        const order = sentOrder();
        at("2026-11-17T10:00:00");
        const invoice = findById(db.invoices, receiveOrder(order)!)!;
        expect(countToAskAbout(invoice)).toBe(null);
        expect(coming()).toBe(24);
    });

    test("changing the date to the printed one doesn't move the day it came", () => {
        const invoice = findById(db.invoices, receiveOrder(sentOrder())!)!;
        updateInvoice(invoice.id, { invoiceDate: "2026-11-13" });
        expect(arrivalDay(invoice)).toBe("2026-11-16");
        expect(coming()).toBe(24);
    });
});

describe("a scanned invoice and its order", () => {
    test("yes: counted once, then not at all after the next count", () => {
        const order = sentOrder();
        at("2026-11-17T10:00:00");
        const invoice = scan("2026-11-17", 2);
        expect(ordersToAskAbout(invoice).map((o) => o.id)).toEqual([order]);
        expect(deliveriesToCheck().map((i) => i.id)).toEqual([invoice.id]);
        matchOrder(invoice.id, order);
        expect(coming()).toBe(24);
        expect(findById(db.orders, order)!.status).toBe("received");
        expect(db.invoices.filter((i) => i.orderId === order).length).toBe(1);
        expect(deliveriesToCheck()).toEqual([]);
        count("2026-11-22", "close", 4);
        expect(coming()).toBe(0);
    });

    test("no: both are coming, and it isn't asked again", () => {
        const order = sentOrder();
        at("2026-11-17T10:00:00");
        const invoice = scan("2026-11-17");
        notTheseOrders(invoice.id, [order]);
        expect(ordersToAskAbout(invoice)).toEqual([]);
        expect(coming()).toBe(36);
    });

    test("not asked for another vendor, a later order, a draft, or nothing in common", () => {
        const invoice = scan("2026-11-12");
        const order = sentOrder();
        expect(ordersToAskAbout(invoice)).toEqual([]);                      // ordered after it came
        findById(db.orders, order)!.createdAt = "2026-11-11";
        expect(ordersToAskAbout(invoice).length).toBe(1);
        findById(db.orders, order)!.vendorId = "v-rndc";
        expect(ordersToAskAbout(invoice)).toEqual([]);
        Object.assign(findById(db.orders, order)!, { vendorId: "v-sg", status: "draft" });
        expect(ordersToAskAbout(invoice)).toEqual([]);
        findById(db.orders, order)!.status = "sent";
        db.orderLines[0].purchaseUnitId = "pu-orange";
        expect(ordersToAskAbout(invoice)).toEqual([]);
    });
});

describe("finishing a count", () => {
    test("the list of same-day deliveries, and what's expected on the shelf", () => {
        const invoice = scan("2026-11-16");
        db.countLines = db.countLines.filter((l) => l.formatId !== "f-rum");    // none last time
        const id = createCount();
        const morning = { countedAt: "2026-11-16", when: "open" as const };
        expect(deliveredOn("2026-11-16").map((i) => i.id)).toEqual([invoice.id]);
        expect(notCounted(id, morning)).not.toContain("f-rum");             // it may not have come yet
        expect(notCounted(id, morning, new Set([invoice.id]))).toContain("f-rum");
        expect(notCounted(id, { ...morning, when: "close" })).toContain("f-rum");
    });

    test("a reopened or deleted count has nothing to ask about", () => {
        db.stockCounts = [];
        const id = count("2026-11-15", "close", 3);
        const invoice = scan("2026-11-15");
        updateCount(id, { status: "open" });
        expect(countToAskAbout(invoice)).toBe(null);
        updateCount(id, { status: "closed" });
        expect(countToAskAbout(invoice)?.id).toBe(id);
        deleteCount(id);
        expect(countToAskAbout(invoice)).toBe(null);
    });
});

test("syncing: the answer and another phone's count both arrive, and opening the app changes nothing", () => {
    const invoice = scan("2026-11-15");
    const server: Database = structuredClone(db);
    const send = (from: Database, to: Database): Database => {
        const rows = snapshot(to);
        for (const c of diff(snapshot(server), snapshot(from))) {
            if (c.data === null) rows.delete(c.kind + "/" + c.id);
            else rows.set(c.kind + "/" + c.id, JSON.stringify(c.data));
        }
        return fromSnapshot(rows);
    };
    answerArrival(invoice.id, "c-1", false);
    const office: Database = structuredClone(db);
    Object.assign(db, structuredClone(server));
    count("2026-11-16", "close", 5);
    Object.assign(db, send(structuredClone(db), office));
    expect(findById(db.invoices, invoice.id)!.arrived).toBe("late");
    expect(coming()).toBe(0);
    const before = snapshot(db);
    deliveriesToCheck();
    suggestions();
    expect(diff(before, snapshot(db))).toEqual([]);
});
