// ===== pageList.ts =====
// Every page the design tests open, and the problems already known on them.

export const PAGES = [
    "/", "/tonight", "/scan", "/setup",
    "/hub/recipes", "/recipes", "/recipes/r-margarita", "/recipes/r-margarita/cook", "/recipes/print",
    "/menus", "/menus/m-fall", "/menus/m-fall/specs", "/menus/classics", "/prep", "/events", "/ingredients", "/ingredients/allergens", "/ingredients/i-rum", "/training",
    "/hub/stock", "/inventory", "/inventory/c-1", "/products", "/products/p-rum", "/catalog", "/orders",
    "/invoices", "/invoices/inv-1", "/vendors", "/vendors/v-sg", "/waste",
    "/hub/numbers", "/dashboard", "/week", "/menu-engineering", "/reports", "/sales",
    "/data", "/upgrade", "/pitch", "/account", "/account/appearance", "/feedback", "/no-such-page"
];

// Found when these tests were first written, and not fixed yet. They're let through so that anything NEW fails.
// FIXME: fix these in the app, and take each one out of this list as it's done
export const KNOWN: Record<string, string[]> = {
    "/tonight": ["color-contrast: .preshift-kicker"],
    "/scan": ["color-contrast: .scan-paper-hand"],
    "/recipes/r-margarita": ["aria-prohibited-attr: .recipe-photo"],
    "/ingredients/i-rum": ["tap size: Confirm", "label: input"],
    "/products/p-rum": ["tap size: Scan it", "tap size: history", "tap size: make house"],
    "/catalog": ["tap size: Add it yourself"],
    "/menus/m-fall": ["tap size: Edit "],
    "/events": ["tap size: Ignore"],
    "/inventory": ["tap size: Storage areas"],
    "/upgrade": ["tap size: ‹ Settings", "aria-prohibited-attr: .tab-item"],
    "/account/appearance": ["tap size: ‹ Settings"],
    "/dashboard": ["tap size: Daiquiri"]
};

// Leave out the problems in KNOWN, so only new ones fail a test
export function onlyNew(path: string, problems: string[]): string[] {
    return problems.filter((problem) => !(KNOWN[path] ?? []).some((known) => problem.startsWith(known)));
}
