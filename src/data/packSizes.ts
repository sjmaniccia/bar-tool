// ===== packSizes.ts =====
// How many bottles were in a case, back when it was counted, delivered or priced.
//
// A vendor can go from cases of 12 to cases of 6. "2 cases" on last month's count is still 24 bottles.
// So each of these remembers the size it meant:
//     a count line with cases     caseSize      saved when it's counted
//     an approved invoice line    unitAmount    saved when the invoice is approved
//     a price                     unitAmount    saved when the price is recorded
// Rows from before this have no size saved: they use today's, until just before today's changes
// (keepSizes), when they save the one they've been using.

import { db, commit } from "./storage";
import { caseSize, countedCase } from "./inventory";
import { addPrice, currentPrice } from "./prices";
import { findById, now } from "./utils";
import type { InvoiceLine } from "./types";

// How many units are in one of what an invoice line bought
//     not approved yet -> today's size (the delivery in front of you is how you find out it changed)
export function packOf(line: InvoiceLine): number {
    return line.unitAmount ?? findById(db.purchaseUnits, line.purchaseUnitId)?.unitAmount ?? 1;
}

// Is this invoice line history (on an approved invoice)?
function isApproved(line: InvoiceLine): boolean {
    return findById(db.invoices, line.invoiceId)?.status === "approved";
}

// Write today's sizes onto everything for a format that hasn't saved one (no commit)
//     Call this BEFORE a way to buy it is added, changed or removed
export function keepSizes(formatId: string) {
    const size = caseSize(formatId);
    for (const line of db.countLines) {
        if (line.formatId === formatId && line.cases > 0) line.caseSize ??= size;
    }
    const packs = new Map(db.purchaseUnits.filter((u) => u.formatId === formatId).map((u) => [u.id, u.unitAmount]));
    for (const line of db.invoiceLines) {
        if (packs.has(line.purchaseUnitId) && isApproved(line)) line.unitAmount ??= packs.get(line.purchaseUnitId);
    }
    for (const entry of db.priceEntries) {
        if (packs.has(entry.purchaseUnitId)) entry.unitAmount ??= packs.get(entry.purchaseUnitId);
    }
}

// Would a new size leave it unclear what the old one meant? (then the screen asks)
//     IF it's been delivered, counted by the case, or priced by the case at the old size
export function sizeMatters(unitId: string): boolean {
    const unit = findById(db.purchaseUnits, unitId);
    if (unit === null) return false;
    if (db.invoiceLines.some((l) => l.purchaseUnitId === unitId && isApproved(l) && packOf(l) === unit.unitAmount)) return true;
    if (unit.unitAmount <= 1) return false;
    return currentPrice(unitId) > 0
        || db.countLines.some((l) => l.formatId === unit.formatId && l.cases > 0 && countedCase(l) === unit.unitAmount);
}

// The vendor changed the size: what's already happened stays as it was
//     price = what one costs now, or null to keep the same cost per bottle
export function changePack(unitId: string, size: number, price: number | null = null) {
    const unit = findById(db.purchaseUnits, unitId);
    if (unit === null || size <= 0) return;
    keepSizes(unit.formatId);
    unit.unitAmount = size;
    if (price !== null && price > 0) addPrice(unitId, price, now());
    commit();
}

// The old size was a typo: correct everything that used it
//     deliveries and prices of this one, at the old size
//     counted cases at the old size, UNLESS another way to buy it really is that size
export function fixPack(unitId: string, size: number) {
    const unit = findById(db.purchaseUnits, unitId);
    if (unit === null || size <= 0) return;
    const wrong = unit.unitAmount;
    keepSizes(unit.formatId);
    unit.unitAmount = size;
    for (const row of [...db.invoiceLines, ...db.priceEntries]) {
        if (row.purchaseUnitId === unitId && row.unitAmount === wrong) row.unitAmount = size;
    }
    if (!db.purchaseUnits.some((u) => u.formatId === unit.formatId && u.unitAmount === wrong)) {
        for (const line of db.countLines) {
            if (line.formatId === unit.formatId && line.caseSize === wrong) line.caseSize = caseSize(unit.formatId);
        }
    }
    commit();
}
