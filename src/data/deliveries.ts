// ===== deliveries.ts =====
// Did a delivery come before a count (it's on the shelf, already counted) or after it (still to add)?
// Orders, the variance report and the "not counted" warning all ask here, so they always agree.
//
//     ARRIVED    an invoice's date is what's printed on it. The delivery may have come another day,
//                so an invoice can have its own "arrived" day (missing = the invoice date)
//     SAME DAY   a count is before opening (a) or after closing (c), and a delivery is in between (b).
//                IF someone said so, it was "early" (before a) or "late" (after c)
//     ASK        only when it isn't clear (countToAskAbout), and only once
//     ORDER      an invoice that was scanned or typed in may be for an order still marked sent.
//                Until that's answered, the same bottles would count as coming twice (ordersToAskAbout)
//
// Prices and accounting use the invoice date. Only counting uses "arrived".

import { db, commit } from "./storage";
import { countPoint, latestClosedCount } from "./inventory";
import { findById, today } from "./utils";
import type { Invoice, Order, StockCount } from "./types";
import { dateStyle, t } from "../language";

const dayOfCount = (count: StockCount) => count.countedAt.slice(0, 10);
const SPOT = { early: "", day: "b", late: "d" };

// The day a delivery came: "2026-11-15"
export function arrivalDay(invoice: Invoice): string {
    return (invoice.arrivedOn ?? invoice.invoiceDate).slice(0, 10);
}

// Where it sits among the counts: "2026-11-15" < count "…15a" < "…15b" < count "…15c" < "…15d"
export function arrivalPoint(invoice: Invoice): string {
    return arrivalDay(invoice) + SPOT[invoice.arrived ?? "day"];
}

// Did it come after this count (so the count doesn't include it)?
export function cameAfter(invoice: Invoice, count: StockCount): boolean {
    return arrivalPoint(invoice) > countPoint(count);
}

// Typed into "Arrived": that settles the day, and any earlier answer was about the old day
export function setArrived(invoiceId: string, day: string) {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null || day === "") return;
    invoice.arrivedOn = day;
    delete invoice.arrived;
    delete invoice.askCount;
    commit();
}


// ===== "Was this already here when you counted?" =====

// Entering an invoice now: is there a finished count it's too close to call with? -> its id
//     IF the count was the same day as the invoice date, or the day after
//     (an invoice printed Sunday often comes Monday)
export function closeCount(invoiceDate: string): string | undefined {
    const latest = latestClosedCount();
    if (latest === null) return undefined;
    const days = (Date.parse(dayOfCount(latest)) - Date.parse(invoiceDate.slice(0, 10))) / 86400000;
    return days === 0 || days === 1 ? latest.id : undefined;
}

// Receiving an order now: has there been a count since it was ordered? -> its id
//     (it may have come days ago, and "Receive" was only pressed today)
export function countSinceOrder(order: Order): string | undefined {
    const latest = latestClosedCount();
    return latest !== null && dayOfCount(latest) > order.createdAt.slice(0, 10) ? latest.id : undefined;
}

// The count to ask about for this invoice, or null if there's nothing to ask
//     IF it was unclear when the invoice was entered -> that count
//     ELSE IF it came on the day of the latest count, and that was before opening -> that one
//         (a 10am delivery and a 1pm count: only a person knows which was first)
export function countToAskAbout(invoice: Invoice): StockCount | null {
    if (!db.invoiceLines.some((l) => l.invoiceId === invoice.id)) return null;
    const unclear = findById(db.stockCounts, invoice.askCount ?? null);
    if (unclear !== null && unclear.status === "closed") return unclear;
    const latest = latestClosedCount();
    if (latest === null || latest.when !== "open" || invoice.arrived !== undefined) return null;
    return arrivalDay(invoice) === dayOfCount(latest) ? latest : null;
}

// Answer it: put the delivery on the right side of the count (the day only moves if it has to)
export function answerArrival(invoiceId: string, countId: string, wasHere: boolean) {
    const invoice = findById(db.invoices, invoiceId);
    const count = findById(db.stockCounts, countId);
    if (invoice === null || count === null) return;
    if (cameAfter(invoice, count) === wasHere) {
        invoice.arrivedOn = dayOfCount(count);
        if (wasHere) invoice.arrived = count.when === "open" ? "early" : "day";
        else invoice.arrived = count.when === "open" ? "day" : "late";
    } else {
        invoice.arrived ??= "day";
    }
    delete invoice.askCount;
    commit();
}

// Deliveries that came on a day, to tick while finishing a before-opening count
export function deliveredOn(day: string): Invoice[] {
    return db.invoices.filter((i) => arrivalDay(i) === day && db.invoiceLines.some((l) => l.invoiceId === i.id));
}


// ===== "Is this for your Nov 16 order?" =====

// Sent orders this invoice could be for, the best match first
//     same vendor, ordered by the time it came, at least one product in common, not already said no to
export function ordersToAskAbout(invoice: Invoice): Order[] {
    if (invoice.orderId !== null) return [];
    const formatOfUnit = (unitId: string) => findById(db.purchaseUnits, unitId)?.formatId;
    const delivered = new Set(db.invoiceLines.filter((l) => l.invoiceId === invoice.id).map((l) => formatOfUnit(l.purchaseUnitId)));
    return db.orders
        .filter((o) => o.status === "sent" && o.vendorId === invoice.vendorId && o.createdAt.slice(0, 10) <= arrivalDay(invoice) && !invoice.notOrders?.includes(o.id))
        .map((order) => ({ order, same: db.orderLines.filter((l) => l.orderId === order.id && delivered.has(formatOfUnit(l.purchaseUnitId))).length }))
        .filter(({ same }) => same > 0)
        .sort((a, b) => b.same - a.same)
        .map(({ order }) => order);
}

// Yes: the order came, and this is its invoice (no second invoice is made)
export function matchOrder(invoiceId: string, orderId: string) {
    const invoice = findById(db.invoices, invoiceId);
    const order = findById(db.orders, orderId);
    if (invoice === null || order === null) return;
    invoice.orderId = order.id;
    order.status = "received";
    commit();
}

// No, none of them: don't ask about those again
export function notTheseOrders(invoiceId: string, orderIds: string[]) {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null) return;
    invoice.notOrders = [...(invoice.notOrders ?? []), ...orderIds];
    commit();
}

// Invoices with one of these questions waiting, newest first (doubles.ts adds its own for the Orders page)
export function deliveriesToCheck(): Invoice[] {
    return db.invoices
        .filter((i) => countToAskAbout(i) !== null || ordersToAskAbout(i).length > 0)
        .sort((a, b) => arrivalDay(b).localeCompare(arrivalDay(a)));
}

// "Tuesday before opening", or "Nov 3 after closing" for one from a while ago
export function countWords(count: StockCount): string {
    const day = new Date(dayOfCount(count) + "T12:00:00");
    const ago = (Date.parse(today()) - Date.parse(dayOfCount(count))) / 86400000;
    const shown = day.toLocaleDateString(dateStyle() ?? "en-US", ago < 7 ? { weekday: "long" } : { month: "short", day: "numeric" });
    return t(count.when === "open" ? "{day} before opening" : "{day} after closing", { day: shown });
}
