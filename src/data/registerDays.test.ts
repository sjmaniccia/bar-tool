// ===== registerDays.test.ts =====
// Square's days run 5am to 5am, and switching from midnight loses nothing and counts nothing twice.
// The stand-in Square here groups orders with the real server code (square-orders.ts).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { salesByDay, type SquareOrder } from "../../supabase/functions/_shared/square-orders";
import { diff, fromSnapshot, snapshot } from "../cloud/records";
import { addDays, mergeDays, planSync, saveDays, squareWindows } from "./registerDays";
import { db, emptyData } from "./storage";
import { importSales } from "./variance";
import { dayOf } from "./utils";
import type { Database } from "./types";

let orders: SquareOrder[] = [];
const sell = (at: string, quantity: number, name = "Daiquiri") => orders.push({
    state: "COMPLETED", closed_at: new Date(at).toISOString(), line_items: [{ name, quantity: String(quantity), gross_sales_money: { amount: quantity * 1200 } }]
});

// Square's answer for a stretch of time
const ask = (w: { start: string; end: string; offsetMinutes: number }) => {
    const now = new Date().toISOString();
    return salesByDay(orders.filter((o) => o.closed_at! >= w.start && o.closed_at! < w.end && o.closed_at! <= now), w.offsetMinutes);
};

// One press of "Sync now"
function sync() {
    for (let tries = 0; tries < 2; tries++) {
        const plan = planSync("square");
        const saved = saveDays("square", plan, mergeDays(squareWindows(plan).map(ask)));
        if (saved !== "short") return saved;
    }
    throw new Error("still short");
}

// How the app did it before: midnight to midnight, a new id each time
function oldSync() {
    const today = dayOf(new Date().toISOString());
    const mine = db.salesImports.filter((i) => i.name.startsWith("Square "));
    const done = (i: { importedAt: string; startDate: string }) => dayOf(i.importedAt) > i.startDate;
    const newest = mine.filter(done).map((i) => i.startDate).sort().at(-1);
    const start = newest ? addDays(newest, 1) : addDays(today, -14);
    const midnight = (d: string) => new Date(d + "T00:00:00").toISOString();
    for (const day of ask({ start: midnight(start), end: midnight(addDays(today, 1)), offsetMinutes: -new Date().getTimezoneOffset() })) {
        const had = db.salesImports.find((i) => i.name === "Square " + day.date);
        if (had && done(had)) continue;
        if (had) {
            db.salesImports = db.salesImports.filter((i) => i !== had);
            db.salesLines = db.salesLines.filter((l) => l.importId !== had.id);
        }
        importSales("Square " + day.date, day.date, day.date, day.rows);
    }
}

test("a season with no sales doesn't stop the sync: it carries on from the month after", () => {
    vi.useFakeTimers();
    db.salesImports = [];
    db.salesLines = [];
    orders = [];
    usual("2026-01-01", "2026-01-03");
    at("2026-01-05T12:00:00");
    sync();
    usual("2026-04-20", "2026-04-20");
    at("2026-04-21T12:00:00");
    // Each stretch that comes back empty hands over to the next, until today
    let from = "", stretches = 0;
    for (; stretches < 24; stretches++) {
        const plan = planSync("square", new Date(), from);
        saveDays("square", plan, mergeDays(squareWindows(plan).map(ask)));
        if (plan.end >= "2026-04-21") break;
        from = addDays(plan.end, 1);
    }
    expect(stretches).toBe(3);
    expect(nights()["2026-04-20"]).toBe(16);
    vi.useRealTimers();
});

// What Agave has: { "2026-11-20": 16 }
function nights(): Record<string, number> {
    const all: Record<string, number> = {};
    for (const i of db.salesImports) all[i.startDate] = (all[i.startDate] ?? 0) + db.salesLines.filter((l) => l.importId === i.id).reduce((t, l) => t + l.quantity, 0);
    return Object.fromEntries(Object.entries(all).sort());
}
const total = () => Object.values(nights()).reduce((a, b) => a + b, 0);
const at = (time: string) => vi.setSystemTime(new Date(time));

// 10 at 10pm and 6 at 12:45am, every night from..to
function usual(from: string, to: string) {
    for (let d = from; d <= to; d = addDays(d, 1)) {
        sell(d + "T22:00:00", 10);
        sell(addDays(d, 1) + "T00:45:00", 6);
    }
}

beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});     // no browser storage here, and commit() says so each time
    orders = [];
    Object.assign(db, emptyData());
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

test("these tests really run in New York time", () => {
    expect(new Date("2026-11-20T12:00:00").toISOString()).toBe("2026-11-20T17:00:00.000Z");
});

