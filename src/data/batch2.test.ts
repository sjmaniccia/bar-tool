// ===== batch2.test.ts =====
// Checks price-change alerts, menu engineering, the prep list and the full-screen recipe helpers.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { setMe } from "./me";
import { addPrice, currentPrice, withPrices } from "./prices";
import { priceChanges, roundPrice } from "./alerts";
import { summarize } from "./costing";
import { engineeredTypes, menuEngineering } from "./menuEngineering";
import { batchesFor, prepRows, prepState, setOnHand, toggleMade } from "./prep";
import { batchChoices, clock, scaled, stepsOf, timerOf, timesLabel } from "./cook";
import { findById } from "./utils";

beforeEach(() => {
    Object.assign(db, sampleData());
    setMe("u-marco");
});

describe("price changes", () => {
    test("pretend prices are only in force while costing", () => {
        expect(withPrices(new Map([["pu-rum-case", 999]]), () => currentPrice("pu-rum-case"))).toBe(999);
        expect(currentPrice("pu-rum-case")).toBe(210);
    });

    test("a new invoice price shows what it did to the drinks that use it", () => {
        const daiquiri = findById(db.recipes, "r-daiquiri")!;
        const before = summarize(daiquiri).ingredientCost;
        addPrice("pu-rum-case", 252, "2026-11-20T15:00:00Z");     // +20%
        const changes = priceChanges("2026-11-29");
        const rum = changes.find((c) => c.purchaseUnitId === "pu-rum-case")!;
        expect(rum.before).toBe(210);
        expect(rum.after).toBe(252);
        expect(rum.change).toBeCloseTo(0.2);
        expect(rum.on).toBe("2026-11-20");
        const hit = rum.recipes.find((r) => r.recipe.id === "r-daiquiri")!;
        expect(hit.before).toBeCloseTo(before);
        expect(hit.after).toBeGreaterThan(hit.before);
        expect(hit.suggested * 0.2).toBeGreaterThanOrEqual(hit.after);   // the new price meets the 20% target
    });

    test("old changes and unchanged prices aren't alerts", () => {
        addPrice("pu-rum-case", 252, "2026-09-01");
        addPrice("pu-lime", 40, "2027-01-10");           // same price again
        expect(priceChanges("2027-01-15")).toEqual([]);  // (the sample's Nov 1 rum change is out of the window)
    });

    test("menu prices round up to the half dollar", () => {
        expect(roundPrice(12.1)).toBe(12.5);
        expect(roundPrice(12.5)).toBe(12.5);
        expect(roundPrice(12.51)).toBe(13);
    });
});

describe("menu engineering", () => {
    test("sorts sold items into stars, plowhorses, puzzles and dogs", () => {
        // Sample week: Daiquiri 200 @ $11, Margarita 230 @ $12. Add a slow, pricey one.
        db.salesLines.push({ id: "sl-x", importId: "s-1", itemName: "Daiquiri (frozen)", quantity: 10, revenue: 200, recipeId: "r-daiquiri" });
        const m = menuEngineering("Cocktail", "2026-11-20");
        expect(m.items.map((i) => i.recipe.id)).toEqual(["r-margarita", "r-daiquiri"]);
        expect(m.totalSold).toBe(440);
        expect(m.popularLine).toBeCloseTo(0.35);
        expect(m.unmatched).toBe(2);        // the lager and gift card aren't matched in the sample
        for (const item of m.items) {
            expect(item.margin).toBeCloseTo(item.price - item.cost);
            expect(["star", "plowhorse", "puzzle", "dog"]).toContain(item.quadrant);
        }
        // Both are popular (over 35% of sales); the one earning more per sale is the star
        const [first, second] = [...m.items].sort((a, b) => b.margin - a.margin);
        expect(first.quadrant).toBe("star");
        expect(second.quadrant).toBe("plowhorse");
    });

    test("only reports inside the window count, and types come most-sold first", () => {
        expect(menuEngineering("Cocktail", "2027-03-01").items).toEqual([]);
        expect(engineeredTypes("2026-11-20")).toEqual(["Cocktail"]);
    });
});

