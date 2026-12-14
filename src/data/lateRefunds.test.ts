// ===== lateRefunds.test.ts =====
// Which days and nights to check for late Toast refunds, and that saving them changes only refunds.

import { beforeEach, expect, test, vi } from "vitest";
import { nightsToCheck, refundDays, refundsChecked, saveLateRefunds } from "./lateRefunds";
import { planSync, saveDays } from "./registerDays";
import { db, emptyData } from "./storage";
import { needsMatch, netSales, type ParsedSale } from "./variance";

const noon = (day: string) => new Date(day + "T12:00:00");
const RIBEYE: ParsedSale = { itemName: "Ribeye", quantity: 2, revenue: 120 };
const FRIES: ParsedSale = { itemName: "Fries", quantity: 5, revenue: 40 };
const NO_ITEM: ParsedSale = { itemName: "Refund (no item)", quantity: 0, revenue: 0, refunded: 15 };

// Bring nights in from Toast at noon on `on`
function bringIn(on: string, nights: string[], rows = [RIBEYE, FRIES]) {
    vi.setSystemTime(noon(on));
    saveDays("toast", { start: nights[0], end: nights.at(-1)!, fromMidnight: false }, nights.map((date) => ({ date, rows })));
}
const lines = () => db.salesLines.map((l) => [l.itemName, l.quantity, l.revenue, l.refunded ?? 0]);

beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(db, emptyData());
    return () => { vi.useRealTimers(); };
});

test("the first check looks back a month, a week at a time, with no day missed or asked twice", () => {
    bringIn("2026-11-21", ["2026-11-20"]);
    const { weeks, through } = refundDays(noon("2026-11-21"));
    expect(through).toBe("2026-11-21");
    expect(weeks).toEqual([
        { start: "2026-10-22", end: "2026-10-28" }, { start: "2026-10-29", end: "2026-11-04" }, { start: "2026-11-05", end: "2026-11-11" },
        { start: "2026-11-12", end: "2026-11-18" }, { start: "2026-11-19", end: "2026-11-21" }
    ]);
});

test("after that it carries on from the last day checked, on any phone, however the reports change", () => {
    bringIn("2026-11-21", ["2026-11-19", "2026-11-20"]);
    refundsChecked("2026-11-21");
    expect(refundDays(noon("2026-11-21")).weeks).toEqual([{ start: "2026-11-21", end: "2026-11-21" }]);
    // A phone with an older app brings in more nights without checking
    bringIn("2026-11-25", ["2026-11-21", "2026-11-22"]);
    expect(refundDays(noon("2026-11-25")).weeks).toEqual([{ start: "2026-11-21", end: "2026-11-25" }]);
    // Months away: refunds up to 3 months old
    expect(refundDays(noon("2027-06-01")).weeks[0].start).toBe("2027-03-01");
});

test("a 1am check still belongs to the night before", () => {
    bringIn("2026-11-21", ["2026-11-20"]);
    expect(refundDays(new Date("2026-11-22T01:00:00")).through).toBe("2026-11-21");
});

test("only finished nights that are here, and refunded since they came in", () => {
    bringIn("2026-11-21", ["2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21"]);
    const importedAt = Date.parse(db.salesImports[0].importedAt);
    const hours = (h: number) => new Date(importedAt + h * 3600000).toISOString();
    expect(nightsToCheck([
        { night: "2026-11-01", refundedAt: null },          // not here
        { night: "2026-11-17", refundedAt: hours(3) },      // since
        { night: "2026-11-18", refundedAt: hours(-30) },    // already in it
        { night: "2026-11-19", refundedAt: hours(-0.5) },   // too close to call
        { night: "2026-11-20", refundedAt: null },          // Toast didn't say
        { night: "2026-11-21", refundedAt: hours(1) }       // tonight
    ])).toEqual([{ start: "2026-11-17", end: "2026-11-17" }, { start: "2026-11-19", end: "2026-11-20" }]);
});

