// ===== variance.ts =====
// Sales imports, the waste log, and the report owners pay for: SOLD vs USED.
//
// Between two finished counts (opening and closing):
//     ACTUAL used       = opening + purchased - closing          (what disappeared)
//     THEORETICAL used  = what the drinks sold should have used   (from usage.ts)
//                         plus or minus their register add-ons: doubles, upgrades (addOns.ts)
//     WASTE             = what was logged as spilled, comped, broken
//     VARIANCE          = actual - theoretical - waste             (positive = missing)
//     POUR COST         = $ actually used ÷ $ sales
//
// Which records count for the period (after the opening count, up to the closing count):
//     invoices by the day they arrived (deliveries.ts), waste by its date, sales reports by their LAST day.
//     Counts can be any day: "before opening" or "after closing" decides which side that day's records land on.

import { isSupply } from "./library";
import { db, commit } from "./storage";
import { addUpCount, atCountPrices, byCountTime, countPoint, dayPoint, unitCost } from "./inventory";
import { packOf } from "./packSizes";
import { arrivalPoint } from "./deliveries";
import { servingsIn } from "./servings";
import { addRecipeUsage, batchesFor, emptyUsage, shareBetweenBottles, type UsageResult } from "./usage";
import { addOnUsage } from "./addOns";
import { findById, makeId, now } from "./utils";
import type { PosLink, SalesLine, StockCount, WasteEntry } from "./types";


// ===== Sales imports =====

export interface ParsedSale {
    itemName: string;
    quantity: number;
    revenue: number;
    refunded?: number;     // $ given back
    addOns?: Record<string, number>;   // add-on name -> how many
}

// ===== Refunds =====
// Only the money comes off. A refunded drink was poured, so it still counts as sold: taking it
// away would make its liquor look missing. The money is kept apart from revenue so a drink's
// price (revenue ÷ sold) stays right on the menu report.

// The $ a line really brought in
export function netSales(line: SalesLine): number {
    return line.revenue - (line.refunded ?? 0);
}

// Only a refund, nothing sold (its sale was on another day, or no item was picked)
export function isRefundOnly(line: SalesLine): boolean {
    return line.quantity === 0 && line.revenue === 0 && (line.refunded ?? 0) > 0;
}

// Should someone match it to a recipe? (a refund on its own used nothing, so no)
export function needsMatch(line: SalesLine): boolean {
    return line.recipeId === null && !isIgnored(line) && !isRefundOnly(line);
}

// The recipe a POS item name goes to: a remembered link, ELSE a recipe with the same name, ELSE null
export function matchRecipe(itemName: string): { recipeId: string | null; ignored: boolean } {
    const key = itemName.trim().toLowerCase();
    const link = db.posLinks.find((l) => l.posName === key);
    if (link) return { recipeId: link.recipeId, ignored: link.ignored };
    const recipe = db.recipes.find((r) => r.name.trim().toLowerCase() === key);
    return { recipeId: recipe?.id ?? null, ignored: false };
}

// Save a sales report; returns its id
//     The same item on several rows (one per day, say) is added together.
export function importSales(name: string, startDate: string, endDate: string, rows: ParsedSale[]): string {
    const id = makeId();
    db.salesImports.push({ id, name, startDate, endDate, importedAt: now() });
    const byItem = new Map<string, SalesLine>();
    for (const row of rows) {
        const key = row.itemName.trim().toLowerCase();
        if (key === "") continue;
        const existing = byItem.get(key);
        if (existing) {
            existing.quantity += row.quantity;
            existing.revenue += row.revenue;
        } else {
            const match = matchRecipe(row.itemName);
            byItem.set(key, {
                id: makeId(), importId: id, itemName: row.itemName.trim(),
                quantity: row.quantity, revenue: row.revenue, recipeId: match.recipeId
            });
        }
    }
    db.salesLines.push(...byItem.values());
    commit();
    return id;
}

export function deleteSalesImport(importId: string) {
    db.salesImports = db.salesImports.filter((i) => i.id !== importId);
    db.salesLines = db.salesLines.filter((l) => l.importId !== importId);
    commit();
}

