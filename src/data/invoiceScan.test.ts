// ===== invoiceScan.test.ts =====
// Checks matching a scanned invoice to the sample bar's vendors and products,
// remembering matches, and making new products from unmatched lines.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { invoiceTotal } from "./purchasing";
import { sampleData } from "./sampleData";
import {
    addUnmatchedAsProducts, buildDraft, createInvoiceFromDraft, draftTotals, createProductFromLine, guessFamily, matchLine,
    matchVendor, packOfLine, productName, setLineSupply, unsureLines, unitIsSupply, vendorDisplayName, words, type ScannedInvoice, type ScannedLine
} from "./invoiceScan";
import { currentPrice } from "./prices";
import { approveInvoice } from "./purchasing";
import { soundsLikeSupply } from "./library";

beforeEach(() => {
    Object.assign(db, sampleData());
});

function line(description: string, more: Partial<ScannedLine> = {}): ScannedLine {
    return {
        description, sku: "", quantity: 1, unit: "CS", packSize: "", unitPrice: 200, lineTotal: 200,
        kind: "item", warning: "", ...more
    };
}

describe("words", () => {
    test("turns sizes into ml so 1L and 1000ml compare equal", () => {
        expect(words("ISLAND WHITE RUM 1L")).toContain("1000ml");
        expect(words("Rum 1.0 LTR")).toContain("1000ml");
        expect(words("Tequila 750ML")).toContain("750ml");
    });
});

describe("vendor", () => {
    test("matches the printed name, ignoring filler words", () => {
        expect(matchVendor("SOUTHERN GLAZER'S WINE & SPIRITS OF TN, LLC")).toBe("v-sg");
        expect(matchVendor("RNDC Inc.")).toBe("v-rndc");
        expect(matchVendor("Valley Produce Co")).toBe("v-produce");
    });

    test("returns nothing for a vendor we don't have", () => {
        expect(matchVendor("Breakthru Beverage")).toBeNull();
    });
});

describe("lines", () => {
    test("suggests a product by name and size, and picks the case for a case line", () => {
        const match = matchLine(line("ISLAND WHITE RUM 12/1L"), "v-sg");
        expect(match).toEqual({ purchaseUnitId: "pu-rum-case", how: "suggested" });
    });

    test("picks the single bottle for a bottle line", () => {
        const match = matchLine(line("Island White Rum 1L", { unit: "BTL" }), "v-rndc");
        expect(match.purchaseUnitId).toBe("pu-rum-single");
    });

    test("matches by item code", () => {
        expect(matchLine(line("LKOUT VLY LGR 1/2BBL", { sku: "LVL-HALF" }), "v-sg").how).toBe("code");
    });

    test("leaves an unknown item unmatched", () => {
        expect(matchLine(line("BLUE CURACAO 12/1L"), "v-sg").how).toBe("none");
    });

    test("remembers a match for the next invoice from the same vendor", () => {
        // Too abbreviated to guess the first time
        const scan: ScannedInvoice = {
            vendorName: "Southern Glazer's", invoiceNumber: "A-1", invoiceDate: "2026-11-20",
            lines: [line("ISL WHT RUM", { sku: "88213" })], subtotal: 200, tax: 0, total: 200
        };
        const first = buildDraft(scan);
        expect(first.lines[0].how).toBe("none");
        first.lines[0].purchaseUnitId = "pu-rum-case";
        createInvoiceFromDraft(first);

        const second = buildDraft({ ...scan, invoiceNumber: "A-2" });
        expect(second.lines[0]).toMatchObject({ purchaseUnitId: "pu-rum-case", how: "remembered" });
    });
});

describe("split cases and empty lines", () => {
    test("a line with nothing shipped and nothing charged starts out skipped", () => {
        const draft = buildDraft({
            vendorName: "SG", invoiceNumber: "", invoiceDate: "", subtotal: null, tax: null, total: null,
            lines: [line("ISLAND WHITE RUM 12/1L", { quantity: 0, unitPrice: 215, lineTotal: 0 })]
        });
        expect(draft.lines[0].use).toBe("skip");
    });

    test("a quarter case goes on the invoice at the case price", () => {
        const draft = buildDraft({
            vendorName: "Southern Glazer's", invoiceNumber: "Q", invoiceDate: "2026-11-22", subtotal: 53.75, tax: 0, total: 53.75,
            lines: [line("ISLAND WHITE RUM 12/1L", { quantity: 0.25, bottles: 3, unitPrice: 215, lineTotal: 53.75 })]
        });
        expect(draft.lines[0]).toMatchObject({ purchaseUnitId: "pu-rum-case", use: "product" });
        const id = createInvoiceFromDraft(draft);
        expect(db.invoiceLines.filter((l) => l.invoiceId === id)).toEqual([expect.objectContaining({ quantity: 0.25, unitPrice: 215 })]);
    });
});

