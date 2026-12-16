// ===== countsHold.test.ts =====
// Counts that stay right: two phones on one shelf, prices that change later, and waste after midnight.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db, replaceAll } from "./storage";
import { sampleData } from "./sampleData";
import { countCsv } from "./backup";
import { addPrice } from "./prices";
import { countTotals, createArea, createCount, deleteArea, findCountLine, finishCount, setCount, unitCost } from "./inventory";
import { businessDay } from "./tonight";
import { addWaste, varianceReport } from "./variance";

const DRY = "a-dry", RUM = "f-rum";
const rumUnit = () => db.purchaseUnits.find((u) => u.formatId === RUM && u.unitAmount === Math.max(...db.purchaseUnits.filter((x) => x.formatId === RUM).map((x) => x.unitAmount)))!;

// One price for rum, $20 a bottle since November 1
beforeEach(() => {
    replaceAll(sampleData());
    db.stockCounts = []; db.countLines = []; db.salesImports = []; db.salesLines = []; db.wasteEntries = []; db.invoices = []; db.invoiceLines = [];
    db.purchaseUnits = db.purchaseUnits.filter((u) => u.formatId !== RUM || u === rumUnit());
    db.priceEntries = [];
    addPrice(rumUnit().id, 20 * rumUnit().unitAmount, "2026-11-01");
});
afterEach(() => { vi.useRealTimers(); });

function finished(day: string, bottles: number): string {
    const id = createCount(day);
    setCount(id, DRY, RUM, 0, bottles);
    finishCount(id, day, "close");
    return id;
}

describe("two phones on one shelf", () => {
    test("both write the same line, so the last one wins instead of doubling", () => {
        const id = createCount("Sunday");
        setCount(id, DRY, RUM, 0, 5);
        const first = db.countLines[0].id;
        db.countLines = [];                         // the other phone hasn't seen it
        setCount(id, DRY, RUM, 0, 5);
        expect(db.countLines[0].id).toBe(first);
    });

    test("a double left from before goes away when the number is typed again", () => {
        const id = createCount("Sunday");
        db.countLines.push({ id: "x", countId: id, areaId: DRY, formatId: RUM, cases: 0, units: 5 }, { id: "y", countId: id, areaId: DRY, formatId: RUM, cases: 0, units: 5 });
        setCount(id, DRY, RUM, 0, 4);
        expect(countTotals(id).units.get(RUM)).toBe(4);
    });

    test("different areas still add up, and so does an area that's deleted", () => {
        const id = createCount("Sunday");
        createArea("Back room");
        const back = db.areas.at(-1)!.id;
        setCount(id, DRY, RUM, 1, 2);
        setCount(id, back, RUM, 1, 3);
        const before = countTotals(id).units.get(RUM)!;
        deleteArea(back);
        deleteArea(DRY);
        expect(countTotals(id).units.get(RUM)).toBe(before);
        expect(db.countLines).toHaveLength(1);
        expect(findCountLine(id, null, RUM)).toMatchObject({ cases: 2, units: 5 });
    });
});

describe("a finished count keeps its value", () => {
    test("a later price doesn't change it, on screen or in the export; an open one uses today's", () => {
        const id = finished("2026-11-15", 10);
        const open = createCount("Now");
        setCount(open, DRY, RUM, 0, 10);
        addPrice(rumUnit().id, 30 * rumUnit().unitAmount, "2026-12-01T18:00:00.000Z");
        expect(unitCost(RUM)).toBe(30);
        expect(countTotals(id).value).toBe(200);
        expect(countCsv(id)).toContain("200");
        expect(countTotals(open).value).toBe(300);
        expect(unitCost(RUM)).toBe(30);             // looking at an old count leaves today's prices alone
    });

    test("counted first, priced later: the first price after it is used", () => {
        const id = finished("2026-10-15", 10);
        expect(countTotals(id)).toMatchObject({ value: 200, unpriced: 0 });
    });

    test("a price going up between two counts isn't missing money", () => {
        const a = finished("2026-11-15", 10);
        addPrice(rumUnit().id, 30 * rumUnit().unitAmount, "2026-11-20");
        const b = finished("2026-11-30", 10);
        const report = varianceReport(a, b)!;
        expect(report).toMatchObject({ openingValue: 300, closingValue: 300, usedValue: 0, varianceValue: 0 });
        addPrice(rumUnit().id, 90 * rumUnit().unitAmount, "2026-12-10");
        expect(varianceReport(a, b)!.closingValue).toBe(300);
    });
});

test("a bottle broken at 1am belongs to the night before, so the count after closing has it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T01:00:00"));
    const a = finished("2026-11-15", 10);
    addWaste({ date: businessDay(), kind: "product", formatId: RUM, recipeId: null, quantity: 1, reason: "breakage", note: "" } as never);
    const b = finished("2026-11-29", 9);
    expect(varianceReport(a, b)!.rows.find((r) => r.formatId === RUM)).toMatchObject({ waste: 1, variance: 0 });
});
