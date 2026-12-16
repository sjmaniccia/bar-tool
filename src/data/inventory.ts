// ===== inventory.ts =====
// Storage areas, stock counts, and what's on hand.
//
// Stock is counted per FORMAT (a 1 L bottle), the way you'd count a shelf:
//     unopened cases + loose units      e.g. 2 cases + 4.3 bottles
//     total units = cases × case size + loose units
//     value       = total units × cost of one unit
//
// A finished count keeps its value: it uses the prices from the day it was counted, so December's
// number doesn't move when gin goes up in March. An open count uses today's.

import { db, commit } from "./storage";
import { currentPrice, priceToday, withPrices } from "./prices";
import { arrivalPoint } from "./deliveries";
import { atLeast, findById, makeId } from "./utils";
import { sizeText } from "./lineText";
import type { CountTime, CountLine, Format, PriceEntry, StockCount } from "./types";
import { t } from "../language";


// ===== Areas =====

export function createArea(name: string) {
    db.areas.push({ id: makeId(), name: name.trim() || "New area" });
    commit();
}

export function renameArea(areaId: string, name: string) {
    const area = findById(db.areas, areaId);
    if (area === null || name.trim() === "") return;
    area.name = name.trim();
    commit();
}

// Delete an area; anything counted there moves to "No area" so totals don't change
//     IF that bottle already has a "No area" line in the same count, add the two together
export function deleteArea(areaId: string) {
    db.areas = db.areas.filter((a) => a.id !== areaId);
    for (const line of db.countLines) {
        if (line.areaId !== areaId) continue;
        const there = findCountLine(line.countId, null, line.formatId);
        if (there === null) line.areaId = null;
        else addLine(there, line);
    }
    db.countLines = db.countLines.filter((l) => l.areaId !== areaId);
    commit();
}

// Add one count line to another
//     cases stay cases IF they're the same size, ELSE they're added as loose units
function addLine(there: CountLine, line: CountLine) {
    if (line.cases > 0 && (there.cases === 0 || countedCase(there) === countedCase(line))) {
        there.caseSize = countedCase(line);
        there.cases += line.cases;
        there.units += line.units;
    } else {
        there.units += lineUnits(line);
    }
}


// ===== Unit sizes and costs =====

// How many units are in a case of this format today: the biggest pack any vendor sells (1 if none)
export function caseSize(formatId: string): number {
    let size = 1;
    for (const unit of db.purchaseUnits) {
        if (unit.formatId === formatId && unit.unitAmount > size) size = unit.unitAmount;
    }
    return size;
}

// Every case size this format comes in today, smallest first: [6, 12] when two vendors pack it differently
export function caseSizes(formatId: string): number[] {
    const sizes = new Set(db.purchaseUnits.filter((u) => u.formatId === formatId && u.unitAmount > 1).map((u) => u.unitAmount));
    return [...sizes].sort((a, b) => a - b);
}

// The case size to start on when cases get typed (it can be changed right there)
//     IF it only comes in one size, that
//     ELSE the size used for it elsewhere in this count, ELSE in the last finished count
//     ELSE the biggest
export function startingCase(countId: string, formatId: string): number {
    const sizes = caseSizes(formatId);
    if (sizes.length > 1) {
        for (const id of [countId, latestClosedCount()?.id]) {
            const line = db.countLines.filter((l) => l.countId === id && l.formatId === formatId && l.cases > 0 && sizes.includes(countedCase(l))).at(-1);
            if (line) return countedCase(line);
        }
    }
    return caseSize(formatId);
}

// What one unit of a format (one bottle, one bag) costs, or null if there's no price
//     IF the ingredient's house choice is one of this format's purchase units, use its price
//     ELSE use the cheapest per-unit price among this format's purchase units
//     IF there's no price and its ingredient is marked "don't cost this", $0
export function unitCost(formatId: string): number | null {
    const format = findById(db.formats, formatId);
    if (format === null) return null;
    const product = findById(db.products, format.productId);
    const ingredient = findById(db.ingredients, product?.ingredientId ?? null);
    let best: number | null = null;
    for (const unit of db.purchaseUnits) {
        if (unit.formatId !== formatId || unit.unitAmount <= 0) continue;
        const price = currentPrice(unit.id);
        if (price <= 0) continue;
        const perUnit = price / unit.unitAmount;
        if (ingredient !== null && ingredient.housePurchaseUnitId === unit.id) return perUnit;
        if (best === null || perUnit < best) best = perUnit;
    }
    return best ?? (ingredient?.noCost ? 0 : null);
}

// "Island White Rum · 1000 ml bottle"
export function formatLabel(format: Format): string {
    const product = findById(db.products, format.productId);
    return (product?.name ?? "?") + " · " + format.unitSize + " " + format.sizeUnit + (format.packaging ? " " + format.packaging : "");
}

// The same, in the language Agave is in: "Island White Rum · botella de 1000 ml"
export function shownLabel(format: Format): string {
    return (findById(db.products, format.productId)?.name ?? "?") + " · " + sizeText(format);
}

