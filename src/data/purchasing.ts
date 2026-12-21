// ===== purchasing.ts =====
// Orders and invoices.
//
//     ORDER    draft -> sent -> received        what you asked the vendor for
//     INVOICE  unreconciled -> reconciled -> approved
//              what they actually delivered and charged.
//              Approving records each line's price as the new current price,
//              so recipe costs update from real invoices.
//              Free lines, credits, and prices older than the one you have don't change it.

import { db, commit } from "./storage";
import { addPrice, currentEntry, currentPrice } from "./prices";
import { allOnHand, latestClosedCount } from "./inventory";
import { packOf } from "./packSizes";
import { cameAfter, closeCount, countSinceOrder } from "./deliveries";
import { dayOf, findById, makeId, now, today } from "./utils";
import type { Invoice, InvoiceLine, InvoiceStatus, Order, OrderStatus, PurchaseUnit } from "./types";


// ===== Orders =====

export function createOrder(vendorId: string): string {
    const order: Order = { id: makeId(), vendorId, status: "draft", createdAt: today(), note: "" };
    db.orders.push(order);
    commit();
    return order.id;
}

export function updateOrder(orderId: string, changes: Partial<Order>) {
    const order = findById(db.orders, orderId);
    if (order === null) return;
    Object.assign(order, changes);
    commit();
}

export function setOrderStatus(orderId: string, status: OrderStatus) {
    updateOrder(orderId, { status });
}

export function deleteOrder(orderId: string) {
    db.orders = db.orders.filter((o) => o.id !== orderId);
    db.orderLines = db.orderLines.filter((l) => l.orderId !== orderId);
    for (const invoice of db.invoices) {
        if (invoice.orderId === orderId) invoice.orderId = null;
    }
    commit();
}

// Set how many of a purchase unit to order (0 removes the line)
export function setOrderQuantity(orderId: string, purchaseUnitId: string, quantity: number) {
    const line = db.orderLines.find((l) => l.orderId === orderId && l.purchaseUnitId === purchaseUnitId);
    if (quantity <= 0) {
        db.orderLines = db.orderLines.filter((l) => l !== line);
    } else if (line !== undefined) {
        line.quantity = quantity;
    } else {
        db.orderLines.push({ id: makeId(), orderId, purchaseUnitId, quantity });
    }
    commit();
}

// Order total at today's prices
export function orderTotal(orderId: string): number {
    let total = 0;
    for (const line of db.orderLines) {
        if (line.orderId === orderId) total += line.quantity * currentPrice(line.purchaseUnitId);
    }
    return total;
}

// Does every item on the order have a price? (IF not, the total is "at least")
export function orderPriced(orderId: string): boolean {
    return db.orderLines.every((line) => line.orderId !== orderId || currentPrice(line.purchaseUnitId) > 0);
}


// ===== Suggestions from pars =====

export interface Suggestion {
    unit: PurchaseUnit;
    quantity: number;     // how many purchase units to order
    onHand: number;       // from the latest finished count
    incoming: number;     // already ordered, or delivered since that count
    par: number;
}

// Units that are already coming or came in after the latest count: format -> units
//     on order  = lines on draft or sent orders
//     delivered = invoice lines that arrived after the count (the count didn't see them; deliveries.ts)
// so ordering everything below par makes the suggestions go away
//     Picks out the orders and invoices that matter first, then reads each line once: years of old ones stay quick
export function allIncoming(): Map<string, number> {
    const latest = latestClosedCount();
    const coming = new Set(db.orders.filter((o) => o.status === "draft" || o.status === "sent").map((o) => o.id));
    const arrived = new Set(latest === null ? [] : db.invoices.filter((i) => cameAfter(i, latest)).map((i) => i.id));
    const total = new Map<string, number>();
    const add = (unit: PurchaseUnit | null, units: (unit: PurchaseUnit) => number) => {
        if (unit !== null) total.set(unit.formatId, (total.get(unit.formatId) ?? 0) + units(unit));
    };
    for (const line of db.orderLines) {
        if (coming.has(line.orderId)) add(findById(db.purchaseUnits, line.purchaseUnitId), (unit) => line.quantity * unit.unitAmount);
    }
    for (const line of db.invoiceLines) {
        if (arrived.has(line.invoiceId)) add(findById(db.purchaseUnits, line.purchaseUnitId), () => line.quantity * packOf(line));
    }
    return total;
}

