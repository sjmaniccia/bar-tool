// ===== prices.ts =====
// Price history for purchase units. Any number of prices, even several per day.
// The current price is the one with the latest recordedAt. $0 is never a price: a free case doesn't make the next one free.

import { db } from "./storage";
import { makeId } from "./utils";
import type { PriceEntry } from "./types";

// Record a new price (always adds, never replaces, so history is kept)
export function addPrice(purchaseUnitId: string, amount: number, recordedAt: string) {
    db.priceEntries.push({ id: makeId(), purchaseUnitId, amount, recordedAt });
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

// The newest price (0 if there are none)
export function currentPrice(purchaseUnitId: string): number {
    if (pretend !== null && pretend.has(purchaseUnitId)) return pretend.get(purchaseUnitId)!;
    return currentEntry(purchaseUnitId)?.amount ?? 0;
}

// Cost things as if some prices were different (to show what a recipe cost before a price change)
//     SET the pretend prices, RUN, then always clear them again
let pretend: Map<string, number> | null = null;
export function withPrices<T>(prices: Map<string, number>, run: () => T): T {
    pretend = prices;
    try {
        return run();
    } finally {
        pretend = null;
    }
}

// FIXME: Price history view, and edit or delete a single price entry
