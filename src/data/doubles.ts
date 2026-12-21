// ===== doubles.ts =====
// One delivery, two invoices: finding them, and making them one.
// Two invoices for the same delivery count its bottles twice, which looks like missing stock.
//
//     HOW IT HAPPENS
//         "Receive delivery" starts an invoice from the order, then someone scans the paper for it
//         the same paper is scanned twice (the vendor's number is the same)
//     Only a person knows for sure: one order can really come in two deliveries with two invoices.
//     So Agave asks (components/DeliveryQuestions.tsx), and never joins them by itself.
//
//     JOINING    one invoice stays, with its own lines, prices and fees: the paper's.
//                The order, the day it arrived and the notes carry over from the other one.

import { db, commit } from "./storage";
import { arrivalDay, deliveriesToCheck } from "./deliveries";
import { formatName } from "./costing";
import { packOf } from "./packSizes";
import { invoiceTotal } from "./purchasing";
import { findById, formatMoney } from "./utils";
import type { Invoice } from "./types";
import { t } from "../language";

const DAYS_APART = 6;             // paper and delivery: under a week, so a weekly order isn't mistaken for the last one
const SAME_NUMBER_DAYS = 60;      // some small vendors start their numbers over
const SCANNED = "Scanned from a photo.";     // how a scanned invoice's note starts (invoiceScan.ts)


// ===== Finding them =====