describe("creating the invoice", () => {
    test("adds matched lines and enters fees as charges", () => {
        const scan: ScannedInvoice = {
            vendorName: "SOUTHERN GLAZERS", invoiceNumber: "778812", invoiceDate: "2026-11-20",
            lines: [
                line("ISLAND WHITE RUM 12/1L", { quantity: 2, unitPrice: 215, lineTotal: 430 }),
                line("FUEL SURCHARGE", { kind: "fee", unitPrice: 4.5, lineTotal: 4.5, unit: "" })
            ],
            subtotal: 434.5, tax: 0, total: 434.5
        };
        const draft = buildDraft(scan);
        expect(draft.vendorId).toBe("v-sg");
        expect(draft.lines[1].use).toBe("charge");
        expect(draftTotals(draft)).toMatchObject({ products: 430, charges: 4.5, entered: 434.5, off: 0 });

        const id = createInvoiceFromDraft(draft);
        const invoice = db.invoices.find((i) => i.id === id)!;
        expect(invoice).toMatchObject({ vendorId: "v-sg", number: "778812", invoiceDate: "2026-11-20", status: "unreconciled" });
        const lines = db.invoiceLines.filter((l) => l.invoiceId === id);
        expect(lines).toEqual([expect.objectContaining({ purchaseUnitId: "pu-rum-case", quantity: 2, unitPrice: 215 })]);
        expect(db.invoiceCharges.filter((c) => c.invoiceId === id)).toEqual([expect.objectContaining({ description: "FUEL SURCHARGE", amount: 4.5 })]);
        expect(invoiceTotal(id)).toBe(434.5);
    });

    test("adds a new vendor when the printed one isn't on file", () => {
        const draft = buildDraft({
            vendorName: "Breakthru Beverage", invoiceNumber: "1", invoiceDate: "2026-11-20",
            lines: [], subtotal: 0, tax: 0, total: 0
        });
        const id = createInvoiceFromDraft(draft);
        const vendorId = db.invoices.find((i) => i.id === id)!.vendorId;
        expect(db.vendors.find((v) => v.id === vendorId)?.companyName).toBe("Breakthru Beverage");
    });
});

