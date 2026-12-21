// ===== invoiceScan.ts =====
// Turns what Claude read off an invoice photo into an Agave invoice.
//
//     VENDOR   match the printed name to a vendor ("SOUTHERN GLAZER'S WINE & SPIRITS"
//              -> "Southern Glazer's"), or offer to add it
//     LINES    for each line, find the product it is, in this order:
//                1. REMEMBERED: this vendor's line was matched before (by item code or name)
//                2. CODE: the item code equals a purchase unit's SKU
//                3. SUGGESTED: the product's name words appear in the line, with a size bonus
//              IF it's a product we know, but packed differently (a case last week, one bottle
//              today) -> use that product's matching way to buy it, or ask to add one. Using the
//              case's would make a $20 bottle the price of twelve.
//              Each line is used as a PRODUCT, a CHARGE (money that isn't a product:
//              fees, deposits, subscriptions, credits) or SKIPPED:
//                  fees and credits -> charges
//                  printed as 0 but charged, with no product match -> a charge (a service)
//                  nothing shipped and nothing charged -> skipped
//     SUPPLY   lines that aren't food or drink (paper, cleaning, mop heads, bar towels) are
//              marked as supplies: real products that get counted and ordered, but never
//              offered as ingredients and kept out of pour cost. Claude marks them, and
//              a word list catches the ones it misses. The manager can flip any line.
//     TOTALS   products + charges + tax should equal the invoice total the manager confirmed
//     CREATE   a draft invoice with the lines and charges, and remember every match, so the
//              next invoice from this vendor matches itself. Approving it (on the invoice
//              page) records the new prices and shows which recipe costs moved.
//
// A line with no match can also become a NEW product, made from its name and pack size,
// so a bar's first few scanned invoices build its product library for it.

import { db, commit } from "./storage";
import { findById, makeId, now, today } from "./utils";
import { shownBuy, createVendor, FAMILIES, guessSupplyFamily, isSupply, setSupply, soundsLikeSupply } from "./library";
import { closeCount } from "./deliveries";
import { importProductRows, type ProductRow } from "./backup";
import type { PurchaseUnit } from "./types";
import type { ScannedInvoice, ScannedLine } from "../../supabase/functions/_shared/invoice-scan";
import { readPack, withoutSizes, type Pack } from "../../supabase/functions/_shared/pack-size";
import { convert, familyOf } from "./units";
import { sizeText } from "./lineText";

export type { Pack, ScannedInvoice, ScannedLine };

export type MatchHow = "remembered" | "code" | "suggested" | "picked" | "none";    // picked = by the manager

export type LineUse = "product" | "charge" | "skip";

export interface DraftLine {
    scanned: ScannedLine;
    purchaseUnitId: string | null;
    how: MatchHow;
    use: LineUse;
    supply: boolean;     // not an ingredient (paper, cleaning...): counted, never in recipes
    quantity: number;
    unitPrice: number;
    knownAs?: string;    // a product we know, but not in this pack: adding it makes a new way to buy it
    pack?: Pack;         // how it's packed, IF the manager typed it (else it's read off the line)
}

// A charge the manager adds that wasn't a line on the scan
export interface ExtraCharge {
    id: string;
    description: string;
    amount: number;
}

export interface Draft {
    vendorId: string | null;     // null = new vendor named vendorName
    vendorName: string;
    number: string;
    date: string;
    subtotal: number | null;     // as printed (and confirmed on the first screen)
    tax: number | null;
    total: number | null;
    lines: DraftLine[];
    extraCharges: ExtraCharge[];
}


// ===== Words =====

// Words that say nothing about which vendor or product it is
const VENDOR_FILLER = new Set(["inc", "llc", "co", "company", "corp", "of", "the", "and", "wine", "spirits", "beverage", "beverages", "distributing", "distributors", "distribution", "group", "ltd"]);
const PRODUCT_FILLER = new Set(["the", "and", "of", "cs", "case", "btl", "bottle", "ea", "each", "pk", "pack"]);

