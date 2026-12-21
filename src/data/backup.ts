// ===== backup.ts =====
// Getting data in and out of Agave:
//     BACKUP      the whole database as one .json file, and restoring it
//     EXPORTS     CSV files a spreadsheet or accountant can open
//     IMPORT      a products spreadsheet -> products, formats, purchase units and prices
//
// Why: the data lives in this browser only (until Step 6 adds a server),
// so a backup file is the safety net, and CSVs are the way out to Excel / QuickBooks.

import { db, commit, loadData, replaceAll } from "./storage";
import { findById, makeId, now, parseAmount, today } from "./utils";
import { me } from "./me";
import { bottleWithBarcode } from "./barcodes";
import { keepSizes } from "./packSizes";
import { addPrice, currentPrice } from "./prices";
import { summarize } from "./costing";
import { FAMILIES, isSupplyFamily, shownBuy } from "./library";
import { countTotals, formatLabel } from "./inventory";
import { getOrCreateIngredient } from "./actions";
import { parseMoney, findColumn, toCsv } from "./csv";
import { familyOf, YIELD_UNITS } from "./units";
import type { Database, Format, Product, PurchaseUnit } from "./types";
import { t } from "../language";


// ===== Backup and restore =====

const BACKUP_APP = "agave";

// Everything, as pretty JSON with a small header saying what it is
export function backupJson(): string {
    return JSON.stringify({ app: BACKUP_APP, savedAt: now(), data: db }, null, 2);
}

export function backupFileName(): string {
    return "agave-backup-" + today() + ".json";
}

// What's in a backup file, so the person can check before replacing everything
export interface BackupPreview {
    data: Database;
    savedAt: string | null;
    counts: { label: string; count: number }[];
}

// Read a backup file
//     IF it isn't JSON, or has no tables we know, return an error message
//     ELSE run it through the same upgrades as a normal load (old backups still work)
export function readBackup(text: string): BackupPreview | string {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return t("That file isn't an Agave backup (it isn't JSON).");
    }
    // A backup has { app, savedAt, data }; a raw save is just the tables
    const wrapped = typeof parsed === "object" && parsed !== null && "data" in parsed;
    const tables = wrapped ? (parsed as { data: unknown }).data : parsed;
    if (typeof tables !== "object" || tables === null || !Array.isArray((tables as Record<string, unknown>).recipes)) {
        return t("That file doesn't look like an Agave backup (no recipes table).");
    }
    const data = loadData(JSON.stringify(tables));
    const savedAt = wrapped ? String((parsed as { savedAt?: string }).savedAt ?? "") || null : null;
    return {
        data,
        savedAt,
        counts: [
            { label: "recipes", count: data.recipes.length },
            { label: "products", count: data.products.length },
            { label: "vendors", count: data.vendors.length },
            { label: "stock counts", count: data.stockCounts.length },
            { label: "invoices", count: data.invoices.length },
            { label: "sales reports", count: data.salesImports.length }
        ]
    };
}

// Put it all back, EXCEPT
//     other people's training and "Heard!"s: only they can change those (the server refuses), so
//         they stay as they are now
//     what this location is for: a backup of My recipes can't turn a bar into a personal book
export function restoreBackup(preview: BackupPreview) {
    const data = { ...preview.data };
    if (me() !== "") {
        const mineFrom = <T extends { userId: string }>(backup: T[], here: T[]) =>
            [...backup.filter((r) => r.userId === me()), ...here.filter((r) => r.userId !== me())];
        data.trainingCards = mineFrom(data.trainingCards, db.trainingCards);
        data.heard = mineFrom(data.heard, db.heard);
    }
    const here = db.placeSettings.find((s) => s.id === "place");
    data.placeSettings = data.placeSettings.map((s) => {
        if (s.id !== "place") return s;
        const kept = { ...s, recipesOnly: here?.recipesOnly ?? false, personal: here?.personal };
        if (kept.personal === undefined) delete kept.personal;
        return kept;
    });
    if (here && !data.placeSettings.some((s) => s.id === "place")) data.placeSettings.push({ ...here });
    replaceAll(data);
}

// Does it hold training that restoring can't bring back? (the page says so)
export function othersTraining(preview: BackupPreview): boolean {
    return me() !== "" && preview.data.trainingCards.some((c) => c.userId !== me());
}


// ===== CSV exports =====

