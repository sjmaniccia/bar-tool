// ===== packSizes.test.ts =====
// A case that changes size mustn't rewrite what was already counted, delivered or paid.
// The sample bar counts rum by the case of 12: 18 bottles on Nov 8, 15.4 on Nov 15, 12 delivered between.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { caseSizes, countTotals, createCount, findCountLine, finishCount, lineUnits, setCount, startingCase, switchCase, unitCost } from "./inventory";
import { addPurchaseUnit, deletePurchaseUnit } from "./library";
import { priceChanges } from "./alerts";
import { changePack, fixPack, packOf, sizeMatters } from "./packSizes";
import { addPrice, currentPrice } from "./prices";
import { approveInvoice, linePrice, suggestions } from "./purchasing";
import { importProductRows } from "./backup";
import { findById } from "./utils";
import { varianceReport } from "./variance";
import { diff, fromSnapshot, snapshot } from "../cloud/records";
import type { Database } from "./types";

const RUM = "pu-rum-case";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-16T12:00:00"));
    Object.assign(db, sampleData());
});
afterEach(() => {
    vi.useRealTimers();
});

const counted = (format: string) => [countTotals("c-0").units.get(format), countTotals("c-1").units.get(format)];
const rumRow = () => varianceReport("c-0", "c-1")!.rows.find((r) => r.formatId === "f-rum")!;

// Everything about the past, to compare before and after
function past() {
    const report = varianceReport("c-0", "c-1")!;
    return {
        counts: [counted("f-rum"), counted("f-limejuice")], shelf: [countTotals("c-0").value, countTotals("c-1").value],
        row: rumRow(), pourCost: report.pourCost, missing: report.varianceValue,
        reorder: [...suggestions().values()].flat().filter((s) => s.unit.formatId === "f-rum").length
    };
}

describe("the vendor changes the case", () => {
    test("counts, deliveries, pour cost and cost per bottle all stay put", () => {
        const before = past();
        changePack(RUM, 6);
        expect(past()).toEqual(before);
        expect(counted("f-rum")).toEqual([18, 15.4]);
        expect(unitCost("f-rum")).toBeCloseTo(17.5);
        expect(currentPrice(RUM)).toBe(105);                 // $210 for 12
    });

    test("a new price can come with it, and isn't reported as a 50% drop", () => {
        changePack(RUM, 6, 111);
        expect(currentPrice(RUM)).toBe(111);
        const change = priceChanges("2026-11-20").find((c) => c.purchaseUnitId === RUM)!;
        expect(change.before).toBe(105);
        expect(change.after).toBe(111);
        changePack("pu-orange", 12);
        expect(priceChanges("2026-11-20").some((c) => c.purchaseUnitId === "pu-orange")).toBe(false);
    });

    test("new counts use the new size, old ones keep theirs", () => {
        changePack(RUM, 6);
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 2, 1);
        expect(countTotals(id).units.get("f-rum")).toBe(13);
        expect(counted("f-rum")).toEqual([18, 15.4]);
    });

    test("in an open count, a line keeps the case it shows until you tap Use", () => {
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 2, 0);
        changePack(RUM, 6);
        setCount(id, "a-dry", "f-rum", 2, 3);
        expect(countTotals(id).units.get("f-rum")).toBe(27);
        setCount(id, "a-dry", "f-rum", 1, 3);
        expect(countTotals(id).units.get("f-rum")).toBe(15);
        setCount(id, "a-dry", "f-rum", 2, 3);
        switchCase(findCountLine(id, "a-dry", "f-rum")!, 6);
        expect(countTotals(id).units.get("f-rum")).toBe(15);
        setCount(id, "a-dry", "f-rum", 3, 3);
        expect(countTotals(id).units.get("f-rum")).toBe(21);
    });

    test("correcting an old count uses the case it was counted with", () => {
        changePack(RUM, 6);
        setCount("c-1", "a-dry", "f-rum", 2, 0);
        expect(countTotals("c-1").units.get("f-rum")).toBe(27.4);
    });

    test("changing it twice keeps each period's own size", () => {
        changePack(RUM, 6);
        const id = createCount();
        setCount(id, null, "f-rum", 1, 0);
        changePack(RUM, 24);
        expect(countTotals(id).units.get("f-rum")).toBe(6);
        expect(counted("f-rum")).toEqual([18, 15.4]);
        expect(currentPrice(RUM)).toBe(420);
    });
});

