// ===== registerDays.ts =====
// Sales that come in from Square or Toast, one report per day ("Square 2026-11-20"):
// which days to ask for, and how to save them. (cloud/pos.ts does the asking.)
//
//     A DAY      runs 5am to 5am, like counts: a 1am drink belongs to the night before.
//                Toast already works that way. Square sends times, so we pick the hours.
//     FINISHED   a day brought in on a LATER day (the bar had closed). A day brought in while
//                it was still going is fetched again and replaced.
//     ONE COPY   a day's report always has the same id, so two phones syncing at once write
//                the same report instead of two
//
// Square days used to run midnight to midnight. Each report says which way it was made (split):
//     missing    midnight to midnight. IF it's from the last month, it's fetched again the new way
//     "night"    5am to 5am
//     "joined"   the last old day before the new ones: midnight, through 5am the NEXT day, so no
//                hours are lost or counted twice where the two ways meet
//     "kept"     midnight to midnight, and Square didn't have all its sales anymore, so it stays

import { db, commit } from "./storage";
import { DAY_TURNS_OVER } from "./inventory";
import { businessDay } from "./tonight";
import { dayOf, findById, now } from "./utils";
import { matchRecipe, type ParsedSale } from "./variance";
import type { SalesImport, SalesLine } from "./types";

export type Register = "square" | "toast";
export const REGISTER_NAMES: Record<Register, string> = { square: "Square", toast: "Toast" };

const FIRST_SYNC_DAYS = 14;
const MAX_DAYS_PER_SYNC = 31;

export interface RegisterDay {
    date: string;
    rows: ParsedSale[];
}

// What to ask the register for
export interface SyncPlan {
    start: string;
    end: string;
    fromMidnight: boolean;   // Square: also ask for midnight to 5am on the first day (see "joined")
}


// ===== Which days =====

