// ===== wasteSearch.ts =====
// Finding what was wasted by typing, instead of scrolling one long dropdown (pages/WasteLog.tsx).
//
//     wasteItems(db, staff)       everything that can be logged: drinks and dishes (not prep),
//                                 then products by bottle/bag size, each with a short sub line
//     searchItems(items, "marg")  the best few matches, best first:
//                                     1. the name starts with what's typed     "Margarita"
//                                     2. a word in it does                      "Spicy Margarita"
//                                     3. every typed word starts some word      "spicy marg"
//                                     4. it's somewhere inside                  "...margarita"
//                                 Case, accents and punctuation don't matter ("cafe" finds "Café").
//                                 At most 8: more than that is a list to read, not a pick.
//     usualItems(db, items)       what this location logs most (last 30 days), for before typing
//     matchParts(name, query)     the name split around the match, to show it in bold

import type { Database, WasteEntry } from "./types";
import { stillExample } from "./examples";
import { visibleRecipes } from "./visibility";
import { t } from "../language";
import { shownLabel } from "./inventory";

export interface WasteItem {
    kind: WasteEntry["kind"];       // "recipe" (a drink or dish) or "product"
    id: string;                     // recipe id, or format id for a product
    name: string;
    sub: string;                    // "Cocktail", "750 ml bottle"...
}

export const MAX_RESULTS = 8;

// "Café Brûlot!" -> "cafe brulot", "Tito's" -> "titos"
const APOSTROPHES = /['’‘`]/g;

export function plain(text: string): string {
    return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(APOSTROPHES, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function wasteItems(db: Database, staff: boolean): WasteItem[] {
    const recipes: WasteItem[] = visibleRecipes(db, staff)
        .filter((r) => r.type !== "Prep")
        .map((r) => ({ kind: "recipe", id: r.id, name: r.name, sub: r.type ? t(r.type) : t("Drink or dish") }));
    // Staff don't see the example bottles either
    const examples = new Set(staff ? db.products.filter(stillExample).map((p) => p.id) : []);
    const products: WasteItem[] = db.formats.filter((f) => !examples.has(f.productId)).map((f) => {
        const label = shownLabel(f);
        const cut = label.indexOf(" · ");
        return { kind: "product", id: f.id, name: cut > 0 ? label.slice(0, cut) : label, sub: cut > 0 ? label.slice(cut + 3) : t("Product") };
    });
    return [...recipes, ...products].sort((a, b) => a.name.localeCompare(b.name));
}

// How well one item matches: 0 is best, null is no match
function score(item: WasteItem, query: string): number | null {
    const name = plain(item.name);
    const words = name.split(" ");
    const typed = query.split(" ");
    if (name.startsWith(query)) return 0;
    if (words.some((w) => w.startsWith(query))) return 1;
    if (typed.length > 1 && typed.every((t) => words.some((w) => w.startsWith(t)))) return 2;
    if (name.includes(query)) return 3;
    return null;
}

export function searchItems(items: WasteItem[], typed: string, limit = MAX_RESULTS): WasteItem[] {
    const query = plain(typed);
    if (query === "") return [];
    const found: { item: WasteItem; score: number }[] = [];
    for (const item of items) {
        const s = score(item, query);
        if (s !== null) found.push({ item, score: s });
    }
    // Best match first; then drinks and dishes before products; then shorter names (closer matches)
    found.sort((a, b) => a.score - b.score
        || (a.item.kind === b.item.kind ? 0 : a.item.kind === "recipe" ? -1 : 1)
        || a.item.name.length - b.item.name.length
        || a.item.name.localeCompare(b.item.name));
    return found.slice(0, limit).map((f) => f.item);
}

// The few things logged most often lately, so the usual spill is one tap
export function usualItems(db: Database, items: WasteItem[], today: string, count = 6): WasteItem[] {
    const since = new Date(new Date(today + "T12:00:00").getTime() - 30 * 864e5).toISOString().slice(0, 10);
    const times = new Map<string, number>();
    for (const entry of db.wasteEntries) {
        if (entry.date < since) continue;
        const key = entry.kind + ":" + (entry.kind === "recipe" ? entry.recipeId : entry.formatId);
        times.set(key, (times.get(key) ?? 0) + 1);
    }
    return items
        .filter((i) => times.has(i.kind + ":" + i.id))
        .sort((a, b) => times.get(b.kind + ":" + b.id)! - times.get(a.kind + ":" + a.id)!)
        .slice(0, count);
}

// "Spicy Margarita", "marg" -> [{ text: "Spicy ", hit: false }, { text: "Marg", hit: true }, { text: "arita", hit: false }]
//     Only a match at the start of a word is shown, so the bold part is what they typed
export function matchParts(name: string, typed: string): { text: string; hit: boolean }[] {
    const simple = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(APOSTROPHES, "").toLowerCase();
    const query = simple(typed.trim());
    if (query === "") return [{ text: name, hit: false }];
    // The name the way it's typed ("titos"), and where each of its letters is in the real name ("Tito's")
    let lower = "";
    const from: number[] = [];
    for (let i = 0; i < name.length; i++) {
        for (const letter of simple(name[i])) {
            lower += letter;
            from.push(i);
        }
    }
    let at = -1, end = -1;
    for (let i = 0; i <= lower.length - query.length; i++) {
        if ((i === 0 || !/[a-z0-9]/.test(lower[i - 1])) && lower.startsWith(query, i)) {
            at = from[i];
            end = from[i + query.length - 1] + 1;
            break;
        }
    }
    if (at < 0) return [{ text: name, hit: false }];
    return [
        { text: name.slice(0, at), hit: false },
        { text: name.slice(at, end), hit: true },
        { text: name.slice(end), hit: false }
    ].filter((p) => p.text !== "");
}
