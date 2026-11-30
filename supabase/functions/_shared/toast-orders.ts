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
// FIXME: refunds aren't subtracted yet (same as Square).

export interface ToastSelection {
    displayName?: string;
    quantity?: number;
    price?: number;             // dollars, after discounts, before tax
    voided?: boolean;
    selectionType?: string;     // NONE, OPEN_ITEM, TOAST_CARD_SELL, ...
}

export interface ToastCheck {
    voided?: boolean;
    deleted?: boolean;
    selections?: ToastSelection[];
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
    revenue: number;    // dollars
}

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
                day.items.set(name, row);
            }
        }
    }
    return [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, day]) => ({
            date,
            orders: day.orders,
            rows: [...day.items.values()].map((r) => ({ ...r, revenue: Math.round(r.revenue * 100) / 100 }))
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