// The same for one format
export function incomingUnits(formatId: string): number {
    return allIncoming().get(formatId) ?? 0;
}

// The purchase unit to reorder a format with, from one vendor
//     the ingredient's house choice IF it's from this vendor, ELSE the biggest pack they sell
function reorderUnit(formatId: string, vendorId: string): PurchaseUnit | null {
    const format = findById(db.formats, formatId);
    const product = findById(db.products, format?.productId ?? null);
    const ingredient = findById(db.ingredients, product?.ingredientId ?? null);
    let best: PurchaseUnit | null = null;
    for (const unit of db.purchaseUnits) {
        if (unit.formatId !== formatId || unit.vendorId !== vendorId) continue;
        if (ingredient !== null && ingredient.housePurchaseUnitId === unit.id) return unit;
        if (best === null || unit.unitAmount > best.unitAmount) best = unit;
    }
    return best;
}

// What to order, per vendor, to bring everything back up to par
//     FOR each format with a par that's below par on the latest closed count:
//         need = par - on hand - already incoming
//         order enough purchase units to cover it (rounded up)
//     A format sold by several vendors goes to the vendor of the house choice, else the first one
export function suggestions(): Map<string, Suggestion[]> {
    const byVendor = new Map<string, Suggestion[]>();
    const shelf = allOnHand();
    if (shelf === null) return byVendor;
    const coming = allIncoming();
    for (const format of db.formats) {
        if (format.par === null || format.par <= 0) continue;
        const have = shelf.get(format.id) ?? 0;
        const incoming = coming.get(format.id) ?? 0;
        if (have + incoming >= format.par) continue;
        const vendorIds = vendorsFor(format.id);
        if (vendorIds.length === 0) continue;
        const unit = reorderUnit(format.id, vendorIds[0]);
        if (unit === null || unit.unitAmount <= 0) continue;
        const quantity = Math.ceil((format.par - have - incoming) / unit.unitAmount);
        const list = byVendor.get(unit.vendorId!) ?? [];
        list.push({ unit, quantity, onHand: have, incoming, par: format.par });
        byVendor.set(unit.vendorId!, list);
    }
    return byVendor;
}

// Vendors that sell a format, house choice's vendor first
function vendorsFor(formatId: string): string[] {
    const format = findById(db.formats, formatId);
    const product = findById(db.products, format?.productId ?? null);
    const ingredient = findById(db.ingredients, product?.ingredientId ?? null);
    const house = findById(db.purchaseUnits, ingredient?.housePurchaseUnitId ?? null);
    const ids: string[] = [];
    if (house !== null && house.formatId === formatId && house.vendorId !== null) ids.push(house.vendorId);
    for (const unit of db.purchaseUnits) {
        if (unit.formatId === formatId && unit.vendorId !== null && !ids.includes(unit.vendorId)) ids.push(unit.vendorId);
    }
    return ids;
}

// Turn the suggestions into one draft order per vendor, and return how many were made
export function createSuggestedOrders(): number {
    let made = 0;
    for (const [vendorId, list] of suggestions()) {
        const order: Order = { id: makeId(), vendorId, status: "draft", createdAt: today(), note: "Suggested from pars" };
        db.orders.push(order);
        for (const s of list) {
            db.orderLines.push({ id: makeId(), orderId: order.id, purchaseUnitId: s.unit.id, quantity: s.quantity });
        }
        made++;
    }
    if (made > 0) commit();
    return made;
}

// How many single units a quantity of purchase units is ("2 cases" -> 24 bottles)
export function unitsIn(unit: PurchaseUnit, quantity: number): number {
    return unit.unitAmount * quantity;
}


// ===== Invoices =====

export function createInvoice(vendorId: string, orderId: string | null = null): string {
    const invoice: Invoice = {
        id: makeId(), vendorId, orderId, number: "", invoiceDate: today(), status: "unreconciled", note: "", askCount: closeCount(today())
    };
    db.invoices.push(invoice);
    commit();
    return invoice.id;
}

