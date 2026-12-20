// ===== upFrom.ts =====
// Where the arrow at the top of a list page goes: back to its section's tiles (pages/Hub.tsx).
//
//     upFrom("/orders")                     -> Stock
//     upFrom("/menus") in a recipe book     -> Home (a book has no section tiles)
//     IF the page is a tab of its own       -> null, no arrow (Training for staff, Recipes in a book)
//     IF it's one thing (/orders/o1)        -> null, that page has its own arrow to its list

const SECTIONS: { to: string; label: string; pages: string[] }[] = [
    { to: "/hub/recipes", label: "Recipes", pages: ["/recipes", "/menus", "/prep", "/events", "/ingredients", "/training"] },
    { to: "/hub/stock", label: "Stock", pages: ["/inventory", "/products", "/orders", "/invoices", "/vendors", "/waste"] },
    { to: "/hub/numbers", label: "Numbers", pages: ["/dashboard", "/week", "/menu-engineering", "/all-places", "/reports", "/sales"] }
];

const HOME = { to: "/", label: "Home" };

export function upFrom(path: string, who: { staff: boolean; book: boolean }): { to: string; label: string } | null {
    const section = SECTIONS.find((s) => s.pages.includes(path));
    if (!section) return null;
    if (who.book) return path === "/recipes" ? null : HOME;
    // Staff only have the Recipes tiles; Training is a tab of theirs, and Waste comes from the + menu
    if (who.staff) return path === "/training" ? null : section.label === "Recipes" ? section : HOME;
    return section;
}