describe("prep list", () => {
    test("batches round up to the half batch", () => {
        expect(batchesFor(0, 8)).toBe(0);
        expect(batchesFor(8, 8)).toBe(1);
        expect(batchesFor(9, 8)).toBe(1.5);
        expect(batchesFor(3, 8)).toBe(0.5);
    });

    test("par minus on hand, and recipes without a par stay off the list", () => {
        findById(db.recipes, "r-syrup")!.prepPar = 32;      // yields 32? check by ratio below
        const syrup = findById(db.recipes, "r-syrup")!;
        const rows = prepRows({ day: "2026-11-29", onHand: { "r-syrup": syrup.yieldAmount * 0.25 }, done: [] });
        expect(rows.map((r) => r.recipe.id)).toEqual(["r-syrup"]);
        expect(rows[0].need).toBeCloseTo(32 - syrup.yieldAmount * 0.25);
        expect(rows[0].batches).toBe(batchesFor(rows[0].need, syrup.yieldAmount));
        const none = prepRows({ day: "2026-11-29", onHand: { "r-syrup": 40 }, done: [] });
        expect(none[0].batches).toBe(0);
    });
});

describe("shared prep", () => {
    test("checks and made ticks are rows for today, one per recipe, that every device sees", () => {
        setOnHand("2026-11-29", "r-syrup", 10);
        setOnHand("2026-11-29", "r-syrup", 12);     // same row, changed
        toggleMade("2026-11-29", "r-syrup");
        setOnHand("2026-11-28", "r-limejuice", 4);  // yesterday doesn't count today
        expect(db.prepCounts.filter((r) => r.day === "2026-11-29")).toHaveLength(1);
        expect(prepState("2026-11-29")).toEqual({ day: "2026-11-29", onHand: { "r-syrup": 12 }, done: ["r-syrup"] });
        expect(db.prepCounts[0].by).toBe("u-marco");
        toggleMade("2026-11-29", "r-syrup");
        expect(prepState("2026-11-29").done).toEqual([]);
    });
});

describe("full-screen recipe", () => {
    test("directions become steps", () => {
        expect(stepsOf("1. Heat the water.\n2. Add sugar and stir 2 minutes.\n\n3. Cool.")).toEqual(["Heat the water.", "Add sugar and stir 2 minutes.", "Cool."]);
        expect(stepsOf("Shake hard. Double strain into a coupe. Garnish with lime.")).toEqual(["Shake hard.", "Double strain into a coupe.", "Garnish with lime."]);
        expect(stepsOf("")).toEqual([]);
    });

    test("times in a step become timers", () => {
        expect(timerOf("Simmer 10 minutes")).toBe(600);
        expect(timerOf("rest 1½ hours")).toBe(5400);
        expect(timerOf("Steep 5-7 min")).toBe(420);
        expect(timerOf("Shake for 12 seconds")).toBe(12);
        expect(timerOf("Add 2 oz rum")).toBeNull();
        expect(clock(600)).toBe("10:00");
        expect(clock(3725)).toBe("1:02:05");
    });

    test("scaling keeps amounts measurable", () => {
        expect(scaled(0.75, 2, "fl oz")).toBe(1.5);
        expect(scaled(0.75, 3, "fl oz")).toBe(2.25);
        expect(scaled(3, 0.5, "each")).toBe(1.5);
        expect(scaled(1, 0.5, "each")).toBe(0.5);
        expect(scaled(16, 1.5, "cup")).toBe(24);
        expect(batchChoices(1.5)).toEqual([0.5, 1, 1.5, 2, 3]);
        expect(timesLabel(1.5)).toBe("1½×");
        expect(timesLabel(0.5)).toBe("½×");
    });
});
