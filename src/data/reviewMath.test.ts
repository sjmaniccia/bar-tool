// ===== reviewMath.test.ts =====
// The math bugs found in the review before the first release: add-ons, event orders,
// invoice prices, scanned waste, voice counts and alerts. One test for each.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key)
});

import { db, emptyData, replaceAll } from "./storage";
import { sampleData } from "./sampleData";
import { addOnUsage } from "./addOns";
import { emptyUsage } from "./usage";
import { eventMath } from "./events";
import { linePrice } from "./purchasing";
import { productQuantity } from "./wasteScan";
import { forgetLearnedHere, learnName, understand } from "./voiceCount";
import { priceChanges, recipesOverTarget } from "./alerts";
import type { EventPlan, Recipe, RecipeLine } from "./types";

const base = sampleData();
const recipe = (id: string, more: Partial<Recipe>): Recipe => ({ ...base.recipes[0], id, name: id, type: "Cocktail", yieldAmount: 1, yieldUnit: "serving", servingAmount: undefined, servingUnit: undefined, menuPrice: 10, archived: false, producesIngredientId: null, ...more });
const line = (id: string, recipeId: string, more: Partial<RecipeLine>): RecipeLine => ({
    id, recipeId, ingredientId: "whiskey", subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null, amount: 2, unit: "fl oz", countWord: "", note: "", ...more
});
const event = (recipeId: string, guests: number): EventPlan => ({ id: "e", name: "Party", date: "2026-12-31", guests, hours: 1, perGuest: 1, drinks: [{ recipeId, share: 1 }], notes: "", shared: false } as unknown as EventPlan);

// Whiskey in a 1 L bottle, by the case of 12, from two brands
beforeEach(() => {
    kept.clear();
    const data = emptyData();
    data.ingredients = [{ id: "whiskey", name: "Whiskey", housePurchaseUnitId: null, houseRecipeId: null }];
    for (const [brand, price] of [["Well", 120], ["Fancy", 480]] as const) {
        data.products.push({ ...base.products[0], id: brand, name: brand + " Whiskey", ingredientId: "whiskey" });
        data.formats.push({ ...base.formats[0], id: "f-" + brand, productId: brand, unitSize: 1, sizeUnit: "L", packaging: "bottle", yieldPercent: 100, barcode: "" });
        data.purchaseUnits.push({ id: "u-" + brand, formatId: "f-" + brand, vendorId: null, name: "case", unitAmount: 12, sku: "" });
        data.priceEntries.push({ id: "e-" + brand, purchaseUnitId: "u-" + brand, amount: price, recordedAt: "2026-11-01T17:00:00Z", unitAmount: 12 });
    }
    data.recipes = [recipe("Neat", {})];
    data.recipeLines = [line("neat", "Neat", {})];
    replaceAll(data);
});
afterEach(() => { vi.useRealTimers(); });

const OZ_IN_L = 1000 / 29.5735;

describe("add-ons on a batch", () => {
    test("an amount someone typed is per drink, not per batch", () => {
        db.recipes.push(recipe("Keg", { yieldAmount: 40 }));
        db.recipeLines.push(line("k", "Keg", { amount: 80 }));
        db.addOns = [
            { id: "add a shot", posName: "add a shot", action: "adds", ingredientId: "whiskey", amount: 1.5, unit: "fl oz" },
            { id: "stiff", posName: "stiff", action: "more", ingredientId: null, amount: 1, unit: "fl oz" },
            { id: "double", posName: "double", action: "more", ingredientId: null, amount: null, unit: "fl oz" }
        ];
        const used = (name: string) => {
            const into = emptyUsage();
            expect(addOnUsage(db.recipes[1], name, 80, into)).toBe("done");
            return [...into.units.values()].reduce((a, b) => a + b, 0) * OZ_IN_L;
        };
        expect(used("add a shot")).toBeCloseTo(120, 1);
        expect(used("stiff")).toBeCloseTo(80, 1);
        expect(used("double")).toBeCloseTo(160, 1);     // the drink's own pour: 80 oz a batch, 2 batches
    });
});

