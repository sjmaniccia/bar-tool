// ===== batch3.test.ts =====
// Checks server training (selling), the accounting export, and sending recipes between places.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { setMe } from "./me";
import { findById } from "./utils";
import { cardOf, sellCards, sellParts, setPairs } from "./selling";
import { accountingCsv, billLines, defaultSettings, invoicesToExport, kindsOn, markExported, usDate } from "./accounting";
import { planCopy } from "./placeCopy";
import { placeNumbers } from "./placeCompare";
import { parseCsv } from "./csv";

beforeEach(() => {
    Object.assign(db, sampleData());
    setMe("u-marco");
});

describe("selling", () => {
    test("everything sold is in the deck; preps aren't; ones with a line come first", () => {
        findById(db.recipes, "r-margarita")!.sellLine = "Bright, tart, a little salty.";
        const deck = sellCards(null, false);
        expect(deck.map((c) => c.id)).not.toContain("r-syrup");
        expect(deck[0].id).toBe("r-margarita");
        expect(deck.map((c) => c.id)).toContain("r-lager");
    });

    test("pairings go both ways, and taking one off removes it from both", () => {
        setPairs("r-daiquiri", ["r-lager"]);
        expect(findById(db.recipes, "r-lager")!.pairsWith).toEqual(["r-daiquiri"]);
        expect(cardOf(findById(db.recipes, "r-daiquiri")!, false).pairs.map((p) => p.name)).toEqual(["Lager Pint"]);
        expect(sellParts(cardOf(findById(db.recipes, "r-daiquiri")!, false))).toContain("pairing");
        setPairs("r-daiquiri", []);
        expect(findById(db.recipes, "r-lager")!.pairsWith).toEqual([]);
    });

    test("staff don't see pairings with drinks hidden from them", () => {
        setPairs("r-daiquiri", ["r-margarita"]);
        findById(db.recipes, "r-margarita")!.staffCanSee = false;
        expect(cardOf(findById(db.recipes, "r-daiquiri")!, true).pairs).toEqual([]);
    });
});

describe("accounting export", () => {
    function approvedInvoice() {
        db.invoices.push({ id: "inv-x", vendorId: db.vendors[0].id, orderId: null, number: "", invoiceDate: "2026-11-10", status: "approved", note: "" });
        db.invoiceLines.push({ id: "il-1", invoiceId: "inv-x", purchaseUnitId: "pu-rum-case", quantity: 2, unitPrice: 210 });
        db.invoiceLines.push({ id: "il-2", invoiceId: "inv-x", purchaseUnitId: "pu-tequila", quantity: 1, unitPrice: 300 });
        db.invoiceLines.push({ id: "il-3", invoiceId: "inv-x", purchaseUnitId: "pu-lime", quantity: 1, unitPrice: 40 });
        db.invoiceCharges.push({ id: "ic-1", invoiceId: "inv-x", description: "Delivery", amount: 15 });
    }

    test("one line per kind of product plus each charge, with the accounts picked", () => {
        approvedInvoice();
        const invoices = invoicesToExport("2026-11-01", "2026-11-30", true).filter((i) => i.id === "inv-x");
        expect(kindsOn(invoices)[0]).toBe("Produce");
        const settings = { ...defaultSettings("quickbooks"), accounts: { Spirits: "Liquor Cost" } };
        const lines = billLines(invoices, "quickbooks", settings);
        const spirits = lines.find((l) => l.description.startsWith("Spirits"))!;
        expect(spirits.amount).toBe(720);
        expect(spirits.account).toBe("Liquor Cost");
        expect(spirits.description).toBe("Spirits (2 items)");
        expect(lines.find((l) => l.description === "Delivery")!.account).toBe("Cost of Goods Sold");
        expect(lines.every((l) => l.number.startsWith("AGV-20261110-"))).toBe(true);  // no number on the paper
        const rows = parseCsv(accountingCsv(lines, "quickbooks", settings));
        expect(rows[0]).toEqual(["Bill No.", "Supplier", "Bill Date", "Due Date", "Account", "Line Description", "Line Amount"]);
        expect(rows[1][2]).toBe("11/10/2026");
    });

    test("Xero gets its own columns, and exported invoices aren't sent twice", () => {
        approvedInvoice();
        const invoices = invoicesToExport("2026-11-10", "2026-11-10", true);
        const rows = parseCsv(accountingCsv(billLines(invoices, "xero", defaultSettings("xero")), "xero", defaultSettings("xero")));
        expect(rows[0][0]).toBe("*ContactName");
        expect(rows[1][7]).toBe("310");
        expect(rows[1][8]).toBe("Tax Exempt");
        markExported(invoices);
        expect(invoicesToExport("2026-11-10", "2026-11-10", true)).toEqual([]);
        expect(invoicesToExport("2026-11-10", "2026-11-10", false).length).toBe(invoices.length);
        expect(usDate("2026-01-05")).toBe("01/05/2026");
    });
});