describe("other things that change the biggest case", () => {
    test("a new vendor who sells cases of 24", () => {
        const before = past();
        addPurchaseUnit("f-rum", "v-rndc");
        const unit = db.purchaseUnits.at(-1)!.id;
        expect(sizeMatters(unit)).toBe(false);               // brand new: nothing to ask about
        changePack(unit, 24);
        expect(past()).toEqual(before);
    });

    test("a bigger case from a spreadsheet or a scan", () => {
        const before = past();
        const rum = findById(db.formats, "f-rum")!;
        importProductRows([{
            line: 1, name: findById(db.products, rum.productId)!.name, family: "Spirits", category: "", size: rum.unitSize, unit: rum.sizeUnit,
            packaging: rum.packaging, vendor: "RNDC", buyAs: "case", unitsPer: 24, price: null, par: null, barcode: "", status: "new", problem: ""
        }]);
        expect(db.purchaseUnits.some((u) => u.formatId === "f-rum" && u.unitAmount === 24)).toBe(true);
        expect(past()).toEqual(before);
    });

    test("deleting the only case", () => {
        expect(deletePurchaseUnit("pu-limejuice")).toBe(true);
        expect(counted("f-limejuice")).toEqual([6, 6]);
    });
});

describe("two vendors, two case sizes", () => {
    // Southern sells cases of 12, RNDC cases of 6
    beforeEach(() => {
        db.purchaseUnits.push({ ...findById(db.purchaseUnits, RUM)!, id: "pu-six", vendorId: "v-rndc", unitAmount: 6 });
    });

    test("the sizes to pick from: each once, no singles", () => {
        db.purchaseUnits.push({ ...findById(db.purchaseUnits, RUM)!, id: "pu-also-12" });
        expect(caseSizes("f-rum")).toEqual([6, 12]);
        expect(caseSizes("f-lager")).toEqual([]);
    });

    test("cases count at the size picked, and keep it", () => {
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 2, 1, 6);
        expect(countTotals(id).units.get("f-rum")).toBe(13);
        setCount(id, "a-dry", "f-rum", 3, 1);
        expect(countTotals(id).units.get("f-rum")).toBe(19);
        switchCase(findCountLine(id, "a-dry", "f-rum")!, 12);
        expect(countTotals(id).units.get("f-rum")).toBe(37);
        expect(counted("f-rum")).toEqual([18, 15.4]);
    });

    test("each area can hold a different size", () => {
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 1, 0, 6);
        setCount(id, "a-walkin", "f-rum", 1, 0, 12);
        expect(countTotals(id).units.get("f-rum")).toBe(18);
    });

    test("it starts on the size used last: in this count, then the last finished one, then the biggest", () => {
        const first = createCount();
        expect(startingCase(first, "f-rum")).toBe(12);
        setCount(first, "a-dry", "f-rum", 1, 0, 6);
        expect(startingCase(first, "f-rum")).toBe(6);
        setCount(first, "a-walkin", "f-rum", 1, 0);          // no size picked there
        expect(countTotals(first).units.get("f-rum")).toBe(12);
        finishCount(first, "2026-11-16", "open");
        expect(startingCase(createCount(), "f-rum")).toBe(6);
    });

    test("a size nobody sells anymore isn't where it starts", () => {
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 1, 0, 6);
        changePack("pu-six", 8);
        expect(startingCase(id, "f-rum")).toBe(12);
        expect(countTotals(id).units.get("f-rum")).toBe(6);
    });

    test("fixing one vendor's typo fixes the cases counted at that size, to that size", () => {
        const id = createCount();
        setCount(id, "a-dry", "f-rum", 2, 0, 6);
        fixPack("pu-six", 8);
        expect(countTotals(id).units.get("f-rum")).toBe(16);
        expect(counted("f-rum")).toEqual([18, 15.4]);
    });
});

