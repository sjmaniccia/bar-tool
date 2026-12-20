// ===== wrap.ts =====
// The owner's week in one look (pages/Week.tsx; later, the Monday email):
//
//     SALES       the last 7 days: total and the top sellers (from POS imports)
//     MONEY       pour cost and $ missing between the last two counts; $ wasted this week
//     TEAM        who hasn't practiced this week; spec changes not heard by everyone
//     AHEAD       events in the next 7 days, and the next holiday to plan
//                 (planned = it has an event; it asks until it does, or until it's skipped)

import { db } from "./storage";
import { closedCounts, netSales, varianceReport, wasteTotal } from "./variance";
import { upcomingHolidays, type Hidden, type Upcoming } from "./holidays";
import { eventFor } from "./events";
import type { Database, EventPlan } from "./types";

function addDays(day: string, days: number): string {
    return new Date(Date.parse(day + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

export interface Week {
    from: string;           // first day (7 days before today)
    to: string;             // last day (yesterday)
    sales: number;
    salesDays: number;      // days with a sales report in them
    topSellers: { name: string; quantity: number; revenue: number }[];
    pourCost: number | null;
    missing: number | null; // $ missing between the last two counts (null = not 2 counts yet)
    countedOn: string;      // the later of those counts ("" = none)
    unpriced: number;       // products in those counts with no price (pour cost leaves them out)
    wasted: number;         // $ of waste logged this week
    wasteUnpriced: number;  // waste entries with no price (wasted leaves them out)
    eventsAhead: EventPlan[];
    holiday: Upcoming | null;   // the next one to plan (in its window, no event yet, not skipped)
}

export function weekSummary(today: string, hide: Hidden = { skipped: [], never: [], fun: true }, data: Database = db): Week {
    const from = addDays(today, -7), to = addDays(today, -1);

    // Sales: reports that fall inside the week
    const imports = data.salesImports.filter((i) => i.startDate >= from && i.endDate <= to);
    const ids = new Set(imports.map((i) => i.id));
    const byItem = new Map<string, { name: string; quantity: number; revenue: number }>();
    let sales = 0;
    for (const line of data.salesLines) {
        if (!ids.has(line.importId)) continue;
        sales += netSales(line);
        const row = byItem.get(line.itemName) ?? { name: line.itemName, quantity: 0, revenue: 0 };
        row.quantity += line.quantity;
        row.revenue += netSales(line);
        byItem.set(line.itemName, row);
    }
    const days = new Set<string>();
    for (const i of imports) for (let d = i.startDate; d <= i.endDate; d = addDays(d, 1)) days.add(d);

    // Money: the last two counts (only when the app's data is the one asked about)
    let pourCost: number | null = null, missing: number | null = null, countedOn = "", unpriced = 0;
    if (data === db) {
        const closed = closedCounts();
        const report = closed.length >= 2 ? varianceReport(closed.at(-2)!.id, closed.at(-1)!.id) : null;
        if (report) {
            pourCost = report.pourCost;
            missing = report.varianceValue;
            countedOn = report.closing.countedAt;
            unpriced = report.unpriced.length;
        }
    }
    const waste = wasteTotal(data.wasteEntries.filter((e) => e.date.slice(0, 10) >= from && e.date.slice(0, 10) <= to));

    const eventsAhead = data.events.filter((e) => e.date >= today && e.date <= addDays(today, 7)).sort((a, b) => a.date.localeCompare(b.date));
    const holiday = upcomingHolidays(today, 70, hide).find((u) => u.inWindow && !eventFor(u.key, data)) ?? null;

    return {
        from, to, sales, salesDays: days.size,
        topSellers: [...byItem.values()].filter((r) => r.quantity !== 0 || r.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5),
        pourCost, missing, countedOn, unpriced, wasted: waste.value, wasteUnpriced: waste.unpriced, eventsAhead, holiday
    };
}
