// ===== toast-orders.ts =====
// Turns Toast orders into sales per day: "Daiquiri, 18 sold, $198" for each day.
// No network or Supabase in here, so the app's tests can check it.
//
//     FOR each order (skip voided or deleted ones):
//         its day = Toast's own business date (Toast closes the day at its closeout hour,
//                   4am unless changed, so a 1am sale counts on the night before)
//         FOR each check, FOR each item on it (skip voided ones, gift cards, house-account payments):
//             add its quantity and money to that day's total for that item
//     Money = Toast's "price": after discounts, with modifiers, before tax (matches net sales)
//
//     ADD-ONS    Toast's modifiers ("Double", "Make it Tito's") come along with their drink, as a
//               count per name. Their money is already in the drink's price, so they add none.
//               Toast gives a modifier the same quantity as its drink (2 doubles on 2 drinks = 2).
//
//     REFUNDS    Toast keeps these on the original order, so they count on the night of the sale.
//                Only the money comes off (refunded). The quantity sold stays, because the drink
//                was poured, and Toast doesn't say how many of them were refunded anyway.
//                Money given back without picking an item gets its own row (see noItemRefund).
//                One made after the night was brought in: toast-refunds.ts finds the night again.

// Money given back for one item (dollars). refundAmount includes its modifiers, not tax
export interface ToastRefundDetails {
    refundAmount?: number;
    taxRefundAmount?: number;
}

export interface ToastPayment {
    amount?: number;            // without the tip
    paymentStatus?: string;
    refund?: { refundAmount?: number } | null;     // without the tip
}

export interface ToastSelection {
    displayName?: string;
    quantity?: number;
    price?: number;             // dollars, after discounts, before tax
    voided?: boolean;
    selectionType?: string;     // NONE, OPEN_ITEM, TOAST_CARD_SELL, ...
    refundDetails?: ToastRefundDetails | null;
    modifiers?: ToastSelection[];
}

export interface ToastCheck {
    voided?: boolean;
    deleted?: boolean;
    selections?: ToastSelection[];
    amount?: number;            // before tax and tip
    taxAmount?: number;
    payments?: ToastPayment[];
    appliedServiceCharges?: { refundDetails?: ToastRefundDetails | null }[];
}

export interface ToastOrder {
    guid?: string;
    businessDate?: number;      // 20261120
    voided?: boolean;
    deleted?: boolean;
    checks?: ToastCheck[];
}

export interface SaleRow {
    itemName: string;
    quantity: number;
    revenue: number;    // dollars, before refunds
    refunded?: number;  // dollars given back (missing = none)
    addOns?: Record<string, number>;   // add-on name -> how many (missing = none)
}

// The row for money given back without saying which item (the app knows this name too, variance.ts)
export const NO_ITEM = "Refund (no item)";

export interface DaySales {
    date: string;       // "2026-11-20", the bar's business day
    orders: number;
    rows: SaleRow[];
}

// Not drinks or food: selling a gift card, paying off a house account
const NOT_SALES = new Set(["TOAST_CARD_SELL", "TOAST_CARD_RELOAD", "HOUSE_ACCOUNT_PAY_BALANCE"]);

// 20261120 -> "2026-11-20"
export function businessDay(date: number): string {
    const s = String(date);
    return s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8);
}

// "2026-11-20" -> "20261120"
export function toastDate(day: string): string {
    return day.replaceAll("-", "");
}

// What was given back for one item: before tax, and with it
//     IF the item itself has no refund -> add up its modifiers' (an add-on refunded by itself)
function itemRefund(line: ToastSelection): { money: number; withTax: number } {
    const details = line.refundDetails ? [line.refundDetails] : (line.modifiers ?? []).map((m) => m.refundDetails);
    let money = 0, tax = 0;
    for (const d of details) {
        money += d?.refundAmount ?? 0;
        tax += d?.taxRefundAmount ?? 0;
    }
    return { money, withTax: money + tax };
}

// Money given back on a check without picking an item, before tax
//     given back = what the payments refunded, less what's already on items and service charges
//     IF an item was voided and its money returned, that sale is already left out, so it can't
//     come off again: never more than (what the check says is owed) - (what the bar kept)
const NOT_PAID = new Set(["VOIDED", "PROCESSING_VOID", "CANCELLED", "DENIED", "ERROR", "ERROR_NETWORK"]);

