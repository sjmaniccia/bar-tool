// ===== addOns.test.ts =====
// Register add-ons change what a drink used: a double is more rum, not missing rum.

import { beforeEach, describe, expect, test, vi } from "vitest";
import { addOnsSeen, answerAddOn, drinksLiquor, type AddOnAnswer } from "./addOns";
import { createCount, finishCount, setCount } from "./inventory";
import { planSync, saveDays } from "./registerDays";
import { sampleData } from "./sampleData";
import { db } from "./storage";
import { varianceReport, type ParsedSale } from "./variance";

const OZ = 29.5735;     // ml
const DAY = "2026-11-18";

// One night from Square, the answers given, then a count that Sunday
function night(rows: ParsedSale[], answers: Record<string, AddOnAnswer> = {}) {
    Object.assign(db, sampleData());
    db.salesImports = [];
    db.salesLines = [];
    for (const [name, answer] of Object.entries(answers)) answerAddOn(name, answer);
    vi.setSystemTime(new Date("2026-11-19T12:00:00"));
    saveDays("square", planSync("square"), [{ date: DAY, rows }]);
    vi.setSystemTime(new Date("2026-11-22T23:00:00"));
    const id = createCount();
    setCount(id, "a-dry", "f-rum", 0, 5);
    finishCount(id, "2026-11-22", "close");
    return varianceReport("c-1", id)!;
}
const used = (r: ReturnType<typeof night>, formatId: string) => r.rows.find((x) => x.formatId === formatId)?.theoretical ?? 0;

const MORE: AddOnAnswer = { action: "more", ingredientId: null, amount: null, unit: "fl oz" };
const DAIQUIRIS: ParsedSale = { itemName: "Daiquiri", quantity: 10, revenue: 140, addOns: { Double: 4, "Make it Tequila": 2, Float: 3, Rocks: 10 } };

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    return () => { vi.useRealTimers(); vi.restoreAllMocks(); };
});

describe("add-ons", () => {
    test("come in with their drink, and add no money", () => {
        const r = night([DAIQUIRIS]);
        expect(db.salesLines[0].addOns).toEqual(DAIQUIRIS.addOns);
        expect(r.sales).toBe(140);
    });

    test("unanswered, the drink counts as it is, and the report says which ones", () => {
        const r = night([DAIQUIRIS]);
        expect(used(r, "f-rum")).toBeCloseTo(20 * OZ / 1000);
        expect(r.unansweredAddOns).toEqual(["Double", "Float", "Make it Tequila", "Rocks"]);
    });

    test("each answer does its own thing", () => {
        const r = night([DAIQUIRIS], {
            double: MORE,
            "make it tequila": { action: "swap", ingredientId: "i-tequila", amount: null, unit: "" },
            float: { action: "adds", ingredientId: "i-orange", amount: 0.5, unit: "fl oz" },
            rocks: { action: "ignore", ingredientId: null, amount: null, unit: "" }
        });
        // 10 drinks × 2 oz, + 4 doubles × 2 oz, - 2 swapped × 2 oz
        expect(used(r, "f-rum")).toBeCloseTo(24 * OZ / 1000);
        expect(used(r, "f-tequila")).toBeCloseTo(4 * OZ / 750);
        expect(used(r, "f-orange")).toBeCloseTo(1.5 * OZ / 750);
        expect(r.unansweredAddOns).toEqual([]);
    });

    test("a double with an amount pours that amount", () => {
        const r = night([{ ...DAIQUIRIS, addOns: { Double: 4 } }], { Double: { ...MORE, amount: 1, unit: "fl oz" } });
        expect(used(r, "f-rum")).toBeCloseTo(24 * OZ / 1000);
    });

    test("the drink's liquor is its biggest pour of spirits", () => {
        Object.assign(db, sampleData());
        expect(drinksLiquor("r-margarita")?.ingredientId).toBe("i-tequila");
        expect(drinksLiquor("r-lager")).toBe(null);
    });

    test("a double on a beer is a problem to fix, not a guess", () => {
        const r = night([{ itemName: "Lager Pint", quantity: 5, revenue: 30, addOns: { Double: 1 } }], { Double: MORE });
        expect(r.noLiquor).toEqual([{ addOn: "Double", drink: "Lager Pint" }]);
        expect(r.problems).toEqual([]);
    });

    test("a swap or an add with no ingredient isn't an answer yet", () => {
        const r = night([DAIQUIRIS], { "Make it Tequila": { action: "swap", ingredientId: null, amount: null, unit: "" } });
        expect(r.unansweredAddOns).toContain("Make it Tequila");
    });

    test("the list for a report: the most used first, with the drinks they were on", () => {
        night([DAIQUIRIS, { itemName: "Margarita", quantity: 5, revenue: 60, addOns: { double: 1 } }], { Rocks: { action: "ignore", ingredientId: null, amount: null, unit: "" } });
        const seen = addOnsSeen(db.salesLines);
        expect(seen.map((s) => [s.name, s.count])).toEqual([["Rocks", 10], ["Double", 5], ["Float", 3], ["Make it Tequila", 2]]);
        expect(seen[1].drinks).toEqual(["Daiquiri", "Margarita"]);
    });
});