// Match a POS item to a recipe (or ignore it), and remember that for every import
//     recipeId "" = not matched yet, "ignore" = not something we track
export function linkPosItem(itemName: string, choice: string) {
    const key = itemName.trim().toLowerCase();
    const recipeId = choice === "" || choice === "ignore" ? null : choice;
    const ignored = choice === "ignore";
    const link: PosLink | undefined = db.posLinks.find((l) => l.posName === key);
    if (choice === "") db.posLinks = db.posLinks.filter((l) => l !== link);
    else if (link) Object.assign(link, { recipeId, ignored });
    else db.posLinks.push({ id: makeId(), posName: key, recipeId, ignored });
    for (const line of db.salesLines) {
        if (line.itemName.trim().toLowerCase() === key) line.recipeId = recipeId;
    }
    commit();
}

// Is this sales line ignored on purpose?
export function isIgnored(line: SalesLine): boolean {
    return db.posLinks.some((l) => l.posName === line.itemName.trim().toLowerCase() && l.ignored);
}


// ===== Waste log =====

export function addWaste(entry: Omit<WasteEntry, "id">) {
    db.wasteEntries.push({ id: makeId(), ...entry });
    commit();
}

export function deleteWaste(wasteId: string) {
    db.wasteEntries = db.wasteEntries.filter((w) => w.id !== wasteId);
    commit();
}

// What a waste entry used, in units per format
export function wasteUsage(entry: WasteEntry, into: UsageResult) {
    if (entry.kind === "product" && entry.formatId !== null) {
        into.units.set(entry.formatId, (into.units.get(entry.formatId) ?? 0) + entry.quantity);
    } else if (entry.kind === "recipe" && entry.recipeId !== null) {
        const recipe = findById(db.recipes, entry.recipeId);
        if (recipe && servingsIn(recipe) === null) into.problems.add(recipe.name);
        else if (recipe) addRecipeUsage(recipe.id, batchesFor(recipe, entry.quantity), into);
    }
}

// $ value of a waste entry, or null if something has no price
//     IF nothing in it could be traced to a product, that's "unknown" too, not $0
export function wasteValue(entry: WasteEntry): number | null {
    const usage = emptyUsage();
    wasteUsage(entry, usage);
    if (usage.units.size === 0 && usage.problems.size > 0) return null;
    let total = 0;
    for (const [formatId, units] of usage.units) {
        const cost = unitCost(formatId);
        if (cost === null) return null;
        total += units * cost;
    }
    return total;
}

// Add up waste entries: the $ we know, and how many entries have no price yet
export function wasteTotal(entries: WasteEntry[]): { value: number; unpriced: number } {
    const total = { value: 0, unpriced: 0 };
    for (const entry of entries) {
        const value = wasteValue(entry);
        if (value === null) total.unpriced++;
        else total.value += value;
    }
    return total;
}


// ===== The variance report =====

export interface VarianceRow {
    formatId: string;
    opening: number;
    purchased: number;
    closing: number;
    actual: number;        // opening + purchased - closing
    theoretical: number;   // from sales
    waste: number;
    variance: number;      // actual - theoretical - waste (positive = missing)
    unitCost: number | null;
}

export interface VarianceReport {
    opening: StockCount;
    closing: StockCount;
    rows: VarianceRow[];
    openingValue: number;
    closingValue: number;
    purchasesValue: number;
    suppliesValue: number;      // supplies bought in the period (paper, cleaning...): not in pour cost
    usedValue: number;          // cost of goods actually used
    theoreticalValue: number;   // what the sales should have used
    wasteValue: number;
    varianceValue: number;      // $ missing (positive) or extra (negative)
    sales: number;              // $ revenue in the period, after refunds
    refunds: number;            // $ given back in the period
    pourCost: number | null;    // usedValue ÷ sales
    idealPourCost: number | null;   // theoreticalValue ÷ sales
    unmatchedSales: number;     // POS items sold but not matched to a recipe
    unansweredAddOns: string[]; // register add-ons on matched drinks that nobody answered yet
    noLiquor: { addOn: string; drink: string }[];   // "more" or "swap" on a drink with no liquor: not counted
    noServing: string[];        // recipes sold that make a volume or weight, with no serving size: not counted
    salesReports: number;
    splitReports: string[];     // sales reports that cover days on both sides of the opening count
    shared: boolean;            // some sales were shared between sizes or brands of the same thing
    problems: string[];         // ingredients that couldn't be traced to a product
    unpriced: string[];         // formatIds with no price: the $ numbers leave them out
}