test("the whole story: sold, brought in, refunded later, and only the money changes", () => {
    bringIn("2026-11-21", ["2026-11-20"]);
    db.recipes.push({ id: "r-steak", name: "Steak night" } as (typeof db.recipes)[number]);
    db.salesLines[0].recipeId = "r-steak";
    const before = structuredClone(db.salesImports);
    vi.setSystemTime(noon("2026-11-25"));
    expect(planSync("toast").start).toBe("2026-11-21");         // a normal sync never goes back to it
    const answer = [{ date: "2026-11-20", rows: [{ ...RIBEYE, refunded: 60 }, FRIES, NO_ITEM] }];
    expect(saveLateRefunds("2026-11-20", "2026-11-20", answer)).toBe(1);
    expect(lines()).toEqual([["Ribeye", 2, 120, 60], ["Fries", 5, 40, 0], ["Refund (no item)", 0, 0, 15]]);
    expect(db.salesLines.reduce((s, l) => s + netSales(l), 0)).toBe(85);
    expect(db.salesLines[0].recipeId).toBe("r-steak");
    expect(db.salesImports).toEqual(before);
    expect(saveLateRefunds("2026-11-20", "2026-11-20", answer)).toBe(0);        // again: nothing new
    expect(lines().length).toBe(3);
    // A second refund, and Toast has put the loose one on an item
    expect(saveLateRefunds("2026-11-20", "2026-11-20", [{ date: "2026-11-20", rows: [{ ...RIBEYE, refunded: 120 }, { ...FRIES, refunded: 15 }] }])).toBe(1);
    expect(lines()).toEqual([["Ribeye", 2, 120, 120], ["Fries", 5, 40, 15]]);
    expect(db.salesLines.filter(needsMatch).map((l) => l.itemName)).toEqual(["Fries"]);     // it sold, so it still asks
});

test("one item spelled two ways: its refunds are added up", () => {
    bringIn("2026-11-21", ["2026-11-20"], [RIBEYE, { itemName: "ribeye ", quantity: 1, revenue: 60 }]);
    saveLateRefunds("2026-11-20", "2026-11-20", [{ date: "2026-11-20", rows: [{ ...RIBEYE, refunded: 60 }, { itemName: "ribeye ", quantity: 1, revenue: 60, refunded: 60 }] }]);
    expect(lines()).toEqual([["Ribeye", 3, 180, 120]]);
});

test("a deleted night stays deleted, and an empty or different answer changes nothing", () => {
    bringIn("2026-11-21", ["2026-11-20"]);
    const before = lines();
    const save = (date: string, rows: ParsedSale[]) => saveLateRefunds(date, date, [{ date, rows }]);
    expect(save("2026-11-19", [{ ...RIBEYE, refunded: 60 }])).toBe(0);
    expect(save("2026-11-20", [])).toBe(0);
    // Another Toast location is connected now
    expect(save("2026-11-20", [{ itemName: "Taco", quantity: 9, revenue: 36, refunded: 4 }, RIBEYE])).toBe(0);
    expect(save("2026-11-20", [{ itemName: "Taco", quantity: 9, revenue: 36 }, { itemName: "Nachos", quantity: 1, revenue: 9 }, { ...RIBEYE, refunded: 60 }])).toBe(0);
    expect(save("2026-11-20", [{ itemName: "Taco", quantity: 9, revenue: 36 }, NO_ITEM])).toBe(0);
    expect(lines()).toEqual(before);
    expect(db.salesImports.length).toBe(1);
});

test("the day checked survives its report being replaced, and Square days are never touched", () => {
    bringIn("2026-11-21", ["2026-11-20"]);
    refundsChecked("2026-11-21");
    db.salesImports[0].importedAt = new Date("2026-11-20T20:00:00").toISOString();      // brought in while it was still going
    bringIn("2026-11-22", ["2026-11-20"]);
    expect(refundDays(noon("2026-11-22")).weeks[0].start).toBe("2026-11-21");
    db.salesImports[0].name = "Square 2026-11-20";
    expect(nightsToCheck([{ night: "2026-11-20", refundedAt: null }])).toEqual([]);
    expect(saveLateRefunds("2026-11-20", "2026-11-20", [{ date: "2026-11-20", rows: [{ ...RIBEYE, refunded: 60 }] }])).toBe(0);
});