describe("fixing a typo", () => {
    test("past counts, deliveries and cost per bottle are corrected", () => {
        fixPack(RUM, 6);
        expect(counted("f-rum")).toEqual([12, 9.4]);
        expect(rumRow().purchased).toBe(6);
        expect(currentPrice(RUM)).toBe(210);                 // $210 was right: it was for 6 all along
        expect(unitCost("f-rum")).toBeCloseTo(35);
    });

    test("a typo fixed later leaves the real older cases alone", () => {
        changePack(RUM, 60);                                 // meant 6
        const id = createCount();
        setCount(id, null, "f-rum", 1, 0);
        fixPack(RUM, 6);
        expect(countTotals(id).units.get("f-rum")).toBe(6);
        expect(counted("f-rum")).toEqual([18, 15.4]);
    });

    test("counted cases stay if another vendor's case really is that size", () => {
        db.purchaseUnits.push({ ...findById(db.purchaseUnits, RUM)!, id: "pu-other", vendorId: "v-rndc" });
        fixPack(RUM, 6);
        expect(counted("f-rum")).toEqual([18, 15.4]);
        expect(rumRow().purchased).toBe(6);
    });
});

describe("invoices", () => {
    function delivery(id: string, quantity: number, unitPrice: number) {
        db.invoices.push({ id, vendorId: "v-sg", orderId: null, number: "", invoiceDate: "2026-11-14", status: "reconciled", note: "" });
        const line = { id: id + "-1", invoiceId: id, purchaseUnitId: RUM, quantity, unitPrice };
        db.invoiceLines.push(line);
        return line;
    }

    test("one waiting for approval uses the new size; approving saves it", () => {
        const line = delivery("first-of-6", 2, 108);
        changePack(RUM, 6);
        expect(packOf(line)).toBe(6);
        expect(linePrice(line)).toBe("new");                 // $108 against $105
        approveInvoice("first-of-6");
        changePack(RUM, 24);
        expect(packOf(line)).toBe(6);
        expect(rumRow().purchased).toBe(12 + 12);
    });

    test("a price from before the change still counts as that invoice's", () => {
        // Approved late at $215 for 12, then the case changed; a delivery dated after it still sets the price
        vi.setSystemTime(new Date("2026-11-20T12:00:00"));
        delivery("late", 1, 215);
        approveInvoice("late");
        changePack(RUM, 6);
        const next = delivery("next", 1, 110);
        findById(db.invoices, "next")!.invoiceDate = "2026-11-16";
        expect(linePrice(next)).toBe("new");
    });
});

describe("when to ask", () => {
    test("only if something used the old size", () => {
        expect(sizeMatters(RUM)).toBe(true);
        addPurchaseUnit("f-rum");
        const unit = db.purchaseUnits.at(-1)!.id;
        expect(sizeMatters(unit)).toBe(false);
        addPrice(unit, 20, "2026-11-16");
        expect(sizeMatters(unit)).toBe(false);               // price typed before the size, while adding it
    });
});

describe("syncing", () => {
    // Send one phone's changes to another
    function send(from: Database, base: Database, to: Database): Database {
        const rows = snapshot(to);
        for (const change of diff(snapshot(base), snapshot(from))) {
            const key = change.kind + "/" + change.id;
            if (change.data === null) rows.delete(key);
            else rows.set(key, JSON.stringify(change.data));
        }
        return fromSnapshot(rows);
    }
    const copy = (data: Database): Database => structuredClone(data);

    test("a count done offline keeps its size when another phone changes the case", () => {
        const server = copy(db);
        const id = createCount();
        setCount(id, null, "f-rum", 2, 0);                   // the walk-in, no Wi-Fi
        const walkIn = copy(db);

        Object.assign(db, copy(server));
        changePack(RUM, 6);                                  // the office, meanwhile
        const office = copy(db);

        Object.assign(db, send(walkIn, server, office));
        expect(countTotals(id).units.get("f-rum")).toBe(24);
        expect(counted("f-rum")).toEqual([18, 15.4]);
    });

    test("a row from an older app has no size: it reads as today's, and is kept from then on", () => {
        db.countLines.push({ id: "old-app", countId: "c-1", areaId: "a-walkin", formatId: "f-rum", cases: 1, units: 0 });
        const line = findById(db.countLines, "old-app")!;
        expect(lineUnits(line)).toBe(12);
        changePack(RUM, 6);
        expect(lineUnits(line)).toBe(12);
    });

    test("opening the app doesn't change anything on its own", () => {
        const before = snapshot(db);
        expect(diff(before, snapshot(fromSnapshot(before)))).toEqual([]);
        countTotals("c-1");
        varianceReport("c-0", "c-1");
        expect(diff(before, snapshot(db))).toEqual([]);
    });
});
