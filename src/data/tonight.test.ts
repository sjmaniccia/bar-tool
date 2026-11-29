import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { addEightySix, bringBackIn, businessDay, canBringBack, eightySixed, heardBy, iHeard, markHeard, postNote, removeNote, setPinned, todaysNotes } from "./tonight";
import { db, emptyData, showData } from "./storage";
import { setMe } from "./me";

const MANAGER = "u-manager";
const JESS = "u-jess";
const DANI = "u-dani";

beforeEach(() => {
    showData(emptyData());
    setMe(MANAGER);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 16, 0));     // Nov 29, 4pm
});
afterEach(() => vi.useRealTimers());

describe("the business day", () => {
    test("turns over at 5am, not midnight", () => {
        expect(businessDay(new Date(2026, 10, 29, 23, 30))).toBe("2026-11-29");
        expect(businessDay(new Date(2026, 10, 30, 1, 15))).toBe("2026-11-29");
        expect(businessDay(new Date(2026, 10, 30, 5, 0))).toBe("2026-11-30");
    });
});

describe("pre-shift notes", () => {
    test("show today only, newest first, and blank ones aren't posted", () => {
        postNote("Private party at 8");
        vi.setSystemTime(new Date(2026, 10, 29, 16, 5));
        postNote("Wear black");
        expect(postNote("   ")).toBeNull();
        expect(todaysNotes().map((n) => n.text)).toEqual(["Wear black", "Private party at 8"]);
        // 1am is still tonight
        vi.setSystemTime(new Date(2026, 10, 30, 1, 0));
        expect(todaysNotes()).toHaveLength(2);
        // the next morning they're gone from the screen (still kept)
        vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
        expect(todaysNotes()).toEqual([]);
        expect(db.preshiftNotes).toHaveLength(2);
    });

    test("Heard! once per person; removing a note removes its heards", () => {
        const id = postNote("Batch Palomas by 7:30")!;
        setMe(JESS);
        markHeard("note:" + id);
        markHeard("note:" + id);
        setMe(DANI);
        expect(iHeard("note:" + id)).toBe(false);
        markHeard("note:" + id);
        expect(heardBy("note:" + id)).toEqual([JESS, DANI]);
        removeNote(id);
        expect(db.heard).toEqual([]);
    });
});

describe("the 86 list", () => {
    test("anyone can 86 something; the same thing twice is one entry", () => {
        setMe(JESS);
        addEightySix("Aperol");
        addEightySix(" aperol ");
        addEightySix("Fish tacos");
        expect(eightySixed().map((e) => e.name)).toEqual(["Aperol", "Fish tacos"]);
    });

    test("staff bring back only their own; managers bring back anything", () => {
        setMe(JESS);
        const aperol = addEightySix("Aperol")!;
        setMe(DANI);
        const tacos = addEightySix("Fish tacos")!;
        const item = (id: string) => db.eightySix.find((e) => e.id === id)!;
        expect(canBringBack(item(aperol), "staff", DANI)).toBe(false);
        expect(canBringBack(item(tacos), "staff", DANI)).toBe(true);
        expect(canBringBack(item(aperol), "manager", MANAGER)).toBe(true);
        bringBackIn(tacos);
        expect(eightySixed().map((e) => e.name)).toEqual(["Aperol"]);
        expect(item(tacos).backBy).toBe(DANI);
    });

    test("tomorrow it's off the list, unless a manager pinned it", () => {
        const aperol = addEightySix("Aperol")!;
        addEightySix("Blood orange");
        setPinned(aperol, true);
        vi.setSystemTime(new Date(2026, 10, 30, 12, 0));
        expect(eightySixed().map((e) => e.name)).toEqual(["Aperol"]);
        // 86'ing it again while it's pinned doesn't make a second one
        addEightySix("Aperol");
        expect(eightySixed()).toHaveLength(1);
    });
});