// "2026-11-20" + 1 -> "2026-11-21" (done in UTC so clocks changing can't skip a day)
export function addDays(date: string, days: number): string {
    return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

export interface ImportedDay {
    day: string;           // the day the sales are for
    importedOn: string;    // the day it was brought in
}

// A day is finished once it was brought in on a LATER day (the bar had closed by then)
export function isFinished(d: ImportedDay): boolean {
    return d.importedOn > d.day;
}

// Which days to fetch
//     start = the day after the newest finished day, or 14 days ago the first time
//     end   = today, but at most 31 days after start (a long gap takes a few syncs)
export function daysToSync(todayDate: string, imported: ImportedDay[]): { start: string; end: string } {
    const newest = imported.filter(isFinished).reduce((a, d) => (d.day > a ? d.day : a), "");
    const start = newest ? addDays(newest, 1) : addDays(todayDate, -FIRST_SYNC_DAYS);
    return { start, end: capped(start, todayDate) };
}

function capped(start: string, todayDate: string): string {
    const cap = addDays(start, MAX_DAYS_PER_SYNC - 1);
    return cap < todayDate ? cap : todayDate;
}

// This register's day reports (not a file someone happened to call "Square sales")
export function reportsFrom(register: Register): SalesImport[] {
    return db.salesImports.filter((i) => i.name === REGISTER_NAMES[register] + " " + i.startDate && i.startDate === i.endDate);
}

// When it was brought in, by the clock its day was made with
export function imported(report: SalesImport, register: Register): ImportedDay {
    const byNight = register === "toast" || report.split === "night";
    return { day: report.startDate, importedOn: byNight ? businessDay(new Date(report.importedAt)) : dayOf(report.importedAt) };
}

// Split at midnight, and recent enough to fetch again?
function needsRedo(report: SalesImport, register: Register, todayDate: string): boolean {
    return register === "square" && report.split === undefined && report.startDate >= addDays(todayDate, 1 - MAX_DAYS_PER_SYNC);
}

// Nothing more to do for this one
function isSettled(report: SalesImport, register: Register, todayDate: string): boolean {
    if (report.split === "joined") return true;
    return !needsRedo(report, register, todayDate) && isFinished(imported(report, register));
}

// Is it a day that ended at midnight, so the next 5 hours aren't in it?
function endsAtMidnight(report: SalesImport | undefined, register: Register): boolean {
    return register === "square" && report !== undefined && (report.split === undefined || report.split === "kept");
}

// What the next sync should ask for
//     start = the day after the newest settled one, or the oldest one to redo IF that's earlier
//     IF the first day, or the one before it, was split at midnight -> start at midnight, not 5am
//     from = the days before this were just asked for, so carry on from here. (A month with no sales
//         saves no reports, so without it the next plan would be the same empty month again.)
export function planSync(register: Register, at = new Date(), from = ""): SyncPlan {
    const todayDate = businessDay(at);
    const reports = reportsFrom(register);
    const settled = reports.filter((r) => isSettled(r, register, todayDate));
    const redo = reports.filter((r) => needsRedo(r, register, todayDate)).map((r) => r.startDate).sort();
    let { start } = daysToSync(todayDate, settled.map((r) => ({ day: r.startDate, importedOn: "9999" })));
    if (redo.length > 0 && (settled.length === 0 || redo[0] < start)) start = redo[0];
    if (from > start) start = from;
    if (start > todayDate) start = todayDate;
    const on = (day: string) => reports.find((r) => r.startDate === day);
    return { start, end: capped(start, todayDate), fromMidnight: endsAtMidnight(on(start), register) || endsAtMidnight(on(addDays(start, -1)), register) };
}

// The same plan as moments in time, for Square
//     offsetMinutes tells Square's day grouping how far local time is from UTC, less 5 hours,
//     so its "midnight" is our 5am. It's different before and after the clocks change, so
//     those days are asked for separately.
//     IF the clocks go back, that night is 25 hours long: its last hour goes with the days
//     after, where the new offset still puts it on the right night
export function squareWindows(plan: SyncPlan): { start: string; end: string; offsetMinutes: number }[] {
    const moment = (day: string, hour: number) => {
        const [y, m, d] = day.split("-").map(Number);
        return new Date(y, m - 1, d, hour);
    };
    const windows: { start: string; end: string; offsetMinutes: number }[] = [];
    for (let day = plan.start; day <= plan.end; day = addDays(day, 1)) {
        const from = moment(day, DAY_TURNS_OVER);
        const next = moment(addDays(day, 1), DAY_TURNS_OVER);
        const end = next.toISOString();
        const offsetMinutes = -from.getTimezoneOffset() - DAY_TURNS_OVER * 60;
        const last = windows.at(-1);
        if (last && last.offsetMinutes === offsetMinutes) last.end = end;
        else windows.push({ start: from.toISOString(), end, offsetMinutes });
        const extraMinutes = (next.getTime() - from.getTime()) / 60000 - 24 * 60;
        if (extraMinutes > 0) {
            const turn = new Date(from.getTime() + 24 * 3600000).toISOString();
            windows.at(-1)!.end = turn;
            windows.push({ start: turn, end, offsetMinutes: offsetMinutes - extraMinutes });
        }
    }
    if (plan.fromMidnight) windows[0].start = moment(plan.start, 0).toISOString();
    return windows;
}

// Answers from several windows -> one list, each day once
export function mergeDays(answers: RegisterDay[][]): RegisterDay[] {
    const days = new Map<string, ParsedSale[]>();
    for (const day of answers.flat()) days.set(day.date, [...(days.get(day.date) ?? []), ...day.rows]);
    return [...days].map(([date, rows]) => ({ date, rows })).sort((a, b) => a.date.localeCompare(b.date));
}


// ===== Saving them =====

export const itemKey = (name: string) => name.trim().toLowerCase();

// Save what the register sent -> how many days were added or updated
//     FOR EACH day in the plan:
//         IF it's settled -> leave it
//         ELSE replace it (IF it was split at midnight and has no sales now, they all moved to
//              the night before, so it goes away)
//     Sales from before 5am on the first day belong to the night before:
//         IF that day ended at midnight -> add them to it ("joined")
//         IF there's no report for it -> they become one
//         ELSE it has them already
//     IF Square sent fewer sales than the old reports hold (a location was closed, or another
//         account is connected now) -> change nothing, mark them "kept", and return "short":
//         plan again and the sync carries on from there
export function saveDays(register: Register, plan: SyncPlan, days: RegisterDay[], at = new Date()): { added: number; redone: boolean } | "short" {
    const todayDate = businessDay(at);
    removeCopies(register);
    const rowsOn = new Map(days.map((d) => [d.date, d.rows]));
    const reportOn = new Map(reportsFrom(register).map((r) => [r.startDate, r]));
    const isOpen = (day: string) => { const r = reportOn.get(day); return r === undefined || !isSettled(r, register, todayDate); };

    // Days being redone. One dated after the plan's end is tonight after midnight, made the old way
    const redo = [...reportOn.values()].filter((r) => needsRedo(r, register, todayDate) && r.startDate >= plan.start && (r.startDate <= plan.end || plan.end === todayDate));
    if (missingSales(redo, rowsOn)) {
        for (const report of redo) report.split = "kept";
        commit();
        return "short";
    }

    const matches = matchesFrom(redo);
    const before = addDays(plan.start, -1);
    const early = rowsOn.get(before) ?? [];
    const earlier = reportOn.get(before);
    const firstWasOld = endsAtMidnight(reportOn.get(plan.start), register);
    let added = 0;

    if (plan.fromMidnight && early.length > 0) {
        if (earlier !== undefined && endsAtMidnight(earlier, register)) {
            addRows(earlier, early, matches);
            added++;
        } else if (earlier === undefined && firstWasOld) {
            replaceDay(register, before, early, matches);
            added++;
        }
    }
    if (plan.fromMidnight && earlier !== undefined && endsAtMidnight(earlier, register)) earlier.split = "joined";

    for (const report of redo) removeReport(report.id);
    for (let day = plan.start; day <= plan.end; day = addDays(day, 1)) {
        const rows = rowsOn.get(day) ?? [];
        if (rows.length === 0 || !isOpen(day)) continue;
        const old = reportOn.get(day);
        replaceDay(register, day, rows, old && !redo.includes(old) ? matchesFrom([old]) : matches);
        added++;
    }
    commit();
    return { added, redone: redo.length > 0 };
}

// Did Square leave out sales the old reports have?
//     An old day's sales are all on that night or the night before, so those must hold at least as many
function missingSales(redo: SalesImport[], rowsOn: Map<string, ParsedSale[]>): boolean {
    if (redo.length === 0) return false;
    const ids = new Set(redo.map((r) => r.id));
    const nights = new Set(redo.flatMap((r) => [r.startDate, addDays(r.startDate, -1)]));
    let had = 0, has = 0;
    for (const line of db.salesLines) if (ids.has(line.importId)) had += line.quantity;
    for (const night of nights) for (const row of rowsOn.get(night) ?? []) has += row.quantity;
    return has + 0.001 < had;
}

// The recipe each item was matched to in these reports (so a recipe renamed since stays matched)
function matchesFrom(reports: SalesImport[]): Map<string, string> {
    const ids = new Set(reports.map((r) => r.id));
    const matches = new Map<string, string>();
    for (const line of db.salesLines) {
        if (ids.has(line.importId) && findById(db.recipes, line.recipeId) !== null) matches.set(itemKey(line.itemName), line.recipeId!);
    }
    return matches;
}

function removeReport(id: string) {
    db.salesImports = db.salesImports.filter((i) => i.id !== id);
    db.salesLines = db.salesLines.filter((l) => l.importId !== id);
}

function replaceDay(register: Register, date: string, rows: ParsedSale[], matches: Map<string, string>) {
    const name = REGISTER_NAMES[register] + " " + date;
    const report: SalesImport = { id: register + "-" + date, name, startDate: date, endDate: date, importedAt: now() };
    for (const old of reportsFrom(register).filter((r) => r.startDate === date)) {
        if (old.refundsThrough) report.refundsThrough = old.refundsThrough;
        removeReport(old.id);
    }
    if (register === "square") report.split = "night";
    db.salesImports.push(report);
    addRows(report, rows, matches);
}

// Add sales to a report, one line per item
//     A match picked by hand (posLinks) wins, then the one it had, then a recipe with that name
function addRows(report: SalesImport, rows: ParsedSale[], matches: Map<string, string>) {
    const lines = new Map<string, SalesLine>();
    for (const line of db.salesLines) if (line.importId === report.id) lines.set(itemKey(line.itemName), line);
    for (const row of rows) {
        const key = itemKey(row.itemName);
        if (key === "") continue;
        let line = lines.get(key);
        if (line === undefined) {
            const picked = db.posLinks.some((l) => l.posName === key);
            const recipeId = picked ? matchRecipe(key).recipeId : matches.get(key) ?? matchRecipe(key).recipeId;
            line = { id: report.id + "-" + key, importId: report.id, itemName: row.itemName.trim(), quantity: 0, revenue: 0, recipeId };
            lines.set(key, line);
            db.salesLines.push(line);
        }
        line.quantity += row.quantity;
        line.revenue = Math.round((line.revenue + row.revenue) * 100) / 100;
        if (row.refunded) line.refunded = Math.round(((line.refunded ?? 0) + row.refunded) * 100) / 100;
        for (const [addOn, count] of Object.entries(row.addOns ?? {})) {
            line.addOns = { ...line.addOns, [addOn]: (line.addOns?.[addOn] ?? 0) + count };
        }
    }
}

// The same day twice (two phones synced at once, before days had one id): keep one
//     the new way first, then the one brought in last; every phone picks the same one
function removeCopies(register: Register) {
    const best = new Map<string, SalesImport>();
    const rank = (r: SalesImport) => (r.split === undefined ? "0" : "1") + r.importedAt + r.id;
    for (const report of reportsFrom(register)) {
        const other = best.get(report.startDate);
        if (other === undefined) {
            best.set(report.startDate, report);
            continue;
        }
        const [keep, drop] = rank(report) > rank(other) ? [report, other] : [other, report];
        best.set(report.startDate, keep);
        removeReport(drop.id);
    }
}