describe("new products from lines", () => {
    test("reads pack sizes off a line, its pack column and its unit column", () => {
        const read = (description: string, packSize = "", unit = "CS") => {
            const p = packOfLine(line(description, { packSize, unit }), false);
            return [p.unitsPer, p.size, p.unit, p.packaging, p.sure ? "" : "check"].join(" ").trim();
        };
        // Liquor and wine
        expect(read("BLUE CURACAO 12/1L")).toBe("12 1000 ml bottle");
        expect(read("CAB SAUV", "6/750ML")).toBe("6 750 ml bottle");
        for (const size of ["12X750ML", "12 x 750 ML", "12/750", "12/75CL"]) expect(read("TITOS VODKA", size)).toBe("12 750 ml bottle");
        for (const size of ["12PK", "12 PK", "12", "12/CS", "12/750"]) expect(read("TITOS VODKA 750ML", size)).toBe("12 750 ml bottle");
        expect(read("TITOS VODKA 1.75L/6")).toBe("6 1750 ml bottle");
        expect(read("TITOS VODKA 750ML", "", "BTL")).toBe("1 750 ml bottle");
        expect(read("TITOS VODKA", "12/750ML", "bottle")).toBe("1 750 ml bottle");       // the price is for one
        // Beer
        expect(read("BUD LIGHT BTL", "4/6/12 OZ")).toBe("24 12 fl oz bottle");
        expect(read("MODELO CAN", "2/12/12OZ")).toBe("24 12 fl oz can");
        expect(read("COORS LT 12OZ", "4/6")).toBe("24 12 fl oz can");
        expect(read("PBR 4/6PK 16 OZ CANS")).toBe("24 16 fl oz can");
        expect(read("HAZY IPA 1/2BBL", "", "EA")).toBe("1 15.5 gal keg");
        expect(read("PILS 1/4 BBL", "", "KEG")).toBe("1 7.75 gal keg");
        expect(read("IPA", "1/6BBL", "KEG")).toBe("1 5.17 gal keg");
        // Food
        expect(read("CHICKEN BREAST", "4/10 LB")).toBe("4 10 lb bag");
        expect(read("CHEDDAR 4/5#")).toBe("4 5 lb bag");
        expect(read("CHICKEN BREAST", "4/10 LB", "LB")).toBe("1 1 lb");                   // priced by the pound
        expect(read("FLOUR AP", "50 LB", "BAG")).toBe("1 50 lb bag");
        expect(read("SHRIMP 16/20 5/2 LB")).toBe("5 2 lb bag");
        expect(read("GROUND BEEF 80/20 10 LB")).toBe("1 10 lb bag");
        expect(read("BURGER PATTY", "40/6 OZ")).toBe("40 6 oz (wt) bag");
        expect(read("HEAVY CREAM", "12/1 QT")).toBe("12 1 quart carton");
        expect(read("MILK", "4/1 GAL")).toBe("4 1 gal jug");
        expect(read("ORANGE JUICE", "9/1/2 GAL")).toBe("9 0.5 gal jug");
        expect(read("FRYER OIL", "35 LB")).toBe("1 35 lb bag");
        expect(read("KETCHUP", "6/#10")).toBe("6 1 each can");
        expect(read("LIMES 200CT 40 LB")).toBe("200 1 each each");
        expect(read("EGGS", "15 DZ")).toBe("180 1 each each");
    });

    test("whatever is printed, a pack is always a real amount", () => {
        const bits = ["0", "1", "6", "12", "750", "1.75", "/", "X", " ", "-", "#", "ML", "L", "OZ", "LB", "CT", "PK", "DZ", "GAL", "BBL", "1/2", "KEG", "CS", "VODKA", "."];
        let seed = 7;
        const next = () => bits[(seed = (seed * 1103515245 + 12345) % 2147483648) % bits.length];
        for (let i = 0; i < 5000; i++) {
            const text = Array.from({ length: 7 }, next).join("");
            for (const unit of ["CS", "BTL", "EA", "LB", ""]) {
                const p = packOfLine(line(text, { packSize: i % 2 ? next() + next() + next() : "", unit }), false);
                expect(Number.isFinite(p.unitsPer * p.size) && p.unitsPer > 0 && p.size > 0, text + " | " + unit).toBe(true);
            }
        }
    });

    test("says when a size needs a look, instead of guessing", () => {
        const sure = (description: string, packSize: string, unit: string, supply = false) => packOfLine(line(description, { packSize, unit }), supply).sure;
        expect(sure("TITOS VODKA 750ML", "", "CS")).toBe(false);         // a case of how many?
        expect(sure("TITOS VODKA", "12/750ML", "EA")).toBe(false);       // one bottle, or one case?
        expect(sure("BUD LIGHT 12OZ 6PK", "", "CS")).toBe(false);        // one six-pack, or four?
        expect(sure("SHRIMP 16/20CT", "", "CS")).toBe(false);            // how big they are, not how many
        expect(sure("MYSTERY ITEM", "", "CS")).toBe(false);
        expect(sure("BEVERAGE NAPKINS", "", "CS", true)).toBe(true);     // a supply is counted as it comes
    });

    test("add all leaves the unsure ones, until someone types how they're packed", () => {
        const scan: ScannedInvoice = {
            vendorName: "Acme", invoiceNumber: "A-1", invoiceDate: "2026-11-20", subtotal: null, tax: null, total: null,
            lines: [line("PLUM BRANDY 12X750ML", { unitPrice: 240 }), line("PEAR BRANDY 750ML", { unitPrice: 240 })]
        };
        const first = addUnmatchedAsProducts(buildDraft(scan));
        expect(first.added).toBe(1);
        expect(unsureLines(first.draft)).toEqual([1]);
        expect(db.products.some((p) => p.name === "Pear Brandy")).toBe(false);
        first.draft.lines[1].pack = { unitsPer: 12, size: 750, unit: "ml", packaging: "bottle", sure: true };
        const second = addUnmatchedAsProducts(first.draft);
        expect(second.added).toBe(1);
        for (const l of second.draft.lines) {
            const unit = db.purchaseUnits.find((u) => u.id === l.purchaseUnitId)!;
            expect(currentPrice(unit.id) / unit.unitAmount).toBe(20);      // $20 a bottle, not $240
        }
    });

    test("guesses the family and tidies the name", () => {
        expect(guessFamily("BLUE CURACAO LIQUEUR 12/1L")).toBe("Spirits");
        expect(guessFamily("HAZY IPA 1/2BBL")).toBe("Beer");
        expect(guessFamily("NAPKINS")).toBe("Other");
        expect(productName(line("TITOS VODKA 12X750ML"))).toBe("Titos Vodka");
        expect(productName(line("CHEDDAR 4/5#"))).toBe("Cheddar");
        expect(productName(line("SHRIMP 16/20 5/2 LB"))).toBe("Shrimp 16/20");
        expect(productName(line("BUD LIGHT 4/6/12 OZ"))).toBe("Bud Light");
        expect(productName(line("HAZY IPA 1/2BBL"))).toBe("Hazy Ipa");
        expect(productName(line("BLUE CURACAO LIQUEUR 12/1L"))).toBe("Blue Curacao Liqueur");
        expect(productName(line("TITO'S HANDMADE VODKA 12/1L"))).toBe("Tito's Handmade Vodka");
        expect(guessFamily("CASAMIGOS BLANCO 6/750ML")).toBe("Spirits");
    });

    test("creates the product, bottle and case, with the price and item code", () => {
        const unitId = createProductFromLine(line("BLUE CURACAO LIQUEUR 12/1L", { sku: "55120", unitPrice: 96 }), "v-sg", false, "2026-11-10")!;
        const unit = db.purchaseUnits.find((u) => u.id === unitId)!;
        expect(unit).toMatchObject({ vendorId: "v-sg", unitAmount: 12, sku: "55120" });
        const format = db.formats.find((f) => f.id === unit.formatId)!;
        expect(format).toMatchObject({ unitSize: 1000, sizeUnit: "ml" });
        expect(db.products.find((p) => p.id === format.productId)?.name).toBe("Blue Curacao Liqueur");
    });
});