describe("sending recipes between places", () => {
    function emptyPlace() {
        const there = sampleData();
        for (const key of Object.keys(there) as (keyof typeof there)[]) (there[key] as unknown[]) = [];
        return there;
    }

    test("a new place gets the drink, the house preps it needs, and the missing ingredients", () => {
        const plan = planCopy(db, "r-daiquiri", emptyPlace(), "place-a", "u-marco");
        expect(plan.added).toContain("Daiquiri");
        expect(plan.updated).toEqual([]);
        const recipes = plan.changes.filter((c) => c.kind === "recipes").map((c) => c.data!.name);
        expect(recipes).toContain("Daiquiri");
        expect(plan.newIngredients).toContain("White rum");
        // Every line points at something that's being sent
        const sentIds = new Set(plan.changes.map((c) => c.id));
        for (const line of plan.changes.filter((c) => c.kind === "recipeLines")) {
            const d = line.data as { ingredientId: string | null; subRecipeId: string | null; choicePurchaseUnitId: string | null };
            if (d.ingredientId) expect(sentIds.has(d.ingredientId)).toBe(true);
            if (d.subRecipeId) expect(sentIds.has(d.subRecipeId)).toBe(true);
            expect(d.choicePurchaseUnitId).toBeNull();
        }
    });

    test("sending again updates it there, keeping that place's price and spec stamp", () => {
        const there = sampleData();
        const theirs = findById(there.recipes, "r-daiquiri")!;
        theirs.menuPrice = 14;
        theirs.specStamp = { key: "old", previous: "", changedAt: "" };
        const plan = planCopy(db, "r-daiquiri", there, "place-a", "u-marco");
        expect(plan.updated).toContain("Daiquiri");
        const sent = plan.changes.find((c) => c.kind === "recipes" && c.id === "r-daiquiri")!.data!;
        expect(sent.menuPrice).toBe(14);
        expect((sent.specStamp as { key: string }).key).toBe("old");
        expect(sent.copiedFrom).toEqual({ placeId: "place-a", recipeId: "r-daiquiri" });
        // Its old lines are removed there, and ingredients it already has aren't added again
        expect(plan.changes.some((c) => c.kind === "recipeLines" && c.data === null)).toBe(true);
        expect(plan.newIngredients).toEqual([]);
    });
});

describe("comparing places", () => {
    test("numbers come from the place asked about, and this place's data is put back", () => {
        const other = sampleData();
        other.wasteEntries = [];
        other.recipes = other.recipes.slice(0, 2);
        const before = db.recipes.length;
        const n = placeNumbers(other, "2026-11-16");
        expect(n.recipes).toBe(2);
        expect(n.wasted).toBe(0);
        expect(db.recipes.length).toBe(before);
        expect(placeNumbers(db, "2026-11-16").wasted).toBeGreaterThan(0);
    });
});