// The word for one unit: "bottle", "bag", or "unit" if it has no packaging name
export function unitWord(format: Format): string {
    return format.packaging || "unit";
}


// ===== Counts =====

// Start a new count, open for editing, and return its id
export function createCount(name = ""): string {
    // SET the start day to the business day (a 1am count started still belongs to last night)
    const count: StockCount = { id: makeId(), name: name.trim() || "Count", countedAt: guessCountTime().day, status: "open" };
    db.stockCounts.push(count);
    commit();
    return count.id;
}

export function updateCount(countId: string, changes: Partial<StockCount>) {
    const count = findById(db.stockCounts, countId);
    if (count === null) return;
    Object.assign(count, changes);
    commit();
}

export function deleteCount(countId: string) {
    db.stockCounts = db.stockCounts.filter((c) => c.id !== countId);
    db.countLines = db.countLines.filter((l) => l.countId !== countId);
    commit();
}

// The line for one format in one area of a count, or null
export function findCountLine(countId: string, areaId: string | null, formatId: string): CountLine | null {
    return db.countLines.find((l) => l.countId === countId && l.areaId === areaId && l.formatId === formatId) ?? null;
}

// Save what was counted
//     IF both are zero, remove the line (nothing there)
//     ELSE update the line, or add one
//     Cases remember how many were in them: the size picked (or startingCase) the first time they're
//         typed, and that size from then on (so correcting last month's count doesn't use this month's case)
//     The line's id comes from what it's a count of, so two phones counting the same shelf (even with
//         no signal) write the same line: the last one wins, instead of adding up to double
//     Copies left from before that are removed when the number is typed again
export function setCount(countId: string, areaId: string | null, formatId: string, cases: number, units: number, picked?: number) {
    const line = findCountLine(countId, areaId, formatId);
    if (line !== null && areaId !== null) {
        db.countLines = db.countLines.filter((l) => l === line || l.countId !== countId || l.areaId !== areaId || l.formatId !== formatId);
    }
    const size = cases === 0 ? undefined : line !== null && line.cases > 0 ? countedCase(line) : picked ?? startingCase(countId, formatId);
    if (cases === 0 && units === 0) {
        if (line !== null) db.countLines = db.countLines.filter((l) => l !== line);
    } else if (line !== null) {
        line.cases = cases;
        line.units = units;
        line.caseSize = size;
    } else {
        db.countLines.push({ id: [countId, areaId ?? "none", formatId].join("-"), countId, areaId, formatId, cases, units, caseSize: size });
    }
    commit();
}

// How many were in a case when this line was counted (no size saved = today's)
export function countedCase(line: CountLine): number {
    return line.caseSize ?? caseSize(line.formatId);
}

// These cases are a different size: the other vendor's, or the case changed while the count was open
export function switchCase(line: CountLine, size: number) {
    line.caseSize = size;
    commit();
}

// Total units of a line: cases × what was in a case + loose units
export function lineUnits(line: CountLine): number {
    return line.cases * countedCase(line) + line.units;
}

export interface CountTotals {
    units: Map<string, number>;   // formatId -> total units across every area
    value: number;                // total $ of everything that has a price
    unpriced: number;             // how many formats were counted with no price
    costs: Map<string, number | null>;     // formatId -> what one unit cost
}

// Add up a count across all areas, at the prices it was counted at
export function countTotals(countId: string): CountTotals {
    return atCountPrices(findById(db.stockCounts, countId), () => addUpCount(countId));
}

// Work something out with the prices from the day a finished count was taken
export function atCountPrices<T>(count: StockCount | null, run: () => T): T {
    return count === null || count.status !== "closed" ? run() : withPrices(pricesOn(count.countedAt.slice(0, 10)), run);
}

// Every price as it was at the end of a business day
//     the newest one recorded by then
//     IF there wasn't one yet -> the first one after it (they counted first and added the price later)
function pricesOn(day: string): Map<string, number> {
    const known = (e: PriceEntry) => (e.recordedAt.length > 10 ? guessCountTime(new Date(e.recordedAt)).day : e.recordedAt) <= day;
    const picked = new Map<string, PriceEntry>();
    for (const entry of db.priceEntries) {
        if (entry.amount <= 0) continue;
        const other = picked.get(entry.purchaseUnitId);
        const better = other === undefined
            || (known(entry) ? !known(other) || entry.recordedAt >= other.recordedAt : !known(other) && entry.recordedAt < other.recordedAt);
        if (better) picked.set(entry.purchaseUnitId, entry);
    }
    return new Map([...picked].map(([unitId, entry]) => [unitId, priceToday(entry)]));
}

// How many units of each format a count found, across every area (no prices)
export function countedUnits(countId: string): Map<string, number> {
    const units = new Map<string, number>();
    for (const line of db.countLines) {
        if (line.countId !== countId) continue;
        units.set(line.formatId, (units.get(line.formatId) ?? 0) + lineUnits(line));
    }
    return units;
}