// Is a date inside the period? (after the opening count, up to and including the closing count)
function inPeriod(date: string, opening: StockCount, closing: StockCount): boolean {
    return pointInPeriod(dayPoint(date), opening, closing);
}

function pointInPeriod(point: string, opening: StockCount, closing: StockCount): boolean {
    return point > countPoint(opening) && point < countPoint(closing);
}

// Is this format a supply (paper, cleaning...)? Those stay out of the report's rows and pour cost
function supplyFormat(formatId: string): boolean {
    const format = findById(db.formats, formatId);
    return isSupply(findById(db.products, format?.productId ?? null));
}

// Build the report between two finished counts
//     Everything is priced as of the closing count, the opening stock too: then a price going up
//     between the two doesn't look like missing bottles, and an old report's numbers stay put
export function varianceReport(openingId: string, closingId: string): VarianceReport | null {
    const opening = findById(db.stockCounts, openingId);
    const closing = findById(db.stockCounts, closingId);
    if (opening === null || closing === null || byCountTime(opening, closing) >= 0) return null;
    return atCountPrices(closing, () => buildReport(opening, closing));
}

function buildReport(opening: StockCount, closing: StockCount): VarianceReport {
    const open = addUpCount(opening.id);
    const close = addUpCount(closing.id);

    // Purchases: invoice lines that arrived in the period, converted to units
    //     supplies (paper, cleaning...) are added up on their own: they aren't cost of goods
    const purchased = new Map<string, number>();
    let purchasesValue = 0;
    let suppliesValue = 0;
    for (const line of db.invoiceLines) {
        const invoice = findById(db.invoices, line.invoiceId);
        const unit = findById(db.purchaseUnits, line.purchaseUnitId);
        if (invoice === null || unit === null || !pointInPeriod(arrivalPoint(invoice), opening, closing)) continue;
        if (supplyFormat(unit.formatId)) {
            suppliesValue += line.quantity * line.unitPrice;
            continue;
        }
        purchased.set(unit.formatId, (purchased.get(unit.formatId) ?? 0) + line.quantity * packOf(line));
        purchasesValue += line.quantity * line.unitPrice;
    }

    // Theoretical usage from sales reports that end in the period
    const theoretical = emptyUsage();
    let sales = 0;
    let refunds = 0;
    let unmatchedSales = 0;
    const unanswered = new Map<string, string>();     // lowercase -> as spelled
    const noLiquor = new Map<string, { addOn: string; drink: string }>();
    const noServing = new Set<string>();
    let salesReports = 0;
    const splitReports: string[] = [];
    for (const report of db.salesImports) {
        // A report that starts before the opening count but ends inside the period mixes two periods
        if (inPeriod(report.endDate, opening, closing) && dayPoint(report.startDate) < countPoint(opening)) splitReports.push(report.name);
        if (!inPeriod(report.endDate, opening, closing)) continue;
        salesReports++;
        for (const line of db.salesLines.filter((l) => l.importId === report.id)) {
            if (isIgnored(line)) continue;
            sales += netSales(line);
            refunds += line.refunded ?? 0;
            if (isRefundOnly(line)) continue;
            const recipe = findById(db.recipes, line.recipeId);
            if (recipe === null) {
                unmatchedSales++;
                continue;
            }
            if (servingsIn(recipe) === null) {
                noServing.add(recipe.name);
                continue;
            }
            addRecipeUsage(recipe.id, batchesFor(recipe, line.quantity), theoretical);
            for (const [name, count] of Object.entries(line.addOns ?? {})) {
                const result = addOnUsage(recipe, name, count, theoretical);
                if (result === "unanswered") unanswered.set(name.trim().toLowerCase(), name.trim());
                if (result === "no liquor") noLiquor.set(name.trim().toLowerCase() + "/" + recipe.id, { addOn: name.trim(), drink: recipe.name });
            }
        }
    }

    // Waste logged in the period
    //     a bottle that broke is THAT bottle; a drink that was remade could have come from any size
    const waste = emptyUsage();
    const remade = emptyUsage();
    for (const entry of db.wasteEntries) {
        if (!inPeriod(entry.date, opening, closing)) continue;
        const recipe = entry.kind === "recipe" ? findById(db.recipes, entry.recipeId) : null;
        if (recipe !== null && servingsIn(recipe) === null) noServing.add(recipe.name);
        else wasteUsage(entry, entry.kind === "recipe" ? remade : waste);
    }

    // Sales don't say which size was poured: go by which ones went down (usage.ts)
    const used = new Map<string, number>();
    for (const id of new Set([...open.units.keys(), ...close.units.keys(), ...purchased.keys()])) {
        used.set(id, (open.units.get(id) ?? 0) + (purchased.get(id) ?? 0) - (close.units.get(id) ?? 0) - (waste.units.get(id) ?? 0));
    }
    const poured = shareBetweenBottles(theoretical, used);
    const wasted = shareBetweenBottles(remade, used).units;
    for (const [id, units] of waste.units) wasted.set(id, (wasted.get(id) ?? 0) + units);

    // One row per format that shows up anywhere
    const formatIds = new Set([...open.units.keys(), ...close.units.keys(), ...purchased.keys(), ...poured.units.keys(), ...wasted.keys()]);
    const rows: VarianceRow[] = [];
    for (const formatId of formatIds) {
        if (findById(db.formats, formatId) === null || supplyFormat(formatId)) continue;
        const o = open.units.get(formatId) ?? 0;
        const p = purchased.get(formatId) ?? 0;
        const c = close.units.get(formatId) ?? 0;
        const t = poured.units.get(formatId) ?? 0;
        const w = wasted.get(formatId) ?? 0;
        const actual = o + p - c;
        rows.push({ formatId, opening: o, purchased: p, closing: c, actual, theoretical: t, waste: w, variance: actual - t - w, unitCost: unitCost(formatId) });
    }

    // Biggest $ loss first
    const money = (r: VarianceRow) => (r.unitCost ?? 0) * r.variance;
    rows.sort((a, b) => money(b) - money(a));

    const sum = (pick: (r: VarianceRow) => number) => rows.reduce((total, r) => total + (r.unitCost ?? 0) * pick(r), 0);
    const usedValue = sum((r) => r.actual);
    const theoreticalValue = sum((r) => r.theoretical);
    const wasteValue = sum((r) => r.waste);

    return {
        opening, closing, rows,
        openingValue: open.value,
        closingValue: close.value,
        purchasesValue,
        suppliesValue,
        usedValue,
        theoreticalValue,
        wasteValue,
        varianceValue: usedValue - theoreticalValue - wasteValue,
        sales,
        refunds,
        pourCost: sales > 0 ? usedValue / sales : null,
        idealPourCost: sales > 0 ? theoreticalValue / sales : null,
        unmatchedSales,
        unansweredAddOns: [...unanswered.values()].sort(),
        noLiquor: [...noLiquor.values()],
        noServing: [...noServing].sort(),
        salesReports,
        splitReports,
        shared: poured.moved,
        problems: [...new Set([...theoretical.problems, ...waste.problems, ...remade.problems])],      // each name once
        unpriced: rows.filter((r) => r.unitCost === null).map((r) => r.formatId)
    };
}

// Finished counts, oldest first (the report picks two of these)
export function closedCounts(): StockCount[] {
    return db.stockCounts.filter((c) => c.status === "closed").sort(byCountTime);
}
