// ===== prices.ts =====
// Price history for purchase units. Any number of prices, even several per day.
// The current price is the one with the latest recordedAt. $0 is never a price: a free case doesn't make the next one free.

import { db } from "./storage";
import { findById, makeId } from "./utils";
import type { PriceEntry } from "./types";

// Record a new price (always adds, never replaces, so history is kept)
//     It remembers the case size it was for: $210 for 12 is $105 once the case holds 6
export function addPrice(purchaseUnitId: string, amount: number, recordedAt: string) {
    db.priceEntries.push({ id: makeId(), purchaseUnitId, amount, recordedAt, unitAmount: findById(db.purchaseUnits, purchaseUnitId)?.unitAmount });
}

// The newest price entry, or null if there are none
//     IF two have the exact same time, the one added last wins
export function currentEntry(purchaseUnitId: string): PriceEntry | null {
    let newest: PriceEntry | null = null;
    for (const entry of db.priceEntries) {
        if (entry.purchaseUnitId !== purchaseUnitId || entry.amount <= 0) {
            continue;
        }
        if (newest === null || entry.recordedAt >= newest.recordedAt) {
            newest = entry;
        }
    }
    return newest;
}

// A price entry in today's case size, to the cent (the same cost per bottle)
export function priceToday(entry: PriceEntry): number {
    const size = findById(db.purchaseUnits, entry.purchaseUnitId)?.unitAmount;
    if (size === undefined || entry.unitAmount === undefined || entry.unitAmount <= 0 || entry.unitAmount === size) return entry.amount;
    return Math.round(entry.amount * size / entry.unitAmount * 100) / 100;
}

// The newest price (0 if there are none)
export function currentPrice(purchaseUnitId: string): number {
    if (pretend !== null && pretend.has(purchaseUnitId)) return pretend.get(purchaseUnitId)!;
    const entry = currentEntry(purchaseUnitId);
    return entry === null ? 0 : priceToday(entry);
}

// Cost things as if some prices were different (to show what a recipe cost before a price change)
//     SET the pretend prices, RUN, then always put back what was there
let pretend: Map<string, number> | null = null;
export function withPrices<T>(prices: Map<string, number>, run: () => T): T {
    const before = pretend;
    pretend = prices;
    try {
        return run();
    } finally {
        pretend = before;
    }
}

// FIXME: Price history view, and edit or delete a single price entry
