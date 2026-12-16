import { beforeEach, describe, expect, test } from "vitest";
import { emptyData, showData } from "./storage";
import { eventsAhead, invoicesWaiting, openCount, ordersToSend, stockLine, wasteThisWeek, weekDays, weekStart } from "./glance";
import type { Database, EventPlan } from "./types";

let data: Database;
beforeEach(() => {
    data = emptyData();
    showData(data);
});

const event = (id: string, name: string, date: string): EventPlan =>
    ({ id, name, date, guests: 0, hours: 0, perGuest: null, drinks: [], holiday: "", notes: "", createdBy: "", createdAt: "" }) as EventPlan;

describe("the week strip", () => {
    test("runs Sunday to Saturday around the day, with today marked", () => {
        const days = weekDays(data, "2027-03-17");
        expect(days.map((d) => d.date)).toEqual(["2027-03-14", "2027-03-15", "2027-03-16", "2027-03-17", "2027-03-18", "2027-03-19", "2027-03-20"]);
        expect(days.map((d) => d.letter).join("")).toBe("SMTWTFS");
        expect(days.filter((d) => d.today).map((d) => d.date)).toEqual(["2027-03-17"]);
        expect(days.filter((d) => d.past).length).toBe(3);
    });
    test("puts events, big holidays and today's notes on their days", () => {
        data.events.push(event("e1", "Smith wedding", "2027-03-20"));
        const days = weekDays(data, "2027-03-15", 2);
        expect(days[6].what).toEqual(["Smith wedding"]);
        expect(days[3].what).toEqual(["St. Patrick's Day"]);
        expect(days[1].what).toEqual(["2 pre-shift notes"]);
        expect(days[0].what).toEqual([]);
    });
    test("a week can cross months", () => {
        expect(weekStart("2026-12-02")).toBe("2026-11-29");
        expect(weekDays(data, "2026-12-02")[0].day).toBe(29);
    });
});

describe("what's waiting", () => {
    test("Home's Stock tile says the one thing that most needs someone", () => {
        const say = () => stockLine(data, "2027-03-17");
        expect(say()).toEqual({ text: "Count, order, invoices", warn: false });
        data.stockCounts.push({ id: "c1", name: "", countedAt: "2027-03-11", status: "closed" });
        expect(say().text).toBe("Count, order, invoices");
        data.stockCounts[0].countedAt = "2027-03-10";
        expect(say()).toEqual({ text: "A count is due", warn: false });
        data.orders.push({ id: "o1", vendorId: "v1", status: "draft", createdAt: "", note: "" });
        expect(say().text).toBe("An order is ready");
        data.stockCounts.push({ id: "c2", name: "", countedAt: "2027-03-17", status: "open" });
        expect(say()).toEqual({ text: "Finish the count", warn: true });
        data.invoices.push({ id: "i1", vendorId: "v1", orderId: null, number: "1", invoiceDate: "", status: "unreconciled", note: "" });
        expect(say()).toEqual({ text: "1 invoice to approve", warn: true });
    });
    test("orders to send are drafts, with their vendors' names", () => {
        data.vendors.push({ id: "v1", companyName: "Breakthru" } as Database["vendors"][number]);
        data.orders.push({ id: "o1", vendorId: "v1", status: "draft", createdAt: "", note: "" }, { id: "o2", vendorId: "v1", status: "sent", createdAt: "", note: "" });
        expect(ordersToSend(data)).toEqual({ orders: [data.orders[0]], vendors: ["Breakthru"] });
    });
    test("invoices wait until they're approved; each vendor named once", () => {
        data.vendors.push({ id: "v1", companyName: "RNDC" } as Database["vendors"][number]);
        const invoice = (id: string, status: "unreconciled" | "reconciled" | "approved") => ({ id, vendorId: "v1", orderId: null, number: id, invoiceDate: "", status, note: "" });
        data.invoices.push(invoice("a", "unreconciled"), invoice("b", "reconciled"), invoice("c", "approved"));
        expect(invoicesWaiting(data).invoices.map((i) => i.id)).toEqual(["a", "b"]);
        expect(invoicesWaiting(data).vendors).toEqual(["RNDC"]);
    });
    test("the open count, waste since Sunday, events from today on", () => {
        data.stockCounts.push({ id: "c1", name: "", countedAt: "2027-03-10", status: "closed" }, { id: "c2", name: "", countedAt: "2027-03-16", status: "open" });
        expect(openCount(data)?.id).toBe("c2");
        const waste = (id: string, date: string) => ({ id, date, kind: "product" as const, formatId: null, recipeId: null, quantity: 1, reason: "spill" as Database["wasteEntries"][number]["reason"], note: "" });
        data.wasteEntries.push(waste("w1", "2027-03-13"), waste("w2", "2027-03-14"), waste("w3", "2027-03-17"));
        expect(wasteThisWeek(data, "2027-03-17")).toBe(2);
        data.events.push(event("e2", "Later", "2027-04-01"), event("e1", "Sooner", "2027-03-18"), event("e0", "Gone", "2027-03-01"));
        expect(eventsAhead(data, "2027-03-17").map((e) => e.name)).toEqual(["Sooner", "Later"]);
    });
});