// "ISLAND WHITE RUM 12/1L" -> ["island", "white", "rum", "12", "1000ml"]
//     sizes become ml so "1L", "1.0 LTR" and a 1000 ml format all compare equal
export function words(text: string): string[] {
    const out: string[] = [];
    const cleaned = text.toLowerCase().replace(/[’']/g, "").replace(/(\d)\s+(ml|l|ltr|lt|oz)\b/g, "$1$2");
    for (const raw of cleaned.split(/[^a-z0-9.]+/)) {
        const w = raw.replace(/^\.+|\.+$/g, "");
        if (w === "") continue;
        const size = w.match(/^(\d+(?:\.\d+)?)(ml|l|ltr|lt)$/);
        out.push(size ? Math.round(Number(size[1]) * (size[2] === "ml" ? 1 : 1000)) + "ml" : w);
    }
    return out;
}

function sizeWord(unitSize: number, sizeUnit: string): string | null {
    if (sizeUnit === "ml") return Math.round(unitSize) + "ml";
    if (sizeUnit === "L") return Math.round(unitSize * 1000) + "ml";
    return null;
}


// ===== Vendor =====

// The vendor whose name words best overlap the printed name (at least half of them)
export function matchVendor(printed: string): string | null {
    const mine = words(printed).filter((w) => !VENDOR_FILLER.has(w));
    if (mine.length === 0) return null;
    let best: { id: string; score: number } | null = null;
    for (const vendor of db.vendors) {
        const theirs = words(vendor.companyName).filter((w) => !VENDOR_FILLER.has(w));
        if (theirs.length === 0) continue;
        const shared = theirs.filter((w) => mine.includes(w)).length;
        const score = shared / Math.min(theirs.length, mine.length);
        if (score >= 0.5 && (best === null || score > best.score)) best = { id: vendor.id, score };
    }
    return best?.id ?? null;
}


// ===== Lines =====

// How a line is remembered: by its item code when there is one, else by its words
export function lineKey(line: ScannedLine): string {
    return line.sku ? "sku:" + line.sku.toLowerCase() : "desc:" + words(line.description).join(" ");
}

// How well a purchase unit fits a line, 0 to about 1.3
//     share of the product's name words found in the line (the main signal)
//     + 0.2 IF the bottle size is in the line, + 0.1 IF the case size is ("12/1L" and a case of 12)
export function fitScore(line: ScannedLine, unit: PurchaseUnit): number {
    const format = findById(db.formats, unit.formatId);
    const product = findById(db.products, format?.productId ?? null);
    if (!format || !product) return 0;
    const lineWords = words(line.description + " " + line.packSize);
    const nameWords = words(product.name).filter((w) => !PRODUCT_FILLER.has(w));
    if (nameWords.length === 0) return 0;
    let score = nameWords.filter((w) => lineWords.includes(w)).length / nameWords.length;
    const size = sizeWord(format.unitSize, format.sizeUnit);
    if (size && lineWords.includes(size)) score += 0.2;
    const pack = (line.description + " " + line.packSize).match(/\b(\d+)\s*\//);
    if (pack && Number(pack[1]) === unit.unitAmount) score += 0.1;
    // "case" on the invoice should land on a case, "bottle"/"each" on a single
    const unitText = line.unit.toLowerCase();
    if (/case|cs/.test(unitText) && unit.unitAmount === 1) score -= 0.15;
    if (/bottle|btl|each|ea/.test(unitText) && unit.unitAmount > 1) score -= 0.15;
    return score;
}

// Is this purchase unit's product a supply?
export function unitIsSupply(unitId: string | null): boolean {
    const unit = findById(db.purchaseUnits, unitId);
    const format = findById(db.formats, unit?.formatId ?? null);
    return isSupply(findById(db.products, format?.productId ?? null));
}

// Does this line look like a supply before any match? Claude's mark, or the word list
export function looksLikeSupply(line: ScannedLine): boolean {
    return line.kind === "supply" || (line.kind === "item" && soundsLikeSupply(line.description));
}

// Remembered links and item codes are trusted as they are; name SUGGESTIONS only come
// from the same side (a bar towel is never suggested as a towel-named liqueur)
export interface Match {
    purchaseUnitId: string | null;
    how: MatchHow;
    asCharge?: boolean;
    knownAs?: string;
}

export function matchLine(line: ScannedLine, vendorId: string | null): Match {
    const key = lineKey(line);
    if (vendorId) {
        const link = db.invoiceItemLinks.find((l) => l.vendorId === vendorId && l.key === key);
        if (link?.asCharge) return { purchaseUnitId: null, how: "remembered", asCharge: true };
        if (link && findById(db.purchaseUnits, link.purchaseUnitId)) return inThisPack(line, link.purchaseUnitId, "remembered", link.packed);
    }
    if (line.sku) {
        const sku = line.sku.toLowerCase();
        const bySku = db.purchaseUnits.filter((u) => u.sku && u.sku.toLowerCase() === sku);
        // Only this vendor's codes: another vendor's 10432 is a different product
        const pick = bySku.find((u) => vendorId !== null && u.vendorId === vendorId) ?? bySku.find((u) => u.vendorId === null);
        if (pick) return inThisPack(line, pick.id, "code");
    }
    // This vendor's products first; any vendor's if none fit
    const supply = looksLikeSupply(line);
    const sameSide = db.purchaseUnits.filter((u) => unitIsSupply(u.id) === supply);
    const pools = [sameSide.filter((u) => vendorId && u.vendorId === vendorId), sameSide];
    for (const pool of pools) {
        let best: { id: string; score: number } | null = null;
        for (const unit of pool) {
            const score = fitScore(line, unit);
            if (score >= 0.6 && (best === null || score > best.score)) best = { id: unit.id, score };
        }
        if (best) return inThisPack(line, best.id, "suggested");
    }
    return { purchaseUnitId: null, how: "none" };
}

// We know the product. Is this the same pack as the way to buy it we matched?
//     before = how the line said it was packed when it was remembered
//     IF it's packed the same as last time, or holds the same amount, or the line isn't clear -> yes
//     ELSE this vendor's other way to buy that product with the same amount in it, IF there is one
//     ELSE ask to add it, under the product it already is (not IF that was only a guess from the name)
function inThisPack(line: ScannedLine, unitId: string, how: MatchHow, before?: string): Match {
    const same: Match = { purchaseUnitId: unitId, how };
    const unit = findById(db.purchaseUnits, unitId);
    const format = findById(db.formats, unit?.formatId ?? null);
    if (!unit || !format || unitIsSupply(unitId)) return same;
    const pack = packOfLine(line, false);
    if (!pack.sure || packText(pack) === before) return same;
    const matches = holdsSame(pack, unit);
    if (matches === true || (matches === null && before === undefined)) return same;
    for (const other of db.purchaseUnits) {
        if (other.vendorId !== unit.vendorId || findById(db.formats, other.formatId)?.productId !== format.productId) continue;
        if (holdsSame(pack, other) === true) return { purchaseUnitId: other.id, how };
    }
    return { purchaseUnitId: null, how: "none", knownAs: how === "suggested" ? undefined : format.productId };
}

// "12 x 750 ml"
export function packText(pack: Pack): string {
    return pack.unitsPer + " x " + pack.size + " " + pack.unit;
}

// Does a pack hold the same amount as a way to buy it? (12 x 750 ml = a case of 12 750s; null = can't compare)
function holdsSame(pack: Pack, unit: PurchaseUnit): boolean | null {
    const format = findById(db.formats, unit.formatId);
    const one = format === null ? null : convert(format.unitSize, format.sizeUnit, pack.unit);
    if (one === null) return null;
    const theirs = one * unit.unitAmount;
    const ours = pack.size * pack.unitsPer;
    return Math.abs(ours - theirs) <= Math.max(ours, theirs) * 0.02;      // a 1/6 barrel is 5.16 or 5.17 gal
}

// How one line starts out: as a product (matched or not), a charge, or skipped
//     supply: from the matched product IF there is one, else from how the line looks
function startLine(line: ScannedLine, vendorId: string | null): Pick<DraftLine, "purchaseUnitId" | "how" | "use" | "supply" | "knownAs"> {
    const supply = looksLikeSupply(line);
    // Nothing shipped and nothing charged (out of stock): nothing to enter
    if (line.quantity === 0 && !line.lineTotal) return { purchaseUnitId: null, how: "none", use: "skip", supply };
    if (line.kind === "fee" || line.kind === "credit") return { purchaseUnitId: null, how: "none", use: "charge", supply: false };
    const match = matchLine(line, vendorId);
    if (match.asCharge) return { purchaseUnitId: null, how: "remembered", use: "charge", supply: false };
    // Printed as 0 but charged, and not a product we know: most likely a service
    if (match.purchaseUnitId === null && line.zeroQuantity) return { purchaseUnitId: null, how: "none", use: "charge", supply: false };
    return {
        purchaseUnitId: match.purchaseUnitId, how: match.how, use: "product", knownAs: match.knownAs,
        supply: match.purchaseUnitId ? unitIsSupply(match.purchaseUnitId) : supply
    };
}

// Everything matched as well as it can be, ready for the manager to check
export function buildDraft(scan: ScannedInvoice): Draft {
    const vendorId = matchVendor(scan.vendorName);
    return {
        vendorId,
        vendorName: scan.vendorName,
        number: scan.invoiceNumber,
        date: scan.invoiceDate,
        subtotal: scan.subtotal,
        tax: scan.tax,
        total: scan.total,
        lines: scan.lines.map((line) => ({
            scanned: line,
            ...startLine(line, vendorId),
            quantity: line.quantity,
            unitPrice: line.unitPrice ?? 0
        })),
        extraCharges: []
    };
}

// Re-match after the manager picks a different vendor (remembered links are per vendor)
//     lines the manager picked or changed by hand stay as they are
export function rematch(draft: Draft, vendorId: string | null): Draft {
    return {
        ...draft,
        vendorId,
        lines: draft.lines.map((l) => (l.how !== "picked" ? { ...l, knownAs: undefined, ...startLine(l.scanned, vendorId) } : l))
    };
}

// What a line costs (credits are negative)
export function lineAmount(line: DraftLine): number {
    return Math.round(line.quantity * line.unitPrice * 100) / 100;
}

// The money check: what's going on the invoice vs. what the invoice says to pay
//     products = everything stocked; supplies = the part of that which isn't ingredients
export function draftTotals(draft: Draft) {
    let products = 0;
    let supplies = 0;
    let charges = 0;
    for (const line of draft.lines) {
        if (line.use === "product" && line.purchaseUnitId) products += lineAmount(line);
        if (line.use === "product" && line.purchaseUnitId && line.supply) supplies += lineAmount(line);
        if (line.use === "charge") charges += lineAmount(line);
    }
    for (const extra of draft.extraCharges) charges += extra.amount;
    const tax = draft.tax ?? 0;
    const entered = Math.round((products + charges + tax) * 100) / 100;
    const target = draft.total ?? (draft.subtotal !== null ? draft.subtotal + tax : null);
    return {
        products, supplies, ingredients: Math.round((products - supplies) * 100) / 100, charges, tax, entered, target,
        off: target === null ? null : Math.round((entered - target) * 100) / 100
    };
}


// ===== New product from a line =====

// What's in one of what was bought: "12/1L" -> 12 one-liter bottles (_shared/pack-size.ts reads it)
//     a supply is counted as it comes: "MOP HEAD 24OZ" is one mop head, not 24 ounces of it
//     sure = FALSE when a person should check it before it becomes a cost
export function packOfLine(line: ScannedLine, supply: boolean): Pack {
    const pack = readPack(line.description, line.packSize, line.unit);
    if (!supply) return pack;
    return pack.unitsPer === 1 && pack.packaging !== "jug" ? { unitsPer: 1, size: 1, unit: "each", packaging: "each", sure: true } : { ...pack, sure: true };
}

// Unmatched lines whose size needs a person's eye before they become products
export function unsureLines(draft: Draft): number[] {
    return unmatchedLines(draft).filter((i) => !packFor(draft.lines[i]).sure);
}

// The manager typed part of how a line is packed: that settles it
//     IF the kind of unit changed (ml -> lb) -> the packaging word follows it
export function typePack(line: DraftLine, change: Partial<Pick<Pack, "unitsPer" | "size" | "unit">>): DraftLine {
    const was = packFor(line);
    const pack = { ...was, ...change, sure: true };
    if (familyOf(pack.unit) !== familyOf(was.unit)) {
        const words: Record<string, string> = { volume: "bottle", weight: "bag", count: "each" };
        pack.packaging = words[familyOf(pack.unit) ?? "count"] ?? "each";
    }
    return { ...line, pack };
}

// What one of them costs, so a wrong case size stands out ("$240.00 each" for a bottle of Tito's)
export function eachCosts(line: DraftLine): number {
    return line.unitPrice / packFor(line).unitsPer;
}

// The pack a new product would get: what the manager typed, ELSE what the line says
export function packFor(line: DraftLine): Pack {
    return line.pack ?? packOfLine(line.scanned, line.supply);
}

const FAMILY_WORDS: [string, RegExp][] = [
    ["Beer", /\b(beer|lager|ale|ipa|stout|pilsner|porter|seltzer|cider|keg|bbl)\b/i],
    ["Wine", /\b(wine|cabernet|cab|merlot|pinot|chardonnay|chard|sauvignon|riesling|rose|prosecco|champagne|cava|malbec|zinfandel|blend)\b/i],
    ["Spirits", /\b(rum|vodka|gin|tequila|mezcal|whiskey|whisky|bourbon|rye|scotch|brandy|cognac|liqueur|vermouth|amaro|aperol|campari|bitters|schnapps|triple sec|blanco|reposado|anejo|añejo|aperitivo|aperitif|absinthe|pisco|cachaca|sake|soju|cognac|armagnac)\b/i],
    ["Produce", /\b(lime|limes|lemon|lemons|orange|oranges|mint|grapefruit|berries|cucumber|jalapeno)\b/i],
    ["Non-alcoholic", /\b(soda|tonic|juice|syrup|ginger beer|cola|water|puree|mixer)\b/i]
];

export function guessFamily(description: string): string {
    const hit = FAMILY_WORDS.find(([, pattern]) => pattern.test(description));
    return hit && FAMILIES.includes(hit[0]) ? hit[0] : "Other";
}

// "ISLAND WHITE RUM 12/1L" -> "Island White Rum"
export function productName(line: ScannedLine, supply = false): string {
    const name = supply ? line.description.replace(/\b\d+\s*\/\s*\d+(\.\d+)?\s*(ML|L|LTR|LT|OZ)\b/gi, "").replace(/\s+/g, " ").trim() : withoutSizes(line.description);
    // Capitalize each word (not letters after an apostrophe: "Tito's", not "Tito'S")
    return name.toLowerCase().split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") || line.description;
}

// Make a product, size and way-to-buy from a line, through the same code as the
// spreadsheet import (so it's tested), and return the new purchase unit's id
//     a supply gets a supply family, so it never becomes an ingredient
//     knownAs = the product it already is, bought a new way: its name is used, so it isn't made twice
//     its first price is dated like the invoice (today IF the date is missing or a misread future one),
//     so scanning an old invoice doesn't make its price look newer than it is
export function createProductFromLine(line: ScannedLine, vendorId: string, supply: boolean, invoiceDate: string, pack = packOfLine(line, supply), knownAs?: string): string | null {
    const vendor = findById(db.vendors, vendorId);
    if (!vendor) return null;
    const known = findById(db.products, knownAs ?? null);
    const row: ProductRow = {
        line: 0, name: known?.name ?? productName(line, supply), family: supply ? guessSupplyFamily(line.description) : guessFamily(line.description), category: "",
        size: pack.size, unit: pack.unit, packaging: pack.packaging, vendor: vendor.companyName,
        buyAs: pack.unitsPer > 1 ? "case" : pack.packaging === "keg" ? "keg" : "single",
        unitsPer: pack.unitsPer, price: line.unitPrice, par: null, barcode: "", status: "new", problem: ""
    };
    importProductRows([row], invoiceDate !== "" && invoiceDate < today() ? invoiceDate : now());
    const product = known ?? db.products.find((p) => p.name.toLowerCase() === row.name.toLowerCase());
    const format = db.formats.find((f) => f.productId === product?.id && f.unitSize === row.size && f.sizeUnit === row.unit);
    const unit = db.purchaseUnits.find((u) => u.formatId === format?.id && u.vendorId === vendorId && u.unitAmount === row.unitsPer);
    if (unit && line.sku && !unit.sku) {
        unit.sku = line.sku;
        commit();
    }
    return unit?.id ?? null;
}


// ===== Filling in a new bar from its invoices =====

// "SOUTHERN GLAZER'S WINE & SPIRITS OF TN, LLC" -> "Southern Glazer's Wine & Spirits of TN"
//     drop the legal ending (LLC, Inc), title-case words, keep codes (TN, RNDC) as printed
export function vendorDisplayName(printed: string): string {
    const trimmed = printed.replace(/[,.\s]+(llc|inc|incorporated|co|corp|corporation|ltd)\.?\s*$/i, "").trim();
    return trimmed.split(/\s+/).map((word) => {
        if (/^(of|and|the)$/i.test(word)) return word.toLowerCase();
        // Codes stay as printed: two letters (TN) or no vowels (RNDC); real words don't
        if (/^[A-Z&]+$/.test(word) && (word.length <= 2 || !/[AEIOUY]/.test(word))) return word;
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }).join(" ") || "New vendor";
}

// The vendor for this draft, adding it if it's new
export function ensureVendor(draft: Draft): string {
    return draft.vendorId ?? createVendor(vendorDisplayName(draft.vendorName));
}

// The product lines nothing matched (charges and skipped lines aren't products)
export function unmatchedLines(draft: Draft): number[] {
    const out: number[] = [];
    for (let i = 0; i < draft.lines.length; i++) {
        const line = draft.lines[i];
        if (line.use === "product" && !line.purchaseUnitId) out.push(i);
    }
    return out;
}

// One click for a bar's first invoices: every unmatched line becomes a product
//     add the vendor IF it's new
//     IF it's not clear how a line is packed -> leave it, so nobody's costs are built on a guess
//     FOR each unmatched line -> product, bottle size and way to buy it, at this price
//     the new products are matched, so they're remembered when the invoice is created
export function addUnmatchedAsProducts(draft: Draft): { draft: Draft; added: number } {
    const vendorId = ensureVendor(draft);
    let added = 0;
    const unsure = unsureLines(draft);
    const lines = draft.lines.map((line, i) => {
        if (!unmatchedLines(draft).includes(i) || unsure.includes(i)) return line;
        const unitId = createProductFromLine({ ...line.scanned, unitPrice: line.unitPrice }, vendorId, line.supply, draft.date, packFor(line), line.knownAs);
        if (!unitId) return line;
        added++;
        return { ...line, purchaseUnitId: unitId, how: "picked" as MatchHow };
    });
    return { draft: { ...draft, vendorId, lines }, added };
}


// ===== Create the invoice =====

// Make the draft invoice and remember every match for next time. Returns the invoice id.
//     IF the vendor is new -> add it first
//     product lines with a product -> invoice lines
//     charge lines, added charges and tax -> charges (so the total is what's owed)
//     anything not entered is listed in the invoice's note, so nothing silently disappears
export function createInvoiceFromDraft(draft: Draft): string {
    const vendorId = ensureVendor(draft);
    const invoiceId = makeId();
    const products = draft.lines.filter((l) => l.use === "product" && l.purchaseUnitId);
    const charges = draft.lines.filter((l) => l.use === "charge");
    const left = draft.lines.filter((l) => !products.includes(l) && !charges.includes(l));
    const invoiceDate = draft.date || today();
    db.invoices.push({
        id: invoiceId, vendorId, orderId: null, number: draft.number, invoiceDate,
        status: "unreconciled", askCount: closeCount(invoiceDate),
        note: "Scanned from a photo." + (left.length > 0 ? " Not entered: " + left.map((l) => l.scanned.description).join("; ") + "." : "")
    });
    for (const line of products) {
        db.invoiceLines.push({ id: makeId(), invoiceId, purchaseUnitId: line.purchaseUnitId!, quantity: line.quantity, unitPrice: line.unitPrice });
    }
    for (const line of charges) {
        db.invoiceCharges.push({ id: makeId(), invoiceId, description: line.scanned.description, amount: lineAmount(line) });
    }
    for (const extra of draft.extraCharges) {
        if (extra.amount !== 0) db.invoiceCharges.push({ id: makeId(), invoiceId, description: extra.description || "Charge", amount: extra.amount });
    }
    if (draft.tax) db.invoiceCharges.push({ id: makeId(), invoiceId, description: "Tax", amount: draft.tax });

    // Remember: products by purchase unit, and item lines that are really charges
    for (const line of draft.lines) {
        if (line.scanned.kind !== "item" && line.scanned.kind !== "supply") continue;
        const asCharge = line.use === "charge";
        if (!asCharge && !(line.use === "product" && line.purchaseUnitId)) continue;
        const key = lineKey(line.scanned);
        const link = db.invoiceItemLinks.find((l) => l.vendorId === vendorId && l.key === key);
        const remembered = { purchaseUnitId: asCharge ? "" : line.purchaseUnitId!, asCharge, packed: packText(packOfLine(line.scanned, line.supply)) };
        if (link) Object.assign(link, remembered);
        else db.invoiceItemLinks.push({ id: makeId(), vendorId, key, ...remembered });
    }
    commit();
    return invoiceId;
}

// The manager flips a line between ingredient and supply
//     IF it's matched to a product -> the product changes too (it's the same thing next time)
export function setLineSupply(draft: Draft, index: number, supply: boolean): Draft {
    const line = draft.lines[index];
    if (line.purchaseUnitId) {
        const unit = findById(db.purchaseUnits, line.purchaseUnitId);
        const format = findById(db.formats, unit?.formatId ?? null);
        if (format) setSupply(format.productId, supply);
    }
    // Lines matched to the same product follow it
    const lines = draft.lines.map((l, i) => (i === index || (line.purchaseUnitId && l.purchaseUnitId === line.purchaseUnitId) ? { ...l, supply } : l));
    return { ...draft, lines };
}

// "Island White Rum · 1000 ml bottle · case of 12", for the product picker
export function unitLabel(unit: PurchaseUnit): string {
    const format = findById(db.formats, unit.formatId);
    const product = findById(db.products, format?.productId ?? null);
    return (product?.name ?? "?") + " · " + (format ? sizeText(format) : "") + " · " + shownBuy(unit);
}