describe("filling in a new bar from an invoice", () => {
    test("tidies the printed vendor name", () => {
        expect(vendorDisplayName("SOUTHERN GLAZER'S WINE & SPIRITS OF TN, LLC")).toBe("Southern Glazer's Wine & Spirits of TN");
        expect(vendorDisplayName("Breakthru Beverage Inc.")).toBe("Breakthru Beverage");
        expect(vendorDisplayName("RNDC")).toBe("RNDC");
    });

    test("adds the vendor and every unmatched item in one go, then remembers them", () => {
        const scan: ScannedInvoice = {
            vendorName: "BREAKTHRU BEVERAGE TENNESSEE, LLC", invoiceNumber: "B-1", invoiceDate: "2026-11-20",
            lines: [
                line("BLUE CURACAO LIQUEUR 12/1L", { unitPrice: 96 }),
                line("HAZY IPA 1/2BBL", { unit: "EA", unitPrice: 185 }),
                line("DELIVERY FEE", { kind: "fee", unitPrice: 10 })
            ],
            subtotal: 291, tax: 0, total: 291
        };
        const before = db.products.length;
        const { draft, added } = addUnmatchedAsProducts(buildDraft(scan));
        expect(added).toBe(2);
        expect(db.products.length).toBe(before + 2);
        expect(db.vendors.find((v) => v.id === draft.vendorId)?.companyName).toBe("Breakthru Beverage Tennessee");
        expect(draft.lines[2].purchaseUnitId).toBeNull();

        createInvoiceFromDraft(draft);
        const again = buildDraft({ ...scan, invoiceNumber: "B-2" });
        expect(again.vendorId).toBe(draft.vendorId);
        expect(again.lines.slice(0, 2).map((l) => l.how)).toEqual(["remembered", "remembered"]);
        expect(db.vendors.filter((v) => v.companyName.startsWith("Breakthru"))).toHaveLength(1);
    });
});

