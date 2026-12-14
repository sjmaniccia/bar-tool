// ===== placeCompare.ts =====
// The numbers that matter, for one location, so places can sit side by side (pages/Places.tsx):
//     sales last 7 days · pour cost and $ missing (last two counts) · $ wasted this week
//     · stock on the shelf · drinks over target cost
// Works on any location's data, not just the one that's open.

import { withData } from "./storage";
import { weekSummary } from "./wrap";
import { countTotals, latestClosedCount } from "./inventory";
import { recipesOverTarget } from "./alerts";
import type { Database } from "./types";

export interface PlaceNumbers {
    sales: number | null;       // null = no sales reports this week
    pourCost: number | null;
    missing: number | null;
    wasted: number;
    onShelf: number | null;
    overTarget: number;
    recipes: number;
    partial: (keyof PlaceNumbers)[];    // numbers that leave out something with no price ("at least")
}

export function placeNumbers(data: Database, today: string): PlaceNumbers {
    return withData(data, () => {
        const week = weekSummary(today);
        const latest = latestClosedCount();
        const shelf = latest ? countTotals(latest.id) : null;
        const partial: (keyof PlaceNumbers)[] = [];
        if (week.unpriced > 0) partial.push("pourCost", "missing");
        if (week.wasteUnpriced > 0) partial.push("wasted");
        if (shelf !== null && shelf.unpriced > 0) partial.push("onShelf");
        return {
            sales: week.salesDays > 0 ? week.sales : null,
            pourCost: week.pourCost,
            missing: week.missing === null ? null : Math.max(0, week.missing),
            wasted: week.wasted,
            onShelf: shelf === null ? null : shelf.value,
            overTarget: recipesOverTarget().length,
            recipes: data.recipes.filter((r) => !r.archived).length,
            partial
        };
    });
}