describe("event orders", () => {
    test("a batch nobody gave a serving size is left out, and named", () => {
        db.recipes.push(recipe("Punch", { yieldAmount: 128, yieldUnit: "fl oz" }));
        db.recipeLines.push(line("p", "Punch", { amount: 64 }));
        const math = eventMath(event("Punch", 150));
        expect(math.noServing).toEqual(["Punch"]);
        expect(math.order).toEqual([]);
        expect(math.cost).toBe(0);
    });

    test("it buys the brand picked on the recipe, ELSE the cheapest", () => {
        expect(eventMath(event("Neat", 100)).order).toMatchObject([{ name: "Well Whiskey", buy: "6 × 1 L bottle" }]);
        db.recipeLines[0].choicePurchaseUnitId = "u-Fancy";
        expect(eventMath(event("Neat", 100)).order).toMatchObject([{ name: "Fancy Whiskey" }]);
    });

    test("a prep picked on the line goes on the batch list, not the shopping list", () => {
        db.recipes.push(recipe("Infusion", { type: "Prep", yieldAmount: 32, yieldUnit: "fl oz" }));
        db.recipeLines[0].choiceRecipeId = "Infusion";
        const math = eventMath(event("Neat", 10));
        expect(math.prep).toMatchObject([{ name: "Infusion", amount: "20 fl oz" }]);
        expect(math.order).toEqual([]);
    });

    test("only the usable part of a bottle counts", () => {
        db.formats[0].yieldPercent = 50;
        db.recipeLines[0].choicePurchaseUnitId = "u-Well";
        expect(eventMath(event("Neat", 100)).order[0].buy).toBe("12 × 1 L bottle");
    });
});

test("receiving an order doesn't let an older invoice undo a typed price", () => {
    vi.useFakeTimers({ now: new Date("2026-11-21T18:00:00Z") });
    db.priceEntries.push({ id: "typed", purchaseUnitId: "u-Well", amount: 240, recordedAt: "2026-11-20T18:00:00Z", unitAmount: 12 });
    const invoice = (id: string, invoiceDate: string, status: "approved" | "unreconciled", unitPrice: number) => {
        db.invoices.push({ id, vendorId: "v", orderId: null, number: "", invoiceDate, status, note: "" });
        db.invoiceLines.push({ id: "l-" + id, invoiceId: id, purchaseUnitId: "u-Well", quantity: 1, unitPrice });
        return db.invoiceLines.at(-1)!;
    };
    invoice("first", "2026-11-10", "approved", 120);
    const older = invoice("older", "2026-11-18", "unreconciled", 220);
    expect(linePrice(older)).toBe("old");
    invoice("received", "2026-11-20", "unreconciled", 240);
    expect(linePrice(older)).toBe("old");
});

test("scanned waste reads cases, liters and gallons", () => {
    const quantity = (n: number, unit: string) => productQuantity({ quantity: n, unit } as Parameters<typeof productQuantity>[0], "f-Well");
    expect(quantity(2, "case")).toBe(24);
    expect(quantity(2, "Cases")).toBe(24);
    expect(quantity(1, "liter")).toBe(1);
    expect(quantity(1, "gallon")).toBeCloseTo(3.785, 2);
    expect(quantity(500, "ml")).toBe(0.5);
    expect(quantity(3, "bottle")).toBe(3);
    db.formats[0].sizeUnit = "lb";
    expect(quantity(8, "oz")).toBe(0.5);
});

describe("counting out loud", () => {
    test("two thirds is 0.67", () => {
        expect(JSON.stringify(understand(["Fancy Whiskey two thirds"]))).toContain('"units":0.67');
        expect(JSON.stringify(understand(["Fancy Whiskey a third"]))).toContain('"units":0.33');
        expect(JSON.stringify(understand(["Fancy Whiskey three quarters"]))).toContain('"units":0.75');
    });

    test("a staff pick stays on their phone and works next time", () => {
        const before = JSON.stringify(db.formats);
        learnName("f-Fancy", "whiskey", true);
        expect(JSON.stringify(db.formats)).toBe(before);
        const formats = () => JSON.stringify(understand(["whiskey 2"])).match(/f-\w+/g);
        expect(formats()).toEqual(["f-Fancy"]);
        learnName("f-Well", "whiskey", true);       // the newest pick is right
        expect(formats()).toEqual(["f-Well"]);
        forgetLearnedHere();
        expect(new Set(formats())).toEqual(new Set(["f-Fancy", "f-Well"]));
    });
});

describe("alerts", () => {
    test("a price typed in the evening shows that night, dated that day", () => {
        const evening = new Date(2026, 11, 21, 23, 30);
        vi.useFakeTimers({ now: evening });
        db.priceEntries.push({ id: "up", purchaseUnitId: "u-Well", amount: 150, recordedAt: evening.toISOString(), unitAmount: 12 });
        expect(priceChanges("2026-12-21").map((c) => c.on)).toEqual(["2026-12-21"]);
    });

    test("and one typed after midnight shows before the night is over", () => {
        const late = new Date(2026, 11, 22, 1, 0);
        vi.useFakeTimers({ now: late });
        db.priceEntries.push({ id: "up", purchaseUnitId: "u-Well", amount: 150, recordedAt: late.toISOString(), unitAmount: 12 });
        expect(priceChanges("2026-12-21")).toHaveLength(1);
    });

    test("archived drinks aren't over target", () => {
        db.recipes[0].menuPrice = 0.5;
        expect(recipesOverTarget()).toHaveLength(1);
        db.recipes[0].archived = true;
        expect(recipesOverTarget()).toEqual([]);
    });
});