describe("the same product, packed differently", () => {
    const CASE = { packSize: "12/750ML", unit: "CS", unitPrice: 240, lineTotal: 240 };
    const BOTTLE = { packSize: "12/750ML", unit: "BTL", unitPrice: 20, lineTotal: 20 };
    const scanned = (description: string, more: Partial<ScannedLine>, n: string): ScannedInvoice =>
        ({ vendorName: "Southern Glazer's", invoiceNumber: n, invoiceDate: "2026-11-2" + n, lines: [line(description, more)], subtotal: null, tax: null, total: null });
    // Scan, add what's new, create and approve
    const buy = (description: string, more: Partial<ScannedLine>, n: string) => {
        const start = buildDraft(scanned(description, more, n));
        const { draft } = addUnmatchedAsProducts(start);
        approveInvoice(createInvoiceFromDraft(draft));
        return start.lines[0];
    };
    const prices = (name: string) => {
        const ids = db.formats.filter((f) => db.products.find((p) => p.id === f.productId)?.name === name).map((f) => f.id);
        return db.purchaseUnits.filter((u) => ids.includes(u.formatId)).map((u) => [u.unitAmount, currentPrice(u.id)]);
    };

    test("a case, then one bottle, then a case again: each keeps its own price", () => {
        for (const sku of ["", "PB-1"]) {
            Object.assign(db, sampleData());
            buy("PLUM BRANDY", { ...CASE, sku }, "1");
            expect(buy("PLUM BRANDY", { ...BOTTLE, sku }, "2")).toMatchObject({ purchaseUnitId: null, knownAs: expect.any(String) });
            expect(prices("Plum Brandy")).toEqual([[12, 240], [1, 20]]);
            expect(buy("PLUM BRANDY", { ...CASE, sku }, "3").purchaseUnitId).not.toBeNull();       // it finds the case again
            expect(prices("Plum Brandy")).toEqual([[12, 240], [1, 20]]);
        }
    });

    test("the new way goes under the product it already is, whatever the invoice calls it", () => {
        db.products.push({ ...db.products[0], id: "p-mine", name: "House Plum", ingredientId: null });
        db.formats.push({ ...db.formats[0], id: "f-mine", productId: "p-mine", unitSize: 750, sizeUnit: "ml" });
        db.purchaseUnits.push({ id: "pu-mine", formatId: "f-mine", vendorId: "v-sg", name: "case", unitAmount: 12, sku: "PB-9" });
        buy("PLUM BRANDY", { ...BOTTLE, sku: "PB-9" }, "1");
        expect(db.products.some((p) => p.name === "Plum Brandy")).toBe(false);
        expect(prices("House Plum")).toEqual([[12, 0], [1, 20]]);
    });

    test("a pack the manager set by hand isn't questioned every week", () => {
        const { draft } = { draft: buildDraft(scanned("PLUM BRANDY", CASE, "1")) };
        draft.lines[0].pack = { unitsPer: 6, size: 750, unit: "ml", packaging: "bottle", sure: true };
        createInvoiceFromDraft(addUnmatchedAsProducts(draft).draft);
        expect(buildDraft(scanned("PLUM BRANDY", CASE, "2")).lines[0].how).toBe("remembered");
    });

    test("by the pound after by the case", () => {
        buy("CHICKEN BREAST", { packSize: "4/10 LB", unit: "CS", unitPrice: 100 }, "1");
        buy("CHICKEN BREAST", { packSize: "4/10 LB", unit: "LB", unitPrice: 2.49 }, "2");
        expect(prices("Chicken Breast")).toEqual([[4, 100], [1, 2.49]]);
    });

    test("a guess from the name doesn't decide where a new pack is filed", () => {
        // The sample bar buys Island White Rum by the liter
        const match = matchLine(line("ISLAND WHITE RUM", { packSize: "6/1.75L" }), "v-sg");
        expect(match).toMatchObject({ purchaseUnitId: null, how: "none" });
        expect(match.knownAs).toBeUndefined();
    });

    test("another vendor's item code is never taken for this one's", () => {
        db.vendors.push({ ...db.vendors[0], id: "v-other", companyName: "Other Vendor" });
        expect(matchLine(line("MYSTERY THING", { sku: "LVL-HALF" }), "v-other").how).toBe("none");
    });
});

describe("charges", () => {
    const base = { vendorName: "Southern Glazer's", invoiceNumber: "C-1", invoiceDate: "2026-11-22" };

    test("a 0-quantity line with a charge and no product becomes a charge, and is remembered as one", () => {
        const scan: ScannedInvoice = {
            ...base, subtotal: 455, tax: 32.5, total: 487.5,
            lines: [
                line("ISLAND WHITE RUM 12/1L", { quantity: 2, unitPrice: 215, lineTotal: 430 }),
                line("WINE LIST APP SUBSCRIPTION", { quantity: 1, unitPrice: 25, lineTotal: 25, zeroQuantity: true, warning: "Quantity read as 0" })
            ]
        };
        const draft = buildDraft(scan);
        expect(draft.lines[1]).toMatchObject({ use: "charge", purchaseUnitId: null });
        // Tax counts toward the total, and a hand-added credit too
        draft.extraCharges.push({ id: "x", description: "Credit for broken bottle", amount: -10 });
        expect(draftTotals(draft)).toMatchObject({ products: 430, charges: 15, tax: 32.5, entered: 477.5, target: 487.5, off: -10 });

        const id = createInvoiceFromDraft(draft);
        const charges = db.invoiceCharges.filter((c) => c.invoiceId === id).map((c) => [c.description, c.amount]);
        expect(charges).toEqual([["WINE LIST APP SUBSCRIPTION", 25], ["Credit for broken bottle", -10], ["Tax", 32.5]]);
        expect(invoiceTotal(id)).toBe(477.5);

        // Next month the subscription line is a charge without asking
        const next = buildDraft({ ...scan, invoiceNumber: "C-2" });
        expect(next.lines[1]).toMatchObject({ use: "charge", how: "remembered" });
    });
});

