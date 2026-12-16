// ===== sharedSizes.test.ts =====
// Two sizes or brands of the same thing: sales don't say which bottle was poured, so a perfect week
// must not look like one size was stolen, and a real loss must still show.

import { beforeEach, expect, test } from "vitest";
import { db, emptyData, showData } from "./storage";
import { varianceReport } from "./variance";

const bottle = (id: string, productId: string, unitSize: number, price: number) => {
    db.formats.push({ id, productId, unitSize, sizeUnit: "ml", packaging: "bottle", yieldPercent: 100, par: null, barcode: "" });
    db.purchaseUnits.push({ id: "u-" + id, formatId: id, vendorId: null, name: "single", unitAmount: 1, sku: "" });
    db.priceEntries.push({ id: "pr-" + id, purchaseUnitId: "u-" + id, amount: price, recordedAt: "2026-01-01" });
};
const product = (id: string, name: string) =>
    db.products.push({ id, ingredientId: "vodka", name, family: "Spirits", category: "", subcategory: "", producer: "", abv: 40, notes: "" });

// [opening, closing] bottles of each format
function count(stock: Record<string, [number, number]>) {
    for (const [formatId, [open, close]] of Object.entries(stock)) {
        db.countLines.push({ id: "o-" + formatId, countId: "o", areaId: null, formatId, cases: 0, units: open });
        db.countLines.push({ id: "c-" + formatId, countId: "c", areaId: null, formatId, cases: 0, units: close });
    }
}
function sell(drinks: number) {
    db.salesImports.push({ id: "s", name: "Week", startDate: "2026-02-05", endDate: "2026-02-05", importedAt: "2026-02-06" });
    db.salesLines.push({ id: "sl", importId: "s", itemName: "Soda", quantity: drinks, revenue: drinks * 10, recipeId: "r" });
}
const missing = () => {
    const report = varianceReport("o", "c")!;
    return { ...Object.fromEntries(report.rows.map((r) => [r.formatId, Math.round(r.variance * 100) / 100 + 0])), $: Math.round(report.varianceValue * 100) / 100 + 0, shared: report.shared };
};

beforeEach(() => {
    showData(emptyData());
    db.ingredients.push({ id: "vodka", name: "Vodka", housePurchaseUnitId: null, houseRecipeId: null });
    product("titos", "Tito's");
    bottle("750", "titos", 750, 20);
    bottle("1750", "titos", 1750, 35);       // cheaper by the ml, so costing picks this one
    db.recipes.push({ id: "r", name: "Soda", type: "Cocktail", menuPrice: 10, yieldAmount: 1, yieldUnit: "serving", laborWage: null, laborMinutes: null } as typeof db.recipes[number]);
    db.recipeLines.push({ id: "l", recipeId: "r", ingredientId: "vodka", subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null, amount: 50, unit: "ml", countWord: "", note: "" });
    for (const [id, day] of [["o", "2026-02-01"], ["c", "2026-02-08"]]) db.stockCounts.push({ id, name: id, countedAt: day, when: "close", status: "closed" } as typeof db.stockCounts[number]);
});

test("perfect pours out of the size that isn't the cheapest: nothing is missing", () => {
    count({ "750": [10, 3], "1750": [4, 4] });
    sell(105);      // 5,250 ml = seven 750s
    expect(missing()).toEqual({ "750": 0, "1750": 0, $: 0, shared: true });
});

test("perfect pours out of both sizes", () => {
    count({ "750": [10, 3], "1750": [4, 1] });
    sell(210);      // 10,500 ml = seven 750s and three 1.75s
    expect(missing()).toEqual({ "750": 0, "1750": 0, $: 0, shared: true });
});

test("a real loss still shows", () => {
    count({ "750": [10, 1], "1750": [4, 4] });
    sell(105);      // sold seven, nine are gone
    expect(missing()).toEqual({ "750": 2, "1750": 0, $: 40, shared: true });
});

test("a recipe pinned to one brand: the other brand can't cover for it", () => {
    product("goose", "Grey Goose");
    bottle("goose", "goose", 750, 30);
    db.recipeLines[0].choicePurchaseUnitId = "u-1750";
    count({ "750": [10, 3], "1750": [4, 4], goose: [5, 3] });
    sell(105);
    expect(missing()).toEqual({ "750": 0, "1750": 0, goose: 2, $: 60, shared: true });
});

test("no brand picked: either brand could have been poured", () => {
    product("goose", "Grey Goose");
    bottle("goose", "goose", 750, 30);
    count({ "750": [10, 5], "1750": [4, 4], goose: [5, 3] });
    sell(105);      // five of one and two of the other
    expect(missing()).toEqual({ "750": 0, "1750": 0, goose: 0, $: 0, shared: true });
});

test("a remade drink goes to the bottle that was open; a broken bottle stays that bottle", () => {
    count({ "750": [10, 1], "1750": [4, 4] });
    sell(105);
    db.wasteEntries.push({ id: "w1", date: "2026-02-04", kind: "product", formatId: "750", recipeId: null, quantity: 1, reason: "Broken", note: "" } as unknown as typeof db.wasteEntries[number]);
    db.wasteEntries.push({ id: "w2", date: "2026-02-04", kind: "recipe", formatId: null, recipeId: "r", quantity: 15, reason: "Remade", note: "" } as unknown as typeof db.wasteEntries[number]);
    expect(missing()).toEqual({ "750": 0, "1750": 0, $: 0, shared: true });
});

test("only one size in stock: exactly as before, with no note", () => {
    count({ "1750": [4, 1] });
    sell(105);
    expect(missing()).toEqual({ "1750": 0, $: 0, shared: false });
});

test("sold but nothing went down: it stays on the one costing uses", () => {
    count({ "750": [3, 3], "1750": [4, 4] });
    sell(35);
    expect(missing()).toEqual({ "750": 0, "1750": -1, $: -35, shared: false });
});