describe("a new Square connection", () => {
    test("drinks after midnight count on that night", () => {
        usual("2026-11-18", "2026-11-20");
        at("2026-11-21T12:00:00");
        sync();
        expect(nights()).toEqual({ "2026-11-18": 16, "2026-11-19": 16, "2026-11-20": 16 });
    });

    test("syncing at 1am brings in tonight so far, and the rest later", () => {
        usual("2026-11-20", "2026-11-20");
        sell("2026-11-21T01:30:00", 3, "Lager");
        at("2026-11-21T01:00:00");
        sync();
        expect(nights()).toEqual({ "2026-11-20": 16 });
        at("2026-11-21T09:00:00");
        sync();
        expect(nights()).toEqual({ "2026-11-20": 19 });
        expect(planSync("square")).toEqual({ start: "2026-11-21", end: "2026-11-21", fromMidnight: false });
    });

    test("5am is the new day", () => {
        sell("2026-11-21T04:59:00", 1);
        sell("2026-11-21T05:00:00", 2);
        at("2026-11-21T12:00:00");
        sync();
        expect(nights()).toEqual({ "2026-11-20": 1, "2026-11-21": 2 });
    });
});

describe("switching over from midnight", () => {
    test("the last month is put right, and the night before it keeps its late drinks", () => {
        usual("2026-10-10", "2026-11-20");
        at("2026-10-20T12:00:00"); oldSync();
        at("2026-10-30T12:00:00"); oldSync();
        at("2026-11-10T12:00:00"); oldSync();
        at("2026-11-21T12:00:00"); oldSync();
        expect(total()).toBe(42 * 16 - 6);                     // the old way lost one night's late drinks when the clocks changed
        expect(sync()).toMatchObject({ redone: true });
        expect(total()).toBe(42 * 16);                         // every drink sold, once
        const after = nights();
        for (let d = "2026-10-22"; d <= "2026-11-20"; d = addDays(d, 1)) expect([d, after[d]]).toEqual([d, 16]);
        expect(after["2026-10-21"]).toBe(22);                  // the seam: its own early morning, its night, and the late drinks
        expect(db.salesImports.find((i) => i.startDate === "2026-10-21")!.split).toBe("joined");
        expect(after["2026-10-20"]).toBe(16);                  // older ones are left alone

        // And only once
        const saved = snapshot(db);
        sync();
        expect(diff(saved, snapshot(db))).toEqual([]);
    });

    test("a closed day that only had late drinks goes away", () => {
        sell("2026-11-15T22:00:00", 10);
        sell("2026-11-16T00:45:00", 6);                        // Monday: closed
        sell("2026-11-17T22:00:00", 8);
        at("2026-11-18T12:00:00");
        oldSync();
        expect(nights()).toEqual({ "2026-11-15": 10, "2026-11-16": 6, "2026-11-17": 8 });
        sync();
        expect(nights()).toEqual({ "2026-11-15": 16, "2026-11-17": 8 });
        expect(sync()).toEqual({ added: 0, redone: false });
    });

    test("the first hours of the very first day aren't dropped", () => {
        usual("2026-11-01", "2026-11-20");
        at("2026-11-15T12:00:00");
        oldSync();                                             // starts at midnight Nov 1
        sell("2026-11-01T00:30:00", 4);
        db.salesLines.find((l) => l.importId === db.salesImports.find((i) => i.startDate === "2026-11-01")!.id)!.quantity += 4;
        const before = total();
        sync();
        expect(total()).toBe(before);
        expect(nights()["2026-10-31"]).toBe(4);
    });

    test("synced the old way at 1am: the new day's report doesn't count twice", () => {
        usual("2026-11-18", "2026-11-20");
        at("2026-11-21T01:00:00");
        oldSync();
        expect(nights()["2026-11-21"]).toBe(6);
        sync();
        expect(nights()).toEqual({ "2026-11-18": 16, "2026-11-19": 16, "2026-11-20": 16 });
    });

    test("IF Square doesn't have all the old sales anymore, the old reports stay", () => {
        usual("2026-11-10", "2026-11-20");
        at("2026-11-20T12:00:00");
        oldSync();
        const before = nights();
        orders = orders.filter((o) => o.closed_at! > "2026-11-19");      // that Square location was closed
        at("2026-11-21T12:00:00");
        sync();
        const after = nights();
        for (let d = "2026-11-10"; d <= "2026-11-18"; d = addDays(d, 1)) expect(after[d]).toBe(before[d]);
        expect(after["2026-11-20"]).toBe(16);
        const saved = snapshot(db);
        at("2026-11-21T12:30:00");
        sync();
        expect(diff(saved, snapshot(db))).toEqual([]);
    });

    test("items stay matched to their recipes, even one renamed since", () => {
        sell("2026-11-19T22:00:00", 2, "House Marg");
        sell("2026-11-19T22:00:00", 2, "Gift card");
        at("2026-11-20T12:00:00");
        db.recipes.push({ id: "r-marg", name: "House Marg" } as never);
        oldSync();
        db.recipes[0].name = "Agave Margarita";
        db.posLinks.push({ id: "p", posName: "gift card", recipeId: null, ignored: true });
        sync();
        expect(db.salesLines.map((l) => [l.itemName, l.recipeId])).toEqual([["House Marg", "r-marg"], ["Gift card", null]]);
    });
});

