// ===== catalog.ts =====
// A starter catalog of what bars buy, so setting up is ticking bottles instead of typing them.
//
//     spirits.ts, liqueurs.ts, beerWine.ts, mixers.ts    the lists, one bottle per line
//     CATALOG                                            all of them, read into entries
//     searchCatalog(words, kind)                         "titos", "patron silver", "islay"
//     addFromCatalog(entries, size)                      -> products, each with a size, ready to price
//
// What it never fills in: prices (every bar pays something different) and barcodes (a wrong one
// would count the wrong bottle). Those come from your invoices and your own scans.
//
// "Counts as" links a bottle to the ingredient recipes ask for, so a bar that adds Tito's has
// something to make its Vodka drinks with. A bottle with no way to buy it yet is never used to
// cost a recipe (costing.ts looks at ways to buy), so adding from here can't make a drink look free.

import { getOrCreateIngredient } from "../actions";
import { db, commit } from "../storage";
import type { Database, Format } from "../types";
import { makeId } from "../utils";
import { BEER, WINE } from "./beerWine";
import { LIQUEURS } from "./liqueurs";
import { MIXERS } from "./mixers";
import { SPIRITS } from "./spirits";

// Bottles that share a category. `bottles` is one per line:
//     name | who makes it | ABV | counts as | sizes
//     "=" for counts as means itself (Campari counts as "Campari")
export interface CatalogGroup {
    family: string;
    category: string;
    subcategory?: string;
    countsAs?: string;
    sizes: string;
    bottles: string;
}

export interface CatalogSize {
    unitSize: number;
    sizeUnit: string;
    packaging: string;
}

export interface CatalogEntry {
    id: string;                 // the name and maker, plain: only for this list, never saved
    name: string;
    family: string;
    category: string;
    subcategory: string;
    producer: string;
    abv: number | null;
    countsAs: string;           // "" = not an ingredient (a beer, a glass of wine)
    sizes: CatalogSize[];       // the usual one first
    words: string;              // everything searchable, plain
}

// ===== Sizes =====

// Sizes that aren't a plain number
const NAMED_SIZES: Record<string, CatalogSize> = {
    half: { unitSize: 0.5, sizeUnit: "barrel", packaging: "keg" },
    sixth: { unitSize: 5.16, sizeUnit: "gal", packaging: "keg" },        // a sixth barrel, "sixtel"
    "50L": { unitSize: 50, sizeUnit: "L", packaging: "keg" },
    bib: { unitSize: 5, sizeUnit: "gal", packaging: "bag-in-box" },
    each: { unitSize: 1, sizeUnit: "each", packaging: "" },
    bunch: { unitSize: 1, sizeUnit: "each", packaging: "bunch" },
    dozen: { unitSize: 1, sizeUnit: "dozen", packaging: "carton" }
};

// "750" -> 750 ml bottle, "1L" -> 1 L bottle, "12c" -> 12 fl oz can, "12b" -> 12 fl oz bottle, "5lb" -> 5 lb bag
//     a number this big with b or c is ml, not ounces: "500b" -> 500 ml bottle
const ML_FROM = 100;
export function readSize(code: string): CatalogSize | null {
    if (NAMED_SIZES[code]) return NAMED_SIZES[code];
    const match = code.match(/^(\d+(?:\.\d+)?)(L|ozw|oz|lb|kg|g|gal|qt|pt|b|c)?$/);
    if (match === null) return null;
    const unitSize = Number(match[1]);
    switch (match[2]) {
        case undefined: return { unitSize, sizeUnit: "ml", packaging: "bottle" };
        case "L": return { unitSize, sizeUnit: "L", packaging: "bottle" };
        case "oz": return { unitSize, sizeUnit: "fl oz", packaging: "bottle" };
        case "ozw": return { unitSize, sizeUnit: "oz (wt)", packaging: "pack" };
        case "lb": return { unitSize, sizeUnit: "lb", packaging: "bag" };
        case "kg": return { unitSize, sizeUnit: "kg", packaging: "tub" };
        case "g": return { unitSize, sizeUnit: "g", packaging: "jar" };
        case "gal": return { unitSize, sizeUnit: "gal", packaging: "jug" };
        case "qt": return { unitSize, sizeUnit: "quart", packaging: "carton" };
        case "pt": return { unitSize, sizeUnit: "pint", packaging: "pack" };
        default: return { unitSize, sizeUnit: unitSize >= ML_FROM ? "ml" : "fl oz", packaging: match[2] === "c" ? "can" : "bottle" };
    }
}

// ===== Reading the lists =====