// One count, valued: what an accountant needs at month end
export function countCsv(countId: string): string {
    const totals = countTotals(countId);
    const rows: (string | number | null)[][] = [["Product", "Format", "Family", "Units on hand", "Cost per unit", "Value"]];
    for (const [formatId, units] of totals.units) {
        const format = findById(db.formats, formatId);
        const product = findById(db.products, format?.productId ?? null);
        if (format === null || product === null) continue;
        const cost = totals.costs.get(formatId) ?? null;
        rows.push([
            product.name, formatLabel(format), product.family, round(units),
            cost === null ? null : round(cost), cost === null ? null : round(units * cost)
        ]);
    }
    rows.push(["Total", "", "", "", "", round(totals.value)]);
    return toCsv(rows);
}

// Every recipe with its cost and margin
//     IF an ingredient has no price, the cost columns stay blank (a spreadsheet would average a number that's too low)
export function recipesCsv(): string {
    const rows: (string | number | null)[][] = [["Recipe", "Type", "Cost per serving", "Menu price", "Cost %", "Target %", "Profit", "Missing prices"]];
    for (const recipe of [...db.recipes].sort((a, b) => a.name.localeCompare(b.name))) {
        const s = summarize(recipe);
        rows.push([
            recipe.name, recipe.type, s.complete ? round(s.ingredientCost) : null, recipe.menuPrice,
            s.ingredientRatio === null || !s.complete ? null : round(s.ingredientRatio * 100),
            round(s.targetCost * 100),
            s.profit === null || !s.complete ? null : round(s.profit),
            s.missing.join("; ")
        ]);
    }
    return toCsv(rows);
}

// The product library as a price list. Same columns as the import template,
// so a bar can export, fix prices in a spreadsheet, and import again.
export function productsCsv(): string {
    const rows: (string | number | null)[][] = [TEMPLATE_HEADERS];
    for (const unit of db.purchaseUnits) {
        const format = findById(db.formats, unit.formatId);
        const product = findById(db.products, format?.productId ?? null);
        if (format === null || product === null) continue;
        const vendor = findById(db.vendors, unit.vendorId);
        const price = currentPrice(unit.id);
        rows.push([
            product.name, product.family, product.category, format.unitSize, format.sizeUnit,
            format.packaging, vendor?.companyName ?? "", unit.name, unit.unitAmount,
            price > 0 ? price : null, format.par, format.barcode
        ]);
    }
    return toCsv(rows);
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}


// ===== Products spreadsheet import =====

export const TEMPLATE_HEADERS = ["Name", "Family", "Category", "Size", "Unit", "Packaging", "Vendor", "Buy as", "Units per", "Price", "Par", "Barcode"];

// A filled-in example row so the template explains itself
export function templateCsv(): string {
    return toCsv([
        TEMPLATE_HEADERS,
        ["Island White Rum", "Spirits", "Rum", 1000, "ml", "bottle", "Southern Glazer's", "case", 12, 210, 6, ""],
        ["Island White Rum", "Spirits", "Rum", 1000, "ml", "bottle", "Southern Glazer's", "single", 1, 19, 6, ""],
        ["Limes", "Produce", "Citrus", 1, "each", "each", "Produce Co", "case", 200, 40, "", ""]
    ]);
}

// One spreadsheet row, read and checked
export interface ProductRow {
    line: number;            // row number in the file, for error messages
    name: string;
    family: string;
    category: string;
    size: number;
    unit: string;
    packaging: string;
    vendor: string;
    buyAs: string;
    unitsPer: number;
    price: number | null;
    par: number | null;
    barcode: string;
    status: "new" | "update" | "error";
    problem: string;         // why it's an error
    packagingGiven?: boolean;    // the sheet said bottle or can (missing = we assumed one)
    note?: string;           // worth knowing before importing it (it still goes in)
}

// The one number in a cell: "750 ml" -> 750, "1,000" -> 1000, "1/2 bbl" -> 0.5, "1 1/2" -> 1.5
//     NaN IF there's none, or more than one ("12/750ml" is a pack and a size, not an amount)
function amountIn(text: string): number {
    const tidy = text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
    const fraction = tidy.match(/^\s*((?:\d+\s+)?(?:1\/[23468]|2\/3|3\/[48]|5\/8|7\/8)|\d*\s*[½¼¾⅓⅔])(?![\d.\/])[^\d½¼¾⅓⅔]*$/);
    if (fraction) return parseAmount(fraction[1]);
    const numbers = tidy.match(/\d*\.?\d+/g) ?? [];
    return numbers.length === 1 && !/[½¼¾⅓⅔]/.test(tidy) ? Number(numbers[0]) : NaN;
}

// A long barcode that Excel turned into "8.50001E+11": the real digits are gone
const CUT_SHORT = /^\d(?:\.\d+)?e\+?\d+$/i;

