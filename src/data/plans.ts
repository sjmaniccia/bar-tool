// ===== plans.ts =====
// What's Free and what's Agave Pro. One list, used by the Upgrade page, the locked screens,
// and the server (supabase/functions/*: proOnly) for the parts that cost money to run.
//
//     FREE    does the work by hand: recipes and costing, specs and training, counts, ordering,
//             the team, prep and pre-shift. Scanning 30 recipe pages a month, enough to see it work
//     PRO     does it for you and shows where the money goes
//     PRICE   $29.99 a month, or $24.99 a month paid yearly ($299.88)
//     TRIAL   a location starts on Free. 30 days of Pro, no card, once the owner taps Try Pro

export type ProFeature = "invoices" | "sales" | "missing" | "weekly" | "alerts" | "menu" | "accounting" | "schedule" | "places" | "brand" | "waste" | "recipes";

export interface FeatureInfo {
    id: ProFeature;
    title: string;
    sub: string;            // what it does for the owner, in one line
    icon: string;           // 24x24 stroke path
}

export const PRICES = { month: 29.99, year: 24.99, yearTotal: 299.88 } as const;
export const YEARLY_SAVES = Math.round(PRICES.month * 12 - PRICES.yearTotal);     // whole dollars
export const TRIAL_DAYS = 30;

export const PRO_FEATURES: FeatureInfo[] = [
    { id: "invoices", title: "Invoice scanning", sub: "Photograph an invoice. Every recipe's cost updates.", icon: "M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21z M10 8h4 M10 12h4" },
    { id: "recipes", title: "Your whole recipe book", sub: "Scan up to 600 recipe pages a month. Free has 30.", icon: "M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z M9 8h6 M9 12h6" },
    { id: "sales", title: "Toast and Square sales", sub: "Last night's sales come in on their own.", icon: "M4 19V9 M10 19V5 M16 19v-7 M22 19H2" },
    { id: "missing", title: "What's missing", sub: "Bottles that left without a sale, in dollars.", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7v6 M12 16.5h.01" },
    { id: "weekly", title: "Your week on one page", sub: "Sales, pour cost and losses, whenever you look.", icon: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5" },
    { id: "alerts", title: "Price alerts", sub: "The day a distributor raises a price, and the drinks it hits.", icon: "M6 15V10a6 6 0 0 1 12 0v5l1.5 2.5h-15z M10 20.5h4" },
    { id: "menu", title: "Menu engineering", sub: "Your stars, and the drinks quietly losing money.", icon: "M12 3l2.6 5.6l6 .7l-4.5 4.1l1.2 6L12 16.4L6.7 19.4l1.2-6L3.4 9.3l6-.7z" },
    { id: "waste", title: "Waste scanning", sub: "Snap the spill sheet instead of typing it.", icon: "M4 8h3l2-2.5h6L17 8h3v11H4z M12 10.5a3 3 0 1 0 0 6a3 3 0 1 0 0-6" },
    { id: "accounting", title: "QuickBooks and Xero export", sub: "Invoices to your bookkeeper in one tap.", icon: "M12 3v12 M7 10l5 5l5-5 M4 17v3h16v-3" },
    { id: "schedule", title: "7shifts", sub: "See who's working tonight, next to the pre-shift notes.", icon: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5" },
    { id: "places", title: "More than one location", sub: "Every location side by side. Send recipes between them.", icon: "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5" },
    { id: "brand", title: "Your colors and logo", sub: "Agave looks like your bar, for your whole team.", icon: "M12 3a9 9 0 0 0 0 18c1.1 0 1.7-.8 1.7-1.7c0-.5-.2-.9-.5-1.2c-.3-.3-.5-.7-.5-1.2c0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z" }
];

export const FREE_FEATURES: string[] = [
    "Unlimited recipes, costed",
    "Scan 30 recipe pages a month",
    "Spec cards and staff training",
    "Stock counts and ordering",
    "Your whole team, no seat fees",
    "Prep lists and pre-shift notes"
];

export function featureInfo(id: ProFeature): FeatureInfo {
    return PRO_FEATURES.find((f) => f.id === id)!;
}

// Whole days left until a moment (0 once it's passed); a trial ending tonight still says 1
export function daysUntil(when: Date | null, now = new Date()): number {
    if (!when) return 0;
    return Math.max(0, Math.ceil((when.getTime() - now.getTime()) / 86400000));
}
