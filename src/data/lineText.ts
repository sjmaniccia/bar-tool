// ===== lineText.ts =====
// How one ingredient line reads, the same everywhere (scan check, recipe page, spec sheet):
//     2 onions, chopped          a count: never "2 each onions"
//     3 cloves garlic            a count of something ("clove"), plural when more than one
//     1 1/2 cups flour           a measure (spoken measures read plural)
//     Salt to taste              no amount: the name, then the note
// "each" stays the unit behind the scenes (costing counts in it); it's just never shown.

import { formatFraction } from "./utils";
import { shownMeasure } from "./measure";
import { language } from "../language";
import { SPANISH_COUNTS, SPANISH_UNITS } from "../spanish";

export interface LineParts {
    amount: number | null;
    unit: string;
    countWord: string;
    note: string;
}

// A unit as it's shown: "fl oz" stays "fl oz" in English; in Spanish "2 tazas", "3/4 oz" (spanish.ts)
export function unitText(unit: string, amount: number): string {
    const spanish = language() === "es" ? SPANISH_UNITS[unit.toLowerCase()] : undefined;
    return spanish ? spanish[amount > 1 ? 1 : 0] : unit;
}

// "3/4 fl oz", "3/4 oz" in Spanish, "22.5 ml" in metric
export function measureText(amount: number, unit: string): string {
    const shown = shownMeasure(amount, unit);
    return formatFraction(shown.amount) + " " + unitText(shown.unit, shown.amount);
}

// What's being counted: "cloves", or "dientes" in Spanish (a word the list doesn't know stays as written)
function countText(word: string, amount: number): string {
    const key = word.toLowerCase();
    const known = [key, key.replace(/s$/, "")].find((k) => Object.hasOwn(SPANISH_COUNTS, k));
    const spanish = language() === "es" && known !== undefined ? SPANISH_COUNTS[known] : undefined;
    return spanish ? spanish[amount > 1 ? 1 : 0] : plural(word, amount);
}

// The count word in its box: "diente" for someone using Spanish, and back to "clove" to save it
export function countWordShown(word: string): string {
    return word === "" ? "" : countText(word, 1);
}

export function countWordSaved(typed: string): string {
    const word = typed.trim().toLowerCase();
    if (language() !== "es") return word;
    return Object.keys(SPANISH_COUNTS).find((english) => SPANISH_COUNTS[english].some((s) => s.toLowerCase() === word)) ?? word;
}

// "clove" -> "cloves", "bunch" -> "bunches", "leaf" -> "leaves" (more than one)
export function plural(word: string, amount: number): string {
    if (word === "" || amount <= 1) return word;
    if (/(lea|loa|hal)f$/.test(word)) return word.slice(0, -1) + "ves";
    if (/[^s]s$/i.test(word)) return word;                                         // already plural: "eggs"
    if (/[^aeiou]y$/i.test(word)) return word.slice(0, -1) + "ies";               // "berry" -> "berries"
    if (/(ch|sh|x|s)$/.test(word)) return word + "es";
    return word + "s";
}

// The amount part on its own: "2", "3 cloves", "1/2 cup", "" (none)
//     in metric, "2 lb" reads "900 g" (measure.ts); what's saved doesn't change
export function amountText(line: LineParts): string {
    if (line.amount === null || line.amount <= 0) return "";
    const shown = shownMeasure(line.amount, line.unit);
    const number = formatFraction(shown.amount);
    if (line.unit === "each" || line.unit === "") return line.countWord ? number + " " + countText(line.countWord, line.amount) : number;
    if (language() === "es") return number + " " + unitText(shown.unit, shown.amount);
    return number + " " + (SPOKEN.has(shown.unit) ? plural(shown.unit, shown.amount) : shown.unit);
}

// Measures people say in the plural ("2 cups"); short ones stay as is ("2 tbsp", "2 fl oz")
const SPOKEN = new Set(["cup", "pint", "quart", "gallon"]);

// The whole line
//     amount        -> "2 onions, chopped"
//     no amount     -> "Salt to taste" (the name starts with a capital)
export function lineText(line: LineParts, name: string): string {
    const amount = amountText(line);
    if (amount === "") {
        const named = name.charAt(0).toUpperCase() + name.slice(1);
        return line.note ? named + " " + line.note : named;
    }
    // A bare count of the thing itself: "2 onions", not "2 onion"
    const bareCount = (line.unit === "each" || line.unit === "") && line.countWord === "";
    const shown = bareCount ? plural(name, line.amount ?? 0) : name;
    return amount + " " + shown + (line.note ? ", " + line.note : "");
}

// For unit pickers: "each" reads as "count" (it's what the amount means)
export function unitLabel(unit: string): string {
    if (language() === "es") return unit === "each" ? "pieza" : SPANISH_UNITS[unit.toLowerCase()]?.[0] ?? unit;
    return unit === "each" ? "count" : unit;
}