// Read the rows of a products sheet
//     FOR each row:
//         find each column by its header (so the order doesn't matter)
//         IF there's no name or size, mark it an error
//         IF a product with that name and size already exists, it's an update
export function readProductRows(rows: string[][]): ProductRow[] | string {
    if (rows.length < 2) return t("The file has no rows under the headers.");
    const headers = rows[0];
    const col = {
        name: findColumn(headers, ["name", "product", "item"]),
        family: findColumn(headers, ["family"]),
        category: findColumn(headers, ["category", "type"]),
        size: findColumn(headers, ["size", "volume"]),
        unit: findColumn(headers, ["unit", "uom"]),
        packaging: findColumn(headers, ["packaging", "container"]),
        vendor: findColumn(headers, ["vendor", "distributor", "supplier"]),
        buyAs: findColumn(headers, ["buy as", "pack"]),
        unitsPer: findColumn(headers, ["units per", "case size", "per case"]),
        price: findColumn(headers, ["price", "cost"]),
        par: findColumn(headers, ["par"]),
        barcode: findColumn(headers, ["barcode", "upc"])
    };
    if (col.name === -1) return t("Couldn't find a Name column. Download the template to see the headers.");
    // "unit" also matches "units per", so if they collide, look for an exact "unit"
    if (col.unit === col.unitsPer) col.unit = headers.findIndex((h) => h.trim().toLowerCase() === "unit");

    const cell = (row: string[], index: number) => (index === -1 ? "" : (row[index] ?? "").trim());
    const number = (text: string) => (text === "" ? null : parseMoney(text));

    return rows.slice(1).map((row, i) => {
        const size = cell(row, col.size) === "" ? null : amountIn(cell(row, col.size));
        const unit = matchUnit(cell(row, col.unit) || "ml");
        const unitsPer = amountIn(cell(row, col.unitsPer));
        const price = number(cell(row, col.price));
        const par = amountIn(cell(row, col.par));
        const unclear = (index: number, value: number) => isNaN(value) && /\d/.test(cell(row, index));
        const barcode = cell(row, col.barcode);
        const parsed: ProductRow = {
            line: i + 2,
            name: cell(row, col.name),
            family: matchFamily(cell(row, col.family)),
            category: cell(row, col.category),
            size: size ?? NaN,
            unit,
            packaging: cell(row, col.packaging) || "bottle",
            vendor: cell(row, col.vendor),
            buyAs: cell(row, col.buyAs) || "single",
            unitsPer: isNaN(unitsPer) ? 1 : unitsPer,
            price: price === null || isNaN(price) ? null : price,
            par: isNaN(par) ? null : par,
            barcode: CUT_SHORT.test(barcode) ? "" : barcode,
            status: "new",
            problem: "",
            packagingGiven: cell(row, col.packaging) !== ""
        };
        if (parsed.name === "") parsed.problem = t("No name");
        else if (isNaN(parsed.size) || parsed.size <= 0) parsed.problem = t("Size must be a number");
        else if (familyOf(parsed.unit) === null) parsed.problem = t("Unknown unit \"{unit}\"", { unit: parsed.unit });
        else if (unclear(col.unitsPer, unitsPer)) parsed.problem = t("Units per must be a number");
        else if (unclear(col.par, par)) parsed.problem = t("Par must be a number");
        const format = parsed.problem === "" ? findFormat(parsed) : null;
        if (parsed.problem !== "") parsed.status = "error";
        else if (format !== null) parsed.status = "update";
        if (CUT_SHORT.test(barcode)) parsed.note = t("Barcode skipped: the spreadsheet cut it short.");
        else if (format !== null && parsed.vendor === "" && waysToBuy(format.id, parsed.unitsPer).length > 1) {
            parsed.note = t("No vendor on this row, so it adds another way to buy it.");
        }
        return parsed;
    });
}

// "ML" -> "ml", "l" -> "L": the app's spelling of a unit, or the text as typed if unknown
function matchUnit(text: string): string {
    const lower = text.toLowerCase();
    return YIELD_UNITS.find((u) => u.toLowerCase() === lower) ?? text;
}

// "spirit" -> "Spirits"; unknown families go to Other
function matchFamily(text: string): string {
    if (text === "") return "Spirits";
    const lower = text.toLowerCase();
    return FAMILIES.find((f) => f.toLowerCase().startsWith(lower.slice(0, 4))) ?? "Other";
}

// The product with this name (any case) and the format with this size, if they exist
function findProduct(name: string): Product | null {
    const lower = name.toLowerCase();
    return db.products.find((p) => p.name.toLowerCase() === lower) ?? null;
}