function invoice(lines: ScannedLine[]): ScannedInvoice {
    return { vendorName: "Southern Glazer's", invoiceNumber: "S-1", invoiceDate: "2026-11-20", lines, subtotal: null, tax: null, total: null };
}

describe("supplies", () => {
    test("the word list catches paper and cleaning, not drinks or food", () => {
        for (const name of ["BAR TOWELS 25 PK", "MOP HEAD 24OZ", "TOILET PAPER 96 ROLL", "BLACK STRAWS 8IN", "NITRILE GLOVES L", "CAN LINER 40X46"]) {
            expect(soundsLikeSupply(name), name).toBe(true);
        }
        for (const name of ["JOHNNIE WALKER BLACK LABEL 1L", "STRAWBERRY PUREE", "LIMES 200CT", "TITOS VODKA 1L", "FLOUR TORTILLAS 12IN", "PAPER PLANE GIN"]) {
            expect(soundsLikeSupply(name), name).toBe(false);
        }
    });

    test("Claude's mark or the word list makes an unmatched line a supply", () => {
        const draft = buildDraft(invoice([
            line("BAR TOWELS 25 PK", { unitPrice: 18, lineTotal: 18 }),
            line("WIDGET THING", { kind: "supply", unitPrice: 5, lineTotal: 5 }),
            line("ISLAND WHITE RUM 12/1L", { packSize: "12/1L" })
        ]));
        expect(draft.lines.map((l) => l.supply)).toEqual([true, true, false]);
    });

    test("a supply is never suggested as an ingredient's product", () => {
        // "TOWEL" shares no words with the bar's products, and a supply line must not land on a spirit
        const match = matchLine(line("RUM RAG TOWELS", { kind: "supply" }), "v-sg");
        const unit = db.purchaseUnits.find((u) => u.id === match.purchaseUnitId);
        expect(unit ? unitIsSupply(unit.id) : true).toBe(true);
    });

    test("a new supply gets a supply family and no ingredient", () => {
        const before = db.ingredients.length;
        const unitId = createProductFromLine(line("MOP HEAD 24OZ", { unitPrice: 9 }), "v-sg", true, "2026-11-10");
        expect(unitId).not.toBeNull();
        const product = db.products.find((p) => p.name === "Mop Head 24oz")!;
        expect(product.family).toBe("Cleaning & chemicals");
        expect(product.ingredientId).toBeNull();
        expect(db.ingredients.length).toBe(before);
    });

    test("totals split ingredients and supplies", () => {
        const draft = addUnmatchedAsProducts(buildDraft(invoice([
            line("BAR TOWELS 25 PK", { unitPrice: 18, lineTotal: 18 }),
            line("ISLAND WHITE RUM 12/1L", { packSize: "12/1L", unitPrice: 200, lineTotal: 200 })
        ]))).draft;
        const totals = draftTotals(draft);
        expect(totals.supplies).toBe(18);
        expect(totals.ingredients).toBe(200);
    });

    test("flipping a matched line changes the product, both ways", () => {
        const draft = buildDraft(invoice([line("ISLAND WHITE RUM 12/1L", { packSize: "12/1L" })]));
        const unitId = draft.lines[0].purchaseUnitId!;
        expect(unitId).toBeTruthy();
        const flipped = setLineSupply(draft, 0, true);
        expect(flipped.lines[0].supply).toBe(true);
        expect(unitIsSupply(unitId)).toBe(true);
        setLineSupply(flipped, 0, false);
        expect(unitIsSupply(unitId)).toBe(false);
        const product = db.products.find((p) => db.formats.some((f) => f.productId === p.id && db.purchaseUnits.some((u) => u.id === unitId && u.formatId === f.id)))!;
        expect(product.ingredientId).not.toBeNull();
    });
});
