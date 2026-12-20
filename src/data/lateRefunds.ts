// ===== lateRefunds.ts =====
// A refund made after its night was already brought in from Toast (a guest calls the next day).
// Toast keeps it on the original order, so it comes off the night of the sale, like any other.
//
//     1. WHICH DAYS TO CHECK   from the last day checked, through today. Never checked -> the last month
//     2. WHICH NIGHTS          the ones Toast names that are here, and refunded since they came in
//     3. SAVE                  only the refund amounts. What was sold and its recipes stay as they are
//
// How far we've checked is kept on a report (refundsThrough), so every phone knows it, and
// it only moves up once everything was saved. (cloud/pos.ts does the asking.)

import { addDays, imported, isFinished, itemKey, reportsFrom, type RegisterDay } from "./registerDays";
import { commit, db } from "./storage";
import { businessDay } from "./tonight";
import type { ParsedSale } from "./variance";

const LOOK_BACK_DAYS = 30;      // the first time
const MOST_DAYS = 92;           // after a long time away: refunds older than this are left
const WEEK = 7;                 // the server checks at most this many days per request

export interface RefundedNight {
    night: string;
    refundedAt: string | null;      // null = Toast didn't say when
}

interface Days { start: string; end: string }

// The days to ask about, a week at a time
//     The last day checked is asked about again: more refunds can come later that same day
export function refundDays(at = new Date()): { weeks: Days[]; through: string } {
    const through = businessDay(at);
    const checked = reportsFrom("toast").reduce((newest, r) => ((r.refundsThrough ?? "") > newest ? r.refundsThrough! : newest), "");
    const oldest = addDays(through, -MOST_DAYS);
    let start = checked || addDays(through, -LOOK_BACK_DAYS);
    if (start < oldest) start = oldest;
    if (start > through) start = through;
    const weeks: Days[] = [];
    for (let day = start; day <= through; day = addDays(day, WEEK)) {
        const end = addDays(day, WEEK - 1);
        weeks.push({ start: day, end: end < through ? end : through });
    }
    return { weeks, through };
}

// The nights to fetch again, with nights in a row joined into one request
//     SKIP a night that isn't here (deleted, or from before Toast was connected)
//     SKIP one that isn't finished: every sync fetches that again anyway
//     SKIP one brought in well after its refund: the refund was already in it
export function nightsToCheck(found: RefundedNight[]): Days[] {
    const HOUR = 3600000;
    const reports = new Map(reportsFrom("toast").map((r) => [r.startDate, r]));
    const nights = new Set<string>();
    for (const { night, refundedAt } of found) {
        const report = reports.get(night);
        if (report === undefined || !isFinished(imported(report, "toast"))) continue;
        if (refundedAt !== null && Date.parse(report.importedAt) > Date.parse(refundedAt) + HOUR) continue;
        nights.add(night);
    }
    const groups: Days[] = [];
    for (const night of [...nights].sort()) {
        const last = groups.at(-1);
        if (last && addDays(last.end, 1) === night && addDays(last.start, WEEK) > night) last.end = night;
        else groups.push({ start: night, end: night });
    }
    return groups;
}

// Put the refunds on the nights' reports -> how many nights changed
//     IF a night's answer doesn't look like the report (another Toast location is connected now)
//         -> leave it alone
export function saveLateRefunds(start: string, end: string, days: RegisterDay[]): number {
    let changed = 0;
    for (const report of reportsFrom("toast")) {
        const day = days.find((d) => d.date === report.startDate);
        if (day === undefined || report.startDate < start || report.startDate > end) continue;
        const lines = new Map(db.salesLines.filter((l) => l.importId === report.id).map((l) => [itemKey(l.itemName), l]));
        const rows = byItem(day.rows);
        const sold = [...rows].filter(([, r]) => r.quantity !== 0 || r.revenue !== 0);
        const same = sold.filter(([key]) => lines.has(key)).length;
        const unknown = sold.some(([key, r]) => r.refunded && !lines.has(key));
        if (unknown || same * 2 < sold.length || sold.length === 0) continue;

        let touched = false;
        for (const [key, row] of rows) {
            if (lines.has(key) || !row.refunded) continue;
            db.salesLines.push({ id: report.id + "-" + key, importId: report.id, itemName: row.itemName.trim(), quantity: 0, revenue: 0, refunded: row.refunded, recipeId: null });
            touched = true;
        }
        for (const [key, line] of lines) {
            const refunded = rows.get(key)?.refunded ?? 0;
            if ((line.refunded ?? 0) === refunded) continue;
            line.refunded = refunded;
            touched = true;
            // A refund with no item that Toast has since put on one: nothing is left on this line
            if (refunded === 0 && line.quantity === 0 && line.revenue === 0) db.salesLines = db.salesLines.filter((l) => l !== line);
        }
        if (touched) changed++;
    }
    if (changed > 0) commit();
    return changed;
}

// One row per item, the way reports keep them ("Daiquiri" and "daiquiri " are the same)
function byItem(rows: ParsedSale[]): Map<string, ParsedSale> {
    const items = new Map<string, ParsedSale>();
    for (const row of rows) {
        const key = itemKey(row.itemName);
        if (key === "") continue;
        const item = items.get(key) ?? { itemName: row.itemName, quantity: 0, revenue: 0, refunded: 0 };
        item.quantity += row.quantity;
        item.revenue += row.revenue;
        item.refunded = Math.round(((item.refunded ?? 0) + (row.refunded ?? 0)) * 100) / 100;
        items.set(key, item);
    }
    return items;
}

// Everything through this day is checked and saved: remember it on the newest finished night
export function refundsChecked(through: string) {
    const finished = reportsFrom("toast").filter((r) => isFinished(imported(r, "toast")));
    const newest = finished.reduce((a, r) => (a === null || r.startDate > a.startDate ? r : a), null as (typeof finished)[number] | null);
    if (newest === null || newest.refundsThrough === through) return;
    newest.refundsThrough = through;
    commit();
}
