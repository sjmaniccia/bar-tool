// ===== callIt.ts =====
// "Call it": one box at the bottom of the phone screen. Type what you want, the way you'd say it
// behind the bar, and the best few things to do come up (components/CallIt.tsx).
//
//     callIt(db, "pap", staff)          -> the Paper Plane spec, then products and pages that match
//     callIt(db, "86 oys", staff)       -> 86 Oysters (best matches first, then exactly what was typed)
//     callIt(db, "spilled tito", staff) -> log waste: Tito's, 1 L bottle ...
//     callIt(db, "count", staff)        -> the Inventory page
//
// It only matches words against this location's own recipes, products, vendors and pages,
// so it's instant, works offline and costs nothing per use (no AI).

import type { Database } from "./types";
import { plain, searchItems, wasteItems, type WasteItem } from "./wasteSearch";

export type Hit =
    | { kind: "recipe"; id: string; name: string; sub: string }
    | { kind: "product"; id: string; name: string; sub: string }
    | { kind: "vendor"; id: string; name: string; sub: string }
    | { kind: "page"; to: string; name: string; sub: string }
    | { kind: "86"; name: string; sub: string }
    | { kind: "waste"; item: WasteItem; name: string; sub: string };

export const MAX_HITS = 6;

// Pages, by the words people use for them (staff only get the ones they can open)
const PAGES: { to: string; name: string; sub: string; words: string[]; staff: boolean }[] = [
    { to: "/inventory", name: "Count", sub: "Inventory", words: ["count", "inventory", "stock"], staff: false },
    { to: "/orders", name: "Order", sub: "Orders", words: ["order", "reorder", "buy"], staff: false },
    { to: "/invoices/scan", name: "Scan an invoice", sub: "A delivery came in", words: ["invoice", "delivery", "receive", "scan"], staff: false },
    { to: "/waste", name: "Waste log", sub: "Spills, comps, breakage", words: ["waste", "spill", "comp", "broke"], staff: true },
    { to: "/prep", name: "Prep list", sub: "What to make today", words: ["prep", "batch"], staff: true },
    { to: "/menus", name: "Menus", sub: "Menus and spec sheets", words: ["menu", "specs"], staff: true },
    { to: "/training", name: "Training", sub: "Practice the specs", words: ["training", "practice", "quiz", "learn"], staff: true },
    { to: "/team", name: "Team", sub: "Invite and manage people", words: ["team", "invite", "staff", "people"], staff: false },
    { to: "/dashboard", name: "Numbers", sub: "Pour cost, sales, variance", words: ["numbers", "pour cost", "sales", "variance", "cost"], staff: false },
    { to: "/vendors", name: "Vendors", sub: "Reps and order days", words: ["vendor", "rep", "distributor"], staff: false },
    { to: "/products", name: "Products", sub: "What you buy", words: ["product", "bottle", "par"], staff: false },
    { to: "/catalog", name: "Bottle catalog", sub: "Add products from a list", words: ["catalog", "add bottle", "add product"], staff: false }
];

// The words that mean "log this as waste": "spilled 2 tito's", "dropped a bottle of aperol"
const WASTE_WORDS = /^(spilled|spill|spilt|wasted|waste|dropped|drop|broke|broken|comped|comp|dumped|dump)\b\s*(?:a |an |the |\d+\s*x?\s*)?(?:bottle of |bottles of |glass of )?(.*)$/;

// "86 oysters", "86'd the oysters", "out of oysters"
const EIGHTY_SIX = /^(?:86\s*'?d?|eighty ?six|out of)\s+(?:the\s+)?(.*)$/;

export function callIt(db: Database, typed: string, staff: boolean): Hit[] {
    const said = typed.trim().toLowerCase();
    if (said === "") return [];
    const items = wasteItems(db, staff);

    // IF they're 86ing something: the best matches, then exactly what they typed
    const out = said.match(EIGHTY_SIX);
    if (out) {
        const what = out[1].trim();
        if (what === "") return [];
        const hits: Hit[] = searchItems(items, what, 3).map((i) => ({ kind: "86", name: i.name, sub: "86 it for tonight" }));
        const asTyped = typed.trim().replace(/^(86\s*'?d?|eighty ?six|out of)\s+(the\s+)?/i, "");
        if (!hits.some((h) => plain(h.name) === plain(asTyped))) {
            hits.push({ kind: "86", name: asTyped.charAt(0).toUpperCase() + asTyped.slice(1), sub: "86 it for tonight" });
        }
        return hits.slice(0, MAX_HITS);
    }

    // IF they're logging waste: what it was, best first
    const spill = said.match(WASTE_WORDS);
    if (spill) {
        const what = spill[2].trim();
        if (what === "") return [{ kind: "page", to: "/waste", name: "Log waste", sub: "Pick what it was" }];
        return searchItems(items, what, MAX_HITS).map((i) => ({ kind: "waste", item: i, name: i.name, sub: "Log as waste · " + i.sub }));
    }

    // OTHERWISE: pages first when a page word is typed, then specs, products and vendors
    const query = plain(said);
    const pages: Hit[] = PAGES
        .filter((p) => (!staff || p.staff) && p.words.some((w) => w.startsWith(query) || query.startsWith(w)))
        .map((p) => ({ kind: "page", to: p.to, name: p.name, sub: p.sub }));
    const things: Hit[] = searchItems(items, said, MAX_HITS).map((i) => i.kind === "recipe"
        ? { kind: "recipe", id: i.id, name: i.name, sub: i.sub }
        : { kind: "product", id: productOf(db, i.id), name: i.name, sub: i.sub });
    const vendors: Hit[] = staff ? [] : db.vendors
        .filter((v) => plain(v.companyName).split(" ").some((w) => w.startsWith(query)))
        .map((v) => ({ kind: "vendor", id: v.id, name: v.companyName, sub: "Vendor · start an order" }));
    return [...pages.slice(0, 2), ...things, ...vendors].slice(0, MAX_HITS);
}

// A bottle size's product, to open its page
function productOf(db: Database, formatId: string): string {
    return db.formats.find((f) => f.id === formatId)?.productId ?? "";
}
