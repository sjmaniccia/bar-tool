// ===== glance.ts =====
// The live numbers on Home's tiles, the Tonight page and the section hubs
// (pages/Hub.tsx): small questions with quick answers, all from the data already here.
//
//     prepLeft        4 of 9 still to make today
//     openCount       the count somebody started and hasn't finished
//     ordersToSend    drafts, with their vendors' names
//     invoicesWaiting scanned or typed in, not approved yet
//     stockLine       the one thing in Stock that most needs someone (Home's Stock tile)
//     wasteThisWeek   entries since Sunday
//     eventsAhead     planned events from today on, soonest first
//     weekDays        this week, Sunday to Saturday, and what's on each day (the week strip)

import { prepRows, prepState } from "./prep";
import { businessDay } from "./tonight";
import { byCountTime } from "./inventory";
import { upcomingHolidays } from "./holidays";
import { staffCanSee } from "./visibility";
import { t } from "../language";
import type { Database, EventPlan, Invoice, Order, StockCount } from "./types";

// staff: only the preps they can open, like the Prep page
export function prepLeft(data: Database, staff = false, day = businessDay()): { left: number; total: number; next: string[] } {
    const rows = prepRows(prepState(day, data)).filter((r) => (r.batches > 0 || r.done) && (!staff || staffCanSee(r.recipe)));
    const left = rows.filter((r) => !r.done);
    return { left: left.length, total: rows.length, next: left.slice(0, 3).map((r) => r.recipe.name) };
}

export function openCount(data: Database): StockCount | null {
    const open = data.stockCounts.filter((c) => c.status === "open").sort(byCountTime);
    return open[open.length - 1] ?? null;
}

export function lastClosedCount(data: Database): StockCount | null {
    const closed = data.stockCounts.filter((c) => c.status === "closed").sort(byCountTime);
    return closed[closed.length - 1] ?? null;
}

export function ordersToSend(data: Database): { orders: Order[]; vendors: string[] } {
    const orders = data.orders.filter((o) => o.status === "draft");
    const vendors = orders.map((o) => data.vendors.find((v) => v.id === o.vendorId)?.companyName ?? "").filter(Boolean);
    return { orders, vendors };
}

export function invoicesWaiting(data: Database): { invoices: Invoice[]; vendors: string[] } {
    const invoices = data.invoices.filter((i) => i.status !== "approved");
    const vendors = [...new Set(invoices.map((i) => data.vendors.find((v) => v.id === i.vendorId)?.companyName ?? "").filter(Boolean))];
    return { invoices, vendors };
}

const COUNT_EVERY = 7;     // days after a count before the next one is due

// What to say about Stock, in a few words: the first of these that's true
//     invoices to approve, a count left open  -> orange, they're holding things up
//     orders to send, a count that's due      -> just said
//     nothing waiting                         -> what Stock is for
export function stockLine(data: Database, day = businessDay()): { text: string; warn: boolean } {
    const invoices = invoicesWaiting(data).invoices.length;
    if (invoices > 0) return { text: t(invoices === 1 ? "{n} invoice to approve" : "{n} invoices to approve", { n: invoices }), warn: true };
    if (openCount(data)) return { text: t("Finish the count"), warn: true };
    const orders = ordersToSend(data).orders.length;
    if (orders > 0) return { text: orders === 1 ? t("An order is ready") : t("{n} orders are ready", { n: orders }), warn: false };
    const last = lastClosedCount(data);
    if (last && Date.parse(day) - Date.parse(last.countedAt.slice(0, 10)) >= COUNT_EVERY * 86400000) return { text: t("A count is due"), warn: false };
    return { text: t("Count, order, invoices"), warn: false };
}

// "YYYY-MM-DD" of the Sunday that starts the week holding this day
export function weekStart(day: string): string {
    const d = new Date(day + "T12:00:00");
    d.setDate(d.getDate() - d.getDay());
    return isoDay(d);
}

export function wasteThisWeek(data: Database, day = businessDay()): number {
    const from = weekStart(day);
    return data.wasteEntries.filter((w) => w.date >= from && w.date <= day).length;
}

export function eventsAhead(data: Database, day = businessDay()): EventPlan[] {
    return data.events.filter((e) => e.date >= day).sort((a, b) => a.date.localeCompare(b.date));
}

// ===== The week strip =====

export interface WeekDay {
    date: string;           // "2026-12-06"
    letter: string;         // "S"
    day: number;            // 6
    today: boolean;
    past: boolean;
    what: string[];         // "Repeal Day", "Smith wedding", "2 pre-shift notes"
}

// Sunday to Saturday around today, with the events, holidays and today's notes on each day
export function weekDays(data: Database, day = businessDay(), notesToday = 0): WeekDay[] {
    const start = new Date(weekStart(day) + "T12:00:00");
    const holidays = upcomingHolidays(weekStart(day), 7).filter((h) => !h.holiday.fun);     // the big days only
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const date = isoDay(d);
        const what = [
            ...data.events.filter((e) => e.date === date).map((e) => e.name),
            ...holidays.filter((h) => h.date === date).map((h) => t(h.holiday.name)),
            ...(date === day && notesToday > 0 ? [t(notesToday === 1 ? "{n} pre-shift note" : "{n} pre-shift notes", { n: notesToday })] : [])
        ];
        return { date, letter: t("SMTWTFS")[i], day: d.getDate(), today: date === day, past: date < day, what };
    });
}

function isoDay(d: Date): string {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
