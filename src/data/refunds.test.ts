// ===== refunds.test.ts =====
// A refund takes the money off sales, never the drink: it was poured.

import { beforeEach, describe, expect, test, vi } from "vitest";
import { createCount, finishCount, setCount } from "./inventory";
import { menuEngineering } from "./menuEngineering";
import { planSync, saveDays } from "./registerDays";
import { sampleData } from "./sampleData";
import { db } from "./storage";
import { needsMatch, netSales, varianceReport, type ParsedSale } from "./variance";
import { weekSummary } from "./wrap";

const DAY = "2026-11-18";

// One night from Square, then a count that Sunday
function night(rows: ParsedSale[], ignored = "") {
    Object.assign(db, sampleData());
    db.salesImports = [];
    db.salesLines = [];
    if (ignored) db.posLinks.push({ id: "ignored", posName: ignored, recipeId: null, ignored: true });
    vi.setSystemTime(new Date("2026-11-19T12:00:00"));
    saveDays("square", planSync("square"), [{ date: DAY, rows }]);
    vi.setSystemTime(new Date("2026-11-22T23:00:00"));
    const id = createCount();
    setCount(id, "a-dry", "f-rum", 0, 5);
    finishCount(id, "2026-11-22", "close");
    return varianceReport("c-1", id)!;
}
const rum = (r: ReturnType<typeof night>) => r.rows.find((x) => x.formatId === "f-rum")!;

const SOLD: ParsedSale = { itemName: "Daiquiri", quantity: 100, revenue: 1200 };
const NO_ITEM: ParsedSale = { itemName: "Refund (no item)", quantity: 0, revenue: 0, refunded: 15 };

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    return () => { vi.useRealTimers(); vi.restoreAllMocks(); };
});

describe("variance report", () => {
    test("sales go down, pour cost goes up, and nothing looks missing that wasn't", () => {
        const before = night([SOLD]);
        const after = night([{ ...SOLD, refunded: 120 }]);
        expect([before.sales, after.sales, after.refunds]).toEqual([1200, 1080, 120]);
        expect(after.pourCost! / before.pourCost!).toBeCloseTo(1200 / 1080);
        expect(rum(after).theoretical).toBe(rum(before).theoretical);
        expect(rum(after).variance).toBe(rum(before).variance);
    });

    test("a refund with no item, or for something not sold that day, never asks for a recipe", () => {
        const r = night([SOLD, NO_ITEM, { itemName: "Mystery Punch", quantity: 0, revenue: 0, refunded: 9 }]);
        expect(r.unmatchedSales).toBe(0);
        expect(r.sales).toBe(1176);
        expect(db.salesLines.filter(needsMatch)).toEqual([]);
    });

    test("an item that did sell still asks, refunded or not", () => {
        expect(night([{ itemName: "Mystery Punch", quantity: 1, revenue: 9, refunded: 9 }]).unmatchedSales).toBe(1);
    });

    test("a refund of something ignored (a gift card) stays out, like its sale", () => {
        const r = night([SOLD, { itemName: "Gift Card", quantity: 1, revenue: 50, refunded: 50 }], "gift card");
        expect([r.sales, r.refunds]).toEqual([1200, 0]);
    });
});

test("fetching an unfinished day again doesn't add the refund twice", () => {
    Object.assign(db, sampleData());
    db.salesImports = [];
    db.salesLines = [];
    vi.setSystemTime(new Date("2026-11-18T22:00:00"));
    for (let n = 0; n < 2; n++) saveDays("square", planSync("square"), [{ date: DAY, rows: [{ ...SOLD, refunded: 12 }] }]);
    expect(db.salesLines.map(netSales)).toEqual([1188]);
});

test("the menu report keeps the drink's real price", () => {
    night([{ ...SOLD, refunded: 600 }]);
    const recipe = db.recipes.find((r) => r.name === "Daiquiri")!;
    const row = menuEngineering(recipe.type, "2026-11-22").items.find((i) => i.recipe.id === recipe.id)!;
    expect([row.price, row.sold]).toEqual([12, 100]);
});

test("the weekly wrap takes refunds off, and a refund is never a top seller", () => {
    night([{ ...SOLD, refunded: 120 }, NO_ITEM]);
    const week = weekSummary("2026-11-22");
    expect(week.sales).toBe(1065);
    expect(week.topSellers).toEqual([{ name: "Daiquiri", quantity: 100, revenue: 1080 }]);
});