// Plain letters for matching: no accents, capitals or punctuation ("Añejo" = "anejo", "Tito's" = "titos")
export function plainWords(text: string): string {
    return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/['’.]/g, "").replace(/ø/g, "o").replace(/ł/g, "l").replace(/[^a-z0-9]+/g, " ").trim();
}

export function readGroup(group: CatalogGroup): CatalogEntry[] {
    const entries: CatalogEntry[] = [];
    for (const line of group.bottles.split("\n")) {
        if (line.trim() === "") continue;
        const [name, producer = "", abv = "", own = "", sizes = ""] = line.split("|").map((part) => part.trim());
        const countsAs = own !== "" ? own : group.countsAs ?? "";
        const subcategory = group.subcategory ?? "";
        entries.push({
            id: plainWords(name + " " + producer),
            name, producer, subcategory,
            family: group.family,
            category: group.category,
            abv: abv === "" ? null : Number(abv),
            countsAs: countsAs === "=" ? name : countsAs,
            sizes: (sizes === "" ? group.sizes : sizes).split(" ").map(readSize).filter((s) => s !== null),
            words: plainWords([name, producer, group.category, subcategory, countsAs === "=" ? "" : countsAs].join(" "))
        });
    }
    return entries;
}

export const CATALOG: CatalogEntry[] = [...SPIRITS, ...LIQUEURS, ...WINE, ...BEER, ...MIXERS].flatMap(readGroup);

// The choices along the top of the page. Vermouth and sherry are Wine; fruit and pantry go with Mixers
export const CATALOG_KINDS = ["Spirits", "Liqueurs", "Wine", "Beer", "Mixers & more"] as const;
export type CatalogKind = typeof CATALOG_KINDS[number];

const LIQUEUR_CATEGORIES = new Set(["Liqueur", "Amaro and aperitivo", "Bitters"]);

export function kindOf(entry: CatalogEntry): CatalogKind {
    if (entry.family === "Spirits") return LIQUEUR_CATEGORIES.has(entry.category) ? "Liqueurs" : "Spirits";
    if (entry.family === "Wine" || entry.family === "Beer") return entry.family;
    return "Mixers & more";
}

// ===== Finding =====

// Every word typed has to start a word of the bottle ("pat sil" -> Patrón Silver)
//     Names that start with what was typed come first
export function searchCatalog(typed: string, kind: CatalogKind | "all" = "all"): CatalogEntry[] {
    const wanted = plainWords(typed);
    const words = wanted.split(" ").filter(Boolean);
    const found = CATALOG.filter((entry) => {
        if (kind !== "all" && kindOf(entry) !== kind) return false;
        const padded = " " + entry.words;
        return words.every((word) => padded.includes(" " + word));
    });
    if (wanted === "") return found;
    const rank = (entry: CatalogEntry) => {
        const name = plainWords(entry.name);
        return name.startsWith(wanted) ? 0 : words.every((word) => (" " + name).includes(" " + word)) ? 1 : 2;
    };
    return found.map((entry) => ({ entry, rank: rank(entry) })).sort((a, b) => a.rank - b.rank).map((f) => f.entry);
}

// The plain names of everything this location already has, to tick off the list
export function namesWeHave(data: Database): Set<string> {
    return new Set(data.products.map((p) => plainWords(p.name)));
}

// ===== Adding =====

// The size to add: the bar's usual one IF this comes in it, ELSE the bottle's own usual size
export function sizeFor(entry: CatalogEntry, usual: string): CatalogSize {
    const wanted = readSize(usual);
    return entry.sizes.find((s) => wanted !== null && s.unitSize === wanted.unitSize && s.sizeUnit === wanted.sizeUnit && s.packaging === wanted.packaging)
        ?? entry.sizes[0];
}

// Add bottles to this location's products (one save for all of them) -> how many were new
//     FOR EACH one: IF there's already a product with that name, skip it
//     ELSE make the product and its size, and link it to its ingredient
//     No way to buy and no price: those come from the first invoice, or by hand
export function addFromCatalog(entries: CatalogEntry[], usual = "750"): number {
    const have = namesWeHave(db);
    let added = 0;
    for (const entry of entries) {
        const plain = plainWords(entry.name);
        if (have.has(plain)) continue;
        have.add(plain);
        const productId = makeId();
        db.products.push({
            id: productId, ingredientId: entry.countsAs === "" ? null : getOrCreateIngredient(entry.countsAs).id,
            name: entry.name, family: entry.family, category: entry.category, subcategory: entry.subcategory,
            producer: entry.producer, abv: entry.abv, notes: ""
        });
        const format: Format = { id: makeId(), productId, ...sizeFor(entry, usual), yieldPercent: 100, par: null, barcode: "" };
        db.formats.push(format);
        added++;
    }
    if (added > 0) commit();
    return added;
}
