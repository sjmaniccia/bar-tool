// ===== square-orders.ts =====
// Turns Square orders into sales per day: "Daiquiri, 18 sold, $198" for each day.
// No network or Supabase in here, so the app's tests can check it.
//
//     FOR each completed order:
//         its day = when it closed, in the bar's local time
//         FOR each line item: add its quantity and money to that day's total for that item
//     Money = what was charged before tax: gross sales minus discounts
//     Square sends money in cents and quantities as text ("2"), so both are converted
//
//     ADD-ONS    Square's modifiers ("Double", "Make it Tito's") come along with their drink, as a
//               count per name. Their money is already in the drink's gross sales, so they add none.
//               A modifier's quantity is for ONE drink: 2 drinks with a double each = 2 doubles.
//
//     REFUNDS    Square makes a separate order for each one, holding what was given back ("returns").
//                It counts on the day it was given. A swap is one order with both: the new item
//                is sold, the old one is refunded.
//                Only the money comes off (refunded). The quantity sold stays, because the drink
//                was poured. A refund of just an amount, with no item, gets its own row.

export interface SquareMoney {
    amount?: number;    // cents
}

export interface SquareLineItem {
    name?: string;
    variation_name?: string;
    quantity?: string;
    item_type?: string;
    gross_sales_money?: SquareMoney;
    total_discount_money?: SquareMoney;
    modifiers?: { name?: string; quantity?: string }[];
}

export interface SquareReturnLine {
    name?: string;
    variation_name?: string;
    item_type?: string;
    gross_return_money?: SquareMoney;       // a positive number
    total_discount_money?: SquareMoney;
}

export interface SquareOrder {
    id?: string;
    state?: string;
    closed_at?: string;
    line_items?: SquareLineItem[];
    returns?: { return_line_items?: SquareReturnLine[] }[];
    refunds?: { status?: string }[];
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
    date: string;       // "2026-11-20", the bar's local day
    orders: number;
    rows: SaleRow[];
}

// "Margarita" + "Large" -> "Margarita (Large)"; Square's default variation "Regular" is left off
export function itemName(line: SquareLineItem | SquareReturnLine): string {
    const name = (line.name ?? "").trim() || (line.item_type === "CUSTOM_AMOUNT" ? "Custom amount" : "Unnamed item");
    const variation = (line.variation_name ?? "").trim();
    return variation === "" || /^regular$/i.test(variation) ? name : name + " (" + variation + ")";
}

// Did the money really go back? (no, IF every refund on the order was turned down)
function refundWentThrough(order: SquareOrder): boolean {
    const refunds = order.refunds ?? [];
    return refunds.length === 0 || refunds.some((r) => r.status !== "REJECTED" && r.status !== "FAILED");
}

// The local day an order closed on.
// offsetMinutes = minutes to add to UTC for local time (New York in winter = -300)
export function localDay(closedAt: string, offsetMinutes: number): string {
    return new Date(Date.parse(closedAt) + offsetMinutes * 60000).toISOString().slice(0, 10);
}

function toCents(row: SaleRow): SaleRow {
    const rounded = { ...row, revenue: Math.round(row.revenue * 100) / 100 };
    if (row.refunded !== undefined) rounded.refunded = Math.round(row.refunded * 100) / 100;
    return rounded;
}

// Group every order's items by day, then by item name
export function salesByDay(orders: SquareOrder[], offsetMinutes: number): DaySales[] {
    const days = new Map<string, { orders: number; items: Map<string, SaleRow> }>();
    for (const order of orders) {
        if (order.state !== "COMPLETED" || !order.closed_at) continue;
        const date = localDay(order.closed_at, offsetMinutes);
        let day = days.get(date);
        if (!day) {
            day = { orders: 0, items: new Map() };
            days.set(date, day);
        }
        // A refund on its own isn't another sale
        if ((order.line_items ?? []).length > 0 || (order.returns ?? []).length === 0) day.orders++;
        for (const line of order.line_items ?? []) {
            const name = itemName(line);
            const quantity = Number.parseFloat(line.quantity ?? "0") || 0;
            const cents = (line.gross_sales_money?.amount ?? 0) - (line.total_discount_money?.amount ?? 0);
            const row = day.items.get(name) ?? { itemName: name, quantity: 0, revenue: 0 };
            row.quantity += quantity;
            row.revenue += cents / 100;
            for (const modifier of line.modifiers ?? []) {
                const addOn = (modifier.name ?? "").trim();
                const each = modifier.quantity === undefined ? 1 : Number.parseFloat(modifier.quantity) || 0;
                if (addOn === "" || each * quantity <= 0) continue;
                row.addOns = row.addOns ?? {};
                row.addOns[addOn] = (row.addOns[addOn] ?? 0) + each * quantity;
            }
            day.items.set(name, row);
        }
        const returned = refundWentThrough(order) ? (order.returns ?? []).flatMap((r) => r.return_line_items ?? []) : [];
        for (const line of returned) {
            const cents = (line.gross_return_money?.amount ?? 0) - (line.total_discount_money?.amount ?? 0);
            if (cents <= 0) continue;
            const name = line.item_type === "CUSTOM_AMOUNT" && !line.name?.trim() ? NO_ITEM : itemName(line);
            const row = day.items.get(name) ?? { itemName: name, quantity: 0, revenue: 0 };
            row.refunded = (row.refunded ?? 0) + cents / 100;
            day.items.set(name, row);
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