describe("more than one phone", () => {
    const copy = (d: Database): Database => structuredClone(d);
    // Everyone's changes reach the server, the last one winning row by row
    function merge(base: Database, phones: Database[]): Database {
        const rows = snapshot(base);
        for (const phone of phones) for (const c of diff(snapshot(base), snapshot(phone))) {
            if (c.data === null) rows.delete(c.kind + "/" + c.id);
            else rows.set(c.kind + "/" + c.id, JSON.stringify(c.data));
        }
        return fromSnapshot(rows);
    }

    test("two syncing at the same moment, during the switch, count each night once", () => {
        usual("2026-10-10", "2026-11-20");
        at("2026-10-24T12:00:00"); oldSync();
        at("2026-11-21T12:00:00"); oldSync();
        const base = copy(db);
        const phones = [1, 2].map(() => { Object.assign(db, copy(base)); sync(); return copy(db); });
        Object.assign(db, merge(base, phones));
        expect(nights()).toEqual((() => { Object.assign(db, copy(phones[0])); return nights(); })());
        Object.assign(db, merge(base, phones));
        expect(new Set(db.salesImports.map((i) => i.name)).size).toBe(db.salesImports.length);
    });

    test("copies made before this are cleaned up, for Toast too", () => {
        at("2026-11-21T12:00:00");
        for (const name of ["Square", "Toast"]) for (let n = 0; n < 2; n++) importSales(name + " 2026-11-20", "2026-11-20", "2026-11-20", [{ itemName: "Daiquiri", quantity: 16, revenue: 192 }]);
        usual("2026-11-20", "2026-11-20");
        sync();
        saveDays("toast", planSync("toast"), []);
        expect(db.salesImports.map((i) => i.name).sort()).toEqual(["Square 2026-11-20", "Toast 2026-11-20"]);
        expect(total()).toBe(32);
    });

    test("a phone on the older app adds a midnight day: the next sync puts it right", () => {
        usual("2026-11-16", "2026-11-22");
        at("2026-11-20T12:00:00"); sync();
        at("2026-11-21T12:00:00"); oldSync();
        at("2026-11-22T12:00:00"); oldSync();
        expect(nights()["2026-11-21"]).toBe(16);               // 6 of those are from the night before
        at("2026-11-23T12:00:00"); sync();
        for (const d of ["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"]) expect([d, nights()[d]]).toEqual([d, 16]);
        expect(total()).toBe(7 * 16);
    });
});

describe("the clocks changing", () => {
    test.each([["fall", "2026-10-28", "2026-11-04"], ["spring", "2026-03-11", "2026-03-18"]])("%s: every night is whole, even for 4:30am and 5:15am sales", (_name, from, to) => {
        for (let d = from; d < to; d = addDays(d, 1)) {
            sell(d + "T05:15:00", 1);
            sell(d + "T22:00:00", 10);
            sell(addDays(d, 1) + "T00:45:00", 6);
            sell(addDays(d, 1) + "T04:30:00", 2);
        }
        at(to + "T12:00:00");
        sync();
        expect(Object.values(nights())).toEqual(Array(7).fill(19));
    });
});

test("a file someone named like a register isn't mistaken for a day", () => {
    at("2026-11-21T12:00:00");
    importSales("Square sales.csv", "2026-11-20", "2026-11-20", [{ itemName: "Daiquiri", quantity: 5, revenue: 60 }]);
    sync();
    expect(db.salesImports.map((i) => i.name)).toEqual(["Square sales.csv"]);
    expect(planSync("square").start).toBe("2026-11-07");
});

test("60 made-up bars, synced at odd times on old and new phones: every recent night ends up exactly right", () => {
    let seed = 7;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let bar = 0; bar < 60; bar++) {
        orders = [];
        Object.assign(db, emptyData());
        const truth: Record<string, number> = {};
        const open = new Date("2026-10-01T05:00:00").getTime();
        for (let n = 0; n < 400; n++) {
            const time = new Date(open + random() * 55 * 86400000);
            const quantity = 1 + Math.floor(random() * 4);
            sell(time.toISOString(), quantity, ["Daiquiri", "Lager", "Spritz"][Math.floor(random() * 3)]);
            const night = dayOf(new Date(new Date(time).setHours(time.getHours() - 5)).toISOString());
            truth[night] = (truth[night] ?? 0) + quantity;
        }
        // Old app for a while, then a mix, then the new one
        const times = Array.from({ length: 14 }, () => new Date("2026-10-12T00:00:00").getTime() + random() * 43 * 86400000).sort();
        times.forEach((time, i) => {
            vi.setSystemTime(time);
            if (i < 7 || (i < 11 && random() < 0.4)) oldSync();
            else sync();
        });
        at("2026-11-27T12:00:00");
        sync();
        sync();
        const have = nights();
        for (let d = "2026-10-30"; d <= "2026-11-24"; d = addDays(d, 1)) expect([bar, d, have[d] ?? 0]).toEqual([bar, d, truth[d] ?? 0]);
        expect(new Set(db.salesImports.map((i) => i.name)).size).toBe(db.salesImports.length);
    }
});