// The same totals at whatever prices are in use right now
export function addUpCount(countId: string): CountTotals {
    const units = countedUnits(countId);
    let value = 0;
    let unpriced = 0;
    const costs = new Map<string, number | null>();
    for (const [formatId, total] of units) {
        const cost = unitCost(formatId);
        costs.set(formatId, cost);
        if (cost === null) unpriced++;
        else value += total * cost;
    }
    return { units, value, unpriced, costs };
}

// The value to show: "$412.50", "$412.50+" when something counted has no price, "—" when nothing has one
export function shelfValue(totals: CountTotals): string {
    return atLeast(totals.value, totals.unpriced === 0);
}

// ===== When a count happened =====
// A count is a snapshot. It can be taken any day, as long as it's taken when nothing is selling:
//     before opening    -> that day's sales and deliveries come AFTER it
//     after closing     -> that day's sales and deliveries come BEFORE it
// So every day has three spots in order: before opening (a) · the business day (b) · after closing (c)

// Where a count sits: "2026-11-15c"
export function countPoint(count: StockCount): string {
    return count.countedAt.slice(0, 10) + (count.when === "open" ? "a" : "c");
}

// Where a sale or waste entry dated that day sits: "2026-11-15b" (deliveries: arrivalPoint in deliveries.ts)
export function dayPoint(date: string): string {
    return date.slice(0, 10) + "b";
}

// Oldest first
export function byCountTime(a: StockCount, b: StockCount): number {
    return countPoint(a).localeCompare(countPoint(b));
}

// Best guess at when a count is being finished, from the clock
//     The business day doesn't turn over until 5am
//     IF midnight to 5am  -> after closing, yesterday (a late-night count)
//     ELSE IF before 3pm  -> before opening, today
//     ELSE                -> after closing, today
export const DAY_TURNS_OVER = 5;
export function guessCountTime(at = new Date()): { day: string; when: CountTime; lateNight: boolean } {
    const day = new Date(at);
    if (at.getHours() < DAY_TURNS_OVER) {
        day.setDate(day.getDate() - 1);
        return { day: localDay(day), when: "close", lateNight: true };
    }
    return { day: localDay(day), when: at.getHours() < 15 ? "open" : "close", lateNight: false };
}

function localDay(d: Date): string {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// "before opening" / "after closing"
export function countTimeLabel(count: StockCount): string {
    return t(count.when === "open" ? "before opening" : "after closing");
}

// Finish a count: stamp when it was taken, and make it the on-hand
export function finishCount(countId: string, day: string, when: CountTime) {
    updateCount(countId, { countedAt: day, when, status: "closed" });
}

// What wasn't counted, but probably should have been
//     things on hand at the count before this one, or delivered since it, with no line in this count
//     (left out, they read as 0: fine if they're really gone, a big "missing" if they were just skipped)
//     at = when it's being finished, IF that's been picked; a delivery after that isn't expected in it
//     here = invoices ticked as already on the shelf (not saved yet)
export function notCounted(countId: string, at?: { countedAt: string; when: CountTime }, here = new Set<string>()): string[] {
    const count = findById(db.stockCounts, countId);
    if (count === null) return [];
    const point = countPoint({ ...count, ...(at ?? guessIfOpen(count)) });
    const counted = countTotals(countId).units;
    const before = db.stockCounts.filter((c) => c.status === "closed" && c.id !== countId && countPoint(c) < point)
        .sort(byCountTime).pop() ?? null;
    const expected = new Set<string>();
    if (before !== null) {
        for (const [formatId, units] of countTotals(before.id).units) if (units > 0) expected.add(formatId);
    }
    for (const line of db.invoiceLines) {
        const invoice = findById(db.invoices, line.invoiceId);
        const unit = findById(db.purchaseUnits, line.purchaseUnitId);
        if (invoice === null || unit === null) continue;
        const arrived = arrivalPoint(invoice);
        if ((arrived < point || here.has(invoice.id)) && (before === null || arrived > countPoint(before))) expected.add(unit.formatId);
    }
    return [...expected].filter((formatId) => !counted.has(formatId) && findById(db.formats, formatId) !== null);
}

// An open count doesn't have its final time yet: guess it from the clock
function guessIfOpen(count: StockCount): Partial<StockCount> {
    if (count.status === "closed") return {};
    const { day, when } = guessCountTime();
    return { countedAt: day, when };
}

// The most recent closed count, or null if none has been closed yet
export function latestClosedCount(): StockCount | null {
    let latest: StockCount | null = null;
    for (const count of db.stockCounts) {
        if (count.status !== "closed") continue;
        if (latest === null || byCountTime(count, latest) > 0) latest = count;
    }
    return latest;
}

// Everything on hand, from the latest closed count: format -> units (not in it = 0)
//     null = no closed count yet, so we don't know
//     A list of products asks this once, instead of onHand() for each one
export function allOnHand(): Map<string, number> | null {
    const latest = latestClosedCount();
    return latest === null ? null : countedUnits(latest.id);
}

// How many units of one format are on hand (null = we don't know yet)
export function onHand(formatId: string): number | null {
    const all = allOnHand();
    return all === null ? null : all.get(formatId) ?? 0;
}