// Mark an order received and start its invoice, filled in with the order's lines at today's prices
//     It arrived today, unless they say it was here for an earlier count (deliveries.ts)
//     Its ids come from the order's, so two phones pressing Receive make the same invoice
//     IF it was already received -> open that invoice instead of making another
export function receiveOrder(orderId: string): string | null {
    const order = findById(db.orders, orderId);
    if (order === null) return null;
    const id = "received-" + orderId;
    const already = findById(db.invoices, id) ?? (order.status === "received" ? db.invoices.find((i) => i.orderId === orderId) : undefined);
    if (already) return already.id;
    order.status = "received";
    const invoice: Invoice = {
        id, vendorId: order.vendorId, orderId, number: "", invoiceDate: today(), status: "unreconciled", note: "",
        arrivedOn: today(), askCount: countSinceOrder(order)
    };
    db.invoices.push(invoice);
    for (const line of db.orderLines.filter((l) => l.orderId === orderId)) {
        db.invoiceLines.push({
            id: "received-" + line.id, invoiceId: invoice.id, purchaseUnitId: line.purchaseUnitId,
            quantity: line.quantity, unitPrice: currentPrice(line.purchaseUnitId)
        });
    }
    commit();
    return invoice.id;
}

// Change an invoice that isn't approved yet
//     IF its date changed and nobody's said when it arrived, check again whether that's clear
export function updateInvoice(invoiceId: string, changes: Partial<Invoice>) {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null || invoice.status === "approved") return;
    Object.assign(invoice, changes);
    if (changes.invoiceDate !== undefined && invoice.arrivedOn === undefined) {
        invoice.askCount = closeCount(invoice.invoiceDate);
        delete invoice.arrived;
    }
    commit();
}

export function deleteInvoice(invoiceId: string) {
    db.invoices = db.invoices.filter((i) => i.id !== invoiceId);
    db.invoiceLines = db.invoiceLines.filter((l) => l.invoiceId !== invoiceId);
    db.invoiceCharges = db.invoiceCharges.filter((c) => c.invoiceId !== invoiceId);
    commit();
}

// Add a line (starts at today's price) to an invoice that isn't approved yet
export function addInvoiceLine(invoiceId: string, purchaseUnitId: string) {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null || invoice.status === "approved") return;
    db.invoiceLines.push({ id: makeId(), invoiceId, purchaseUnitId, quantity: 1, unitPrice: currentPrice(purchaseUnitId) });
    commit();
}

export function updateInvoiceLine(lineId: string, changes: { quantity?: number; unitPrice?: number }) {
    const line = findById(db.invoiceLines, lineId);
    const invoice = findById(db.invoices, line?.invoiceId ?? null);
    if (line === null || invoice === null || invoice.status === "approved") return;
    Object.assign(line, changes);
    commit();
}

export function removeInvoiceLine(lineId: string) {
    db.invoiceLines = db.invoiceLines.filter((l) => l.id !== lineId);
    commit();
}

// ===== Charges: money that isn't a product (fees, deposits, subscriptions, credits) =====

export function addInvoiceCharge(invoiceId: string, description = "", amount = 0): string | null {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null || invoice.status === "approved") return null;
    const id = makeId();
    db.invoiceCharges.push({ id, invoiceId, description, amount });
    commit();
    return id;
}

export function updateInvoiceCharge(chargeId: string, changes: { description?: string; amount?: number }) {
    const charge = findById(db.invoiceCharges, chargeId);
    const invoice = findById(db.invoices, charge?.invoiceId ?? null);
    if (charge === null || invoice === null || invoice.status === "approved") return;
    Object.assign(charge, changes);
    commit();
}

export function removeInvoiceCharge(chargeId: string) {
    db.invoiceCharges = db.invoiceCharges.filter((c) => c.id !== chargeId);
    commit();
}

// Products only (what inventory and cost of goods use)
export function invoiceProductsTotal(invoiceId: string): number {
    let total = 0;
    for (const line of db.invoiceLines) {
        if (line.invoiceId === invoiceId) total += line.quantity * line.unitPrice;
    }
    return total;
}