//     IF the sheet says bottle or can: that one, or none (a 12 oz can isn't the 12 oz bottle)
//     ELSE the size is enough. IF it comes both ways, the one that matches our guess, ELSE the first
export function findFormat(row: ProductRow): Format | null {
    const product = findProduct(row.name);
    if (product === null) return null;
    const sizes = db.formats.filter((f) => f.productId === product.id && f.unitSize === row.size && f.sizeUnit === row.unit);
    const one = (packaging: string) => packaging.trim().toLowerCase().replace(/s$/, "");      // "Cans" -> "can"
    const packaged = sizes.find((f) => one(f.packaging) === one(row.packaging));
    return packaged ?? (row.packagingGiven ? sizes.find((f) => f.packaging.trim() === "") : sizes[0]) ?? null;
}

function waysToBuy(formatId: string, unitsPer: number): PurchaseUnit[] {
    return db.purchaseUnits.filter((u) => u.formatId === formatId && u.unitAmount === unitsPer);
}

// The way to buy a row is about, or null
//     IF it names no vendor and there's only one way to buy that pack -> that one
function findUnit(row: ProductRow, formatId: string, vendorId: string | null): PurchaseUnit | null {
    const ways = waysToBuy(formatId, row.unitsPer);
    if (vendorId === null && ways.length === 1) return ways[0];
    return ways.find((u) => u.vendorId === vendorId) ?? null;
}

export interface ImportResult {
    products: number;       // new products made
    formats: number;        // new formats made
    units: number;          // new purchase units made
    prices: number;         // prices recorded
    vendors: number;        // new vendors made
}

// Add every good row
//     FOR each row that isn't an error:
//         find or make the vendor, the product (with a matching ingredient), the format,
//         and the purchase unit (vendor + buy-as + units per)
//         IF there's a price and it changed, record it
//         IF there's a par, set it on the format. A barcode only fills in a blank one: the one
//             someone scanned is right, and two bottles can't share one
//     pricedOn = the invoice date these came from (a scan): fill in a price only where there's none,
//         dated that day. Changing a price you already have waits for the invoice to be approved.
export function importProductRows(rows: ProductRow[], pricedOn: string | null = null): ImportResult {
    const result: ImportResult = { products: 0, formats: 0, units: 0, prices: 0, vendors: 0 };
    for (const row of rows) {
        if (row.status === "error") continue;

        let vendorId: string | null = null;
        if (row.vendor !== "") {
            const lower = row.vendor.toLowerCase();
            let vendor = db.vendors.find((v) => v.companyName.toLowerCase() === lower) ?? null;
            if (vendor === null) {
                vendor = {
                    id: makeId(), companyName: row.vendor, companyPhone: "", street: "", city: "", state: "",
                    zip: "", repName: "", repPhone: "", repEmail: "", orderDays: "", notes: ""
                };
                db.vendors.push(vendor);
                result.vendors++;
            }
            vendorId = vendor.id;
        }

        let product = findProduct(row.name);
        if (product === null) {
            product = {
                // Supplies (paper, cleaning...) never go into recipes, so they get no ingredient
                id: makeId(), ingredientId: isSupplyFamily(row.family) ? null : getOrCreateIngredient(row.name).id, name: row.name,
                family: row.family, category: row.category, subcategory: "", producer: "", abv: null, notes: ""
            };
            db.products.push(product);
            result.products++;
        }

        let format = findFormat(row);
        if (format === null) {
            format = {
                id: makeId(), productId: product.id, unitSize: row.size, sizeUnit: row.unit,
                packaging: row.packaging, yieldPercent: 100, par: null, barcode: ""
            };
            db.formats.push(format);
            result.formats++;
        }
        if (row.par !== null) format.par = row.par;
        if (row.barcode !== "" && format.barcode === "" && bottleWithBarcode(db, row.barcode) === null) format.barcode = row.barcode;

        const formatId = format.id;
        let unit = findUnit(row, formatId, vendorId);
        if (unit === null) {
            unit = { id: makeId(), formatId, vendorId, name: row.buyAs, unitAmount: row.unitsPer, sku: "" };
            keepSizes(formatId);   // cases already counted stay the size they were
            db.purchaseUnits.push(unit);
            result.units++;
        }

        const had = currentPrice(unit.id);
        if (row.price !== null && row.price > 0 && Math.abs(had - row.price) > 0.001 && (pricedOn === null || had === 0)) {
            addPrice(unit.id, row.price, pricedOn ?? now());
            result.prices++;
        }
    }
    commit();
    return result;
}

// "case of 12 from Southern Glazer's", for the preview table
export function rowBuyText(row: ProductRow): string {
    const name = shownBuy({ name: row.buyAs, unitAmount: row.unitsPer });
    return row.vendor === "" ? name : t("{what} from {vendor}", { what: name, vendor: row.vendor });
}