function noItemRefund(check: ToastCheck): number {
    const payments = (check.payments ?? []).filter((p) => !NOT_PAID.has(p.paymentStatus ?? ""));
    const paid = payments.reduce((sum, p) => sum + (p.amount ?? 0), 0);
    const givenBack = payments.reduce((sum, p) => sum + (p.refund?.refundAmount ?? 0), 0);
    if (givenBack <= 0 || check.amount === undefined) return 0;
    let explained = 0;
    for (const line of check.selections ?? []) if (!line.voided) explained += itemRefund(line).withTax;
    for (const charge of check.appliedServiceCharges ?? []) {
        explained += (charge.refundDetails?.refundAmount ?? 0) + (charge.refundDetails?.taxRefundAmount ?? 0);
    }
    const total = check.amount + (check.taxAmount ?? 0);
    const left = Math.min(givenBack - explained, total - explained - (paid - givenBack));
    if (left < 0.005 || total <= 0) return 0;
    return left * check.amount / total;
}

// Every add-on on an item, and the ones on those (a modifier can have its own), by name
//     voided ones were taken off the drink, so they don't count
export function addOnsOf(line: ToastSelection, into: Record<string, number>) {
    const waiting = [...(line.modifiers ?? [])];
    while (waiting.length > 0) {
        const modifier = waiting.pop()!;
        if (modifier.voided) continue;
        const name = (modifier.displayName ?? "").trim();
        const quantity = modifier.quantity ?? line.quantity ?? 0;
        if (name !== "" && quantity > 0) into[name] = (into[name] ?? 0) + quantity;
        waiting.push(...(modifier.modifiers ?? []));
    }
}

function toCents(row: SaleRow): SaleRow {
    const rounded = { ...row, revenue: Math.round(row.revenue * 100) / 100 };
    if (row.refunded !== undefined) rounded.refunded = Math.round(row.refunded * 100) / 100;
    return rounded;
}

// Group every order's items by business day, then by item name
//     The same order can come back twice (paging); it's counted once
export function salesByDay(orders: ToastOrder[]): DaySales[] {
    const seen = new Set<string>();
    const days = new Map<string, { orders: number; items: Map<string, SaleRow> }>();
    for (const order of orders) {
        if (order.voided || order.deleted || !order.businessDate) continue;
        if (order.guid) {
            if (seen.has(order.guid)) continue;
            seen.add(order.guid);
        }
        const date = businessDay(order.businessDate);
        let day = days.get(date);
        if (!day) {
            day = { orders: 0, items: new Map() };
            days.set(date, day);
        }
        day.orders++;
        for (const check of order.checks ?? []) {
            if (check.voided || check.deleted) continue;
            for (const line of check.selections ?? []) {
                if (line.voided || NOT_SALES.has(line.selectionType ?? "")) continue;
                const name = (line.displayName ?? "").trim() || (line.selectionType === "OPEN_ITEM" ? "Open item" : "Unnamed item");
                const row = day.items.get(name) ?? { itemName: name, quantity: 0, revenue: 0 };
                row.quantity += line.quantity ?? 0;
                row.revenue += line.price ?? 0;
                const { money } = itemRefund(line);
                if (money > 0) row.refunded = (row.refunded ?? 0) + money;
                const addOns = row.addOns ?? {};
                addOnsOf(line, addOns);
                if (Object.keys(addOns).length > 0) row.addOns = addOns;
                day.items.set(name, row);
            }
            const other = noItemRefund(check);
            if (other > 0) {
                const row = day.items.get(NO_ITEM) ?? { itemName: NO_ITEM, quantity: 0, revenue: 0 };
                row.refunded = (row.refunded ?? 0) + other;
                day.items.set(NO_ITEM, row);
            }
        }
    }
    return [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, day]) => ({
            date,
            orders: day.orders,
            rows: [...day.items.values()].map(toCents)
        }));
}

// Only Toast's own API servers, so a pasted address can't send the keys anywhere else
//     "https://ws-api.toasttab.com/" or "ws-api.toasttab.com" -> "https://ws-api.toasttab.com"
//     anything not ending in .toasttab.com -> null
export function toastHost(pasted: string): string | null {
    let text = pasted.trim();
    if (text === "") text = "ws-api.toasttab.com";
    if (!/^https?:\/\//i.test(text)) text = "https://" + text;
    try {
        const url = new URL(text);
        if (url.protocol !== "https:" || !/(^|\.)toasttab\.com$/i.test(url.hostname)) return null;
        return "https://" + url.hostname.toLowerCase();
    } catch {
        return null;
    }
}

// Toast location IDs look like "a1b2c3d4-...": 36 characters
export function isGuid(text: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text.trim());
}