export function invoiceChargesTotal(invoiceId: string): number {
    let total = 0;
    for (const charge of db.invoiceCharges) {
        if (charge.invoiceId === invoiceId) total += charge.amount;
    }
    return total;
}

// What the invoice says to pay: products + charges
export function invoiceTotal(invoiceId: string): number {
    return invoiceProductsTotal(invoiceId) + invoiceChargesTotal(invoiceId);
}

// Move an invoice between unreconciled and reconciled (approved is final)
export function setInvoiceStatus(invoiceId: string, status: Exclude<InvoiceStatus, "approved">) {
    updateInvoice(invoiceId, { status });
}

// The day we last knew what an item cost ("" = never)
//     the latest dated approved invoice that charged for it
//     OR the day its current price was typed, IF that's later
//         A price that came from an invoice counts as that invoice's date, not the day it was approved:
//         approving last week's paperwork late doesn't make it newer than this week's delivery
//         Only an APPROVED one: receiving an order fills in today's prices, and that isn't news
//     An invoice dated in the future is a typo: it can't block every delivery until then
function lastPricedOn(purchaseUnitId: string): string {
    const entry = currentEntry(purchaseUnitId);
    const price = currentPrice(purchaseUnitId);
    const size = findById(db.purchaseUnits, purchaseUnitId)?.unitAmount ?? 1;
    const entryDay = entry === null ? "" : dayOf(entry.recordedAt);
    let latest = "";
    let fromInvoice = false;
    for (const line of db.invoiceLines) {
        if (line.purchaseUnitId !== purchaseUnitId || !setsPrice(line)) continue;
        const invoice = findById(db.invoices, line.invoiceId);
        if (invoice === null || invoice.status !== "approved" || invoice.invoiceDate > today()) continue;
        // (compared in today's case size: $210 for 12 is the same price as $105 for 6)
        if (entry !== null && Math.abs(line.unitPrice * size / packOf(line) - price) < 0.0051 && invoice.invoiceDate <= entryDay) fromInvoice = true;
        if (invoice.invoiceDate > latest) latest = invoice.invoiceDate;
    }
    return !fromInvoice && entryDay > latest ? entryDay : latest;
}

// Free lines ($0) and credits (a minus) say nothing about what the item costs
function setsPrice(line: InvoiceLine): boolean {
    return line.unitPrice > 0 && line.quantity >= 0;
}

// What approving would do with one line's price
//     "new"   it becomes the current price        "same"  it already is
//     "free"  $0 or a credit: the price stays     "old"   we have a newer price: that one stays
export type LinePrice = "new" | "same" | "free" | "old";

export function linePrice(line: InvoiceLine): LinePrice {
    if (!setsPrice(line)) return "free";
    if (Math.abs(line.unitPrice - currentPrice(line.purchaseUnitId)) < 0.005) return "same";
    const invoice = findById(db.invoices, line.invoiceId);
    return invoice !== null && invoice.invoiceDate < lastPricedOn(line.purchaseUnitId) ? "old" : "new";
}

// The prices approving an invoice would record: purchase unit -> price
//     IF an item is on it twice, the last line wins
export function newPrices(invoiceId: string): Map<string, number> {
    const prices = new Map<string, number>();
    for (const line of db.invoiceLines) {
        if (line.invoiceId !== invoiceId) continue;
        const price = linePrice(line);
        if (price === "new") prices.set(line.purchaseUnitId, line.unitPrice);
        if (price === "same") prices.delete(line.purchaseUnitId);
    }
    return prices;
}

// Approve an invoice
//     Record its new prices (see linePrice), save each line's case size, then lock it.
//     Returns how many prices changed.
export function approveInvoice(invoiceId: string): number {
    const invoice = findById(db.invoices, invoiceId);
    if (invoice === null || invoice.status === "approved") return 0;
    const prices = newPrices(invoiceId);   // all worked out before any of them changes
    const when = now();
    for (const [purchaseUnitId, price] of prices) addPrice(purchaseUnitId, price, when);
    for (const line of db.invoiceLines) {
        if (line.invoiceId === invoiceId) line.unitAmount = packOf(line);
    }
    invoice.status = "approved";
    commit();
    return prices.size;
}