// "#0044-71 " -> "0044-71"
const cleanNumber = (number: string) => number.trim().replace(/^#\s*/, "").toUpperCase();
const daysBetween = (a: string, b: string) => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000;

export function sameNumber(a: Invoice, b: Invoice): boolean {
    return cleanNumber(a.number) !== "" && cleanNumber(a.number) === cleanNumber(b.number);
}

// An invoice this vendor already has with this number (checked before saving a scan)
export function invoiceWithNumber(vendorId: string | null, number: string, date: string): Invoice | null {
    if (vendorId === null || cleanNumber(number) === "") return null;
    return db.invoices.find((i) => i.vendorId === vendorId && cleanNumber(i.number) === cleanNumber(number)
        && (date === "" || daysBetween(i.invoiceDate, date) <= SAME_NUMBER_DAYS)) ?? null;
}

// How many single units of each thing are on an invoice: format -> units
function unitsOn(invoiceId: string): Map<string, number> {
    const units = new Map<string, number>();
    for (const line of db.invoiceLines) {
        const unit = line.invoiceId === invoiceId ? findById(db.purchaseUnits, line.purchaseUnitId) : null;
        if (unit !== null) units.set(unit.formatId, (units.get(unit.formatId) ?? 0) + line.quantity * packOf(line));
    }
    return units;
}

// Could these be the same delivery?
//     IF someone already said no, or they're from different vendors -> no
//     IF one is a credit (a minus) and the other a bill -> no
//     IF both have a number -> only when it's the same one
//     ELSE one was started by "Receive delivery" (it has an order, and no number yet):
//         the other is for no order yet, or the same one
//         AND it's dated within a few days, and not before the order
//         AND they have a product in common
function couldBeSame(a: Invoice, b: Invoice): boolean {
    if (a.id === b.id || a.vendorId !== b.vendorId || a.notSame?.includes(b.id) || b.notSame?.includes(a.id)) return false;
    const same = cleanNumber(a.number) !== "" && cleanNumber(b.number) !== ""
        ? sameNumber(a, b) && daysBetween(a.invoiceDate, b.invoiceDate) <= SAME_NUMBER_DAYS
        : isPaperFor(a, b) || isPaperFor(b, a);
    return same && invoiceTotal(a.id) * invoiceTotal(b.id) >= 0;
}

function isPaperFor(paper: Invoice, received: Invoice): boolean {
    if (received.orderId === null || cleanNumber(received.number) !== "") return false;
    if (paper.orderId !== null && paper.orderId !== received.orderId) return false;
    if (paper.notOrders?.includes(received.orderId)) return false;
    if (Math.min(daysBetween(paper.invoiceDate, arrivalDay(received)), daysBetween(arrivalDay(paper), arrivalDay(received))) > DAYS_APART) return false;
    const order = findById(db.orders, received.orderId);
    if (order !== null && arrivalDay(paper) < order.createdAt.slice(0, 10)) return false;
    const onPaper = unitsOn(paper.id);
    return [...unitsOn(received.id).keys()].some((formatId) => onPaper.has(formatId));
}

// The invoices that may be this one again, the best match first
//     same number, then the fewest differences, then the closest day
export function possibleDoubles(invoice: Invoice): Invoice[] {
    return db.invoices
        .filter((i) => couldBeSame(invoice, i))
        .map((other) => ({
            other, number: sameNumber(invoice, other) ? 0 : 1, off: differences(invoice, other).length,
            days: daysBetween(arrivalDay(invoice), arrivalDay(other))
        }))
        .sort((a, b) => a.number - b.number || a.off - b.off || a.days - b.days)
        .map(({ other }) => other);
}

// Everything with a question waiting, for the Orders page, newest first
//     Two that may be the same are listed once: the one entered last
export function invoicesToCheck(): Invoice[] {
    const asked = new Set(deliveriesToCheck().map((i) => i.id));
    const byVendor = new Map<string, Invoice[]>();
    for (const invoice of db.invoices) {
        const earlier = byVendor.get(invoice.vendorId) ?? [];
        if (earlier.some((i) => couldBeSame(invoice, i))) asked.add(invoice.id);
        earlier.push(invoice);
        byVendor.set(invoice.vendorId, earlier);
    }
    return db.invoices.filter((i) => asked.has(i.id)).sort((a, b) => arrivalDay(b).localeCompare(arrivalDay(a)));
}


// ===== Joining them =====

// Which one stays?
//     IF it's the same number: the approved one (it's final), ELSE the scan
//     ELSE the paper: the one with a number, ELSE the scan, ELSE the one not made from the order
//     ELSE the approved one, ELSE the first
export function whichStays(a: Invoice, b: Invoice): { stays: Invoice; goes: Invoice } {
    const approved = (i: Invoice) => i.status === "approved";
    const scanned = (i: Invoice) => i.note.startsWith(SCANNED);
    const numbered = (i: Invoice) => cleanNumber(i.number) !== "";
    const rules = sameNumber(a, b) ? [approved, scanned] : [numbered, scanned, (i: Invoice) => i.orderId === null, approved];
    for (const rule of rules) {
        if (rule(a) !== rule(b)) return rule(a) ? { stays: a, goes: b } : { stays: b, goes: a };
    }
    return db.invoices.indexOf(a) <= db.invoices.indexOf(b) ? { stays: a, goes: b } : { stays: b, goes: a };
}

export interface Difference {
    name: string;       // "Island White Rum 1000 ml bottle"
    stays: number;      // single units on the one that stays
    goes: number;
}

// What doesn't match between the two, in single units (so a case of 12 equals 12 bottles)
export function differences(a: Invoice, b: Invoice): Difference[] {
    const { stays, goes } = whichStays(a, b);
    const mine = unitsOn(stays.id), theirs = unitsOn(goes.id);
    const out: Difference[] = [];
    for (const formatId of new Set([...mine.keys(), ...theirs.keys()])) {
        const one = mine.get(formatId) ?? 0, two = theirs.get(formatId) ?? 0;
        if (Math.abs(one - two) < 0.001) continue;
        const format = findById(db.formats, formatId);
        const product = findById(db.products, format?.productId ?? null);
        out.push({ name: (product?.name ?? "?") + (format ? " " + formatName(format) : ""), stays: one, goes: two });
    }
    return out;
}

// Yes, they're the same. Returns the one that stays, and what to fix in the accounting books, IF anything
//     the order, the arrival day and the notes carry over
//     fees on the one that goes are written in the note, so nothing silently disappears
//     IF either already went to the books -> it counts as sent, so it isn't billed twice
export function joinInvoices(firstId: string, secondId: string): { id: string; books: string } | null {
    const first = findById(db.invoices, firstId);
    const second = findById(db.invoices, secondId);
    if (first === null || second === null || first === second) return null;
    const { stays, goes } = whichStays(first, second);

    let books = "";
    if (stays.exportedAt && goes.exportedAt) books = t("Both were already sent to your accounting. Delete one there.");
    else if (goes.exportedAt) {
        const [was, is] = [invoiceTotal(goes.id), invoiceTotal(stays.id)];
        if (Math.abs(was - is) > 0.005) books = t("Your accounting has {was} for this one. Change it to {is} there.", { was: formatMoney(was), is: formatMoney(is) });
        stays.exportedAt = goes.exportedAt;
    }

    const fees = db.invoiceCharges.filter((c) => c.invoiceId === goes.id);
    const kept = db.invoiceCharges.filter((c) => c.invoiceId === stays.id);
    const lost = fees.filter((f) => !kept.some((k) => Math.abs(k.amount - f.amount) < 0.005));
    const notes = [stays.note, goes.note === stays.note ? "" : goes.note.replace(SCANNED, "").trim()];
    if (lost.length > 0) notes.push("The other copy also had: " + lost.map((f) => (f.description || "Charge") + " " + formatMoney(f.amount)).join(", ") + ".");
    stays.note = notes.filter((n) => n.trim() !== "").join(" ");

    // The day it came: what was said about the one that stays, ELSE the other's
    const received = goes.orderId !== null && cleanNumber(goes.number) === "";
    if (stays.arrivedOn === undefined && stays.arrived === undefined && (received || goes.arrivedOn !== undefined)) {
        stays.arrivedOn = arrivalDay(goes);
        if (goes.arrived !== undefined) stays.arrived = goes.arrived;
        if (goes.askCount !== undefined) stays.askCount = goes.askCount;
        else delete stays.askCount;
    }
    stays.orderId ??= goes.orderId;
    const order = findById(db.orders, stays.orderId);
    if (order !== null) order.status = "received";
    const notSame = [...new Set([...(stays.notSame ?? []), ...(goes.notSame ?? [])])];
    if (notSame.length > 0) stays.notSame = notSame;

    db.invoices = db.invoices.filter((i) => i !== goes);
    db.invoiceLines = db.invoiceLines.filter((l) => l.invoiceId !== goes.id);
    db.invoiceCharges = db.invoiceCharges.filter((c) => c.invoiceId !== goes.id);
    commit();
    return { id: stays.id, books };
}

// No, they're different deliveries: don't ask about those again
export function notDoubles(invoiceId: string, otherIds: string[]) {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null) return;
    invoice.notSame = [...new Set([...(invoice.notSame ?? []), ...otherIds])];
    commit();
}
