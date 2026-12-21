// ===== measure.ts =====
// US and metric: the math, and how an amount reads.
//
// Agave is for US bars, so US measurements (oz, cups, lb, °F) are the normal setting.
// Settings > Measurements switches to metric. Two places use it:
//
//     READING a typed recipe    IF set to US -> "1 kg" is saved as 2.2 lb, "180°C" as 355°F
//     SHOWING an amount         IF set to metric -> "2 lb" shows as 900 g ("as saved" when set to US)
//
// Showing never changes what's saved, and costing works with either (units.ts).
// Counts ("3 cloves") and small spoons (tsp, Tbsp, dash, barspoon) are the same in both.

import { convert } from "./units";
import { formatFraction } from "./utils";
import { measures } from "../measures";

export interface Measure {
    amount: number;
    unit: string;
}

const CLOSE = 0.02;         // a rounder number is fine if it's within 2%

// The roundest number that's still close: tries each step from coarse to fine
//     2.2046 -> 2.2,  8.82 -> 8.75,  29.57 -> 30
function neat(amount: number, steps: number[]): number {
    for (const step of steps) {
        const rounded = Math.round(amount / step) * step;
        if (rounded > 0 && Math.abs(rounded - amount) / amount <= CLOSE) return Number(rounded.toFixed(3));
    }
    return Number(amount.toFixed(2));
}

const US_STEPS = [1, 0.5, 0.25, 0.1, 0.05];
const METRIC_STEPS = [10, 5, 2.5, 1, 0.5, 0.1];
const BIG_METRIC_STEPS = [1, 0.5, 0.25, 0.1, 0.05];      // kg and L

// Metric -> what a US kitchen would write (anything else is returned as it was)
//     WEIGHT   under 5 g -> stays grams (0.1 oz isn't something you can weigh)
//              under 1 lb -> oz (wt),  ELSE lb
//     VOLUME   5 ml is a tsp and, in food, 15 ml a Tbsp;  up to 2 quarts -> fl oz
//              up to a gallon -> quart,  ELSE gal
export function toUS({ amount, unit }: Measure, drink = false): Measure {
    if (!(amount > 0)) return { amount, unit };
    if (unit === "g" || unit === "kg") {
        const grams = convert(amount, unit, "g")!;
        if (grams < 5) return { amount, unit };
        const to = grams < 450 ? "oz (wt)" : "lb";
        return { amount: neat(convert(grams, "g", to)!, US_STEPS), unit: to };
    }
    if (unit === "ml" || unit === "L") {
        const ml = convert(amount, unit, "ml")!;
        const to = ml < 7 ? "tsp" : !drink && ml <= 20 ? "Tbsp" : ml < 1893 ? "fl oz" : ml < 3700 ? "quart" : "gal";
        return { amount: neat(convert(ml, "ml", to)!, US_STEPS), unit: to };
    }
    return { amount, unit };
}

// US -> metric (spoons, dashes, barspoons, counts and kegs stay as they are)
export function toMetric({ amount, unit }: Measure): Measure {
    if (!(amount > 0)) return { amount, unit };
    const weight = unit === "oz (wt)" || unit === "lb";
    if (!weight && !["fl oz", "cup", "pint", "quart", "gal"].includes(unit)) return { amount, unit };
    const small = convert(amount, unit, weight ? "g" : "ml")!;
    if (small >= 990) return { amount: neat(small / 1000, BIG_METRIC_STEPS), unit: weight ? "kg" : "L" };
    return { amount: neat(small, METRIC_STEPS), unit: weight ? "g" : "ml" };
}

// The amount to show someone, in their measurements
export function shownMeasure(amount: number, unit: string): Measure {
    return measures() === "metric" ? toMetric({ amount, unit }) : { amount, unit };
}


// ===== Inside directions =====

const toF = (c: number) => { const f = c * 9 / 5 + 32; return f >= 250 ? Math.round(f / 5) * 5 : Math.round(f); };
const toC = (f: number) => { const c = (f - 32) * 5 / 9; return c >= 120 ? Math.round(c / 5) * 5 : Math.round(c); };

// A number the way people type it: "200", "1.5", "1,5", "1,500", "1/2", "1 1/2", "½", "1½"
const NUMBER = "\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|(?:\\d+\\s?)?[¼½¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?";
const TO = "\\s*(?:-|–|\\ba\\b|\\bto\\b)\\s*";           // "180-200", "180 a 200"
const PARTS: Record<string, number> = { "¼": 1 / 4, "½": 1 / 2, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8 };

// "1 1/2" -> 1.5, "1,5" -> 1.5, "1,500" -> 1500, "½" -> 0.5
function numberOf(typed: string): number {
    const text = /^[1-9]\d{0,2},\d{3}$/.test(typed) ? typed.replace(",", "") : typed.replace(",", ".");
    let total = 0;
    for (const part of text.replace(/[¼½¾⅓⅔⅛]/, " $&").trim().split(/\s+/)) {
        const [top, bottom] = part.split("/");
        total += PARTS[part] ?? (bottom ? Number(top) / Number(bottom) : Number(part));
    }
    return total;
}

// TRUE when the number really starts here, not partway into another one
//     "1,250,000 g", "10-12-200 ml", "1 y 1/2 litro" -> FALSE, so it stays the way it was typed
function startsHere(text: string, at: number): boolean {
    const before = text.slice(0, at);
    return !/[\d.,/¼½¾⅓⅔⅛–-]$/.test(before) && !/\d\s+(?:y|and|a|to|-|–)\s+$/i.test(before);
}

// TRUE when "3 - 180" really is a range, not step 3 and then a number ("180 a 200" always is)
function isRange(from: number, dash: string | undefined, to: number): boolean {
    return dash === undefined || /[a-z]/i.test(dash) || (from < to && to <= from * 3);
}

// Degrees only count when they say which kind: "180°C", "180 C", "350 °F", "180 grados C", "-18°C"
//     "bake at 180 degrees" is left alone, since it could be either
//     a bare "C" only counts on an oven-sized number: "2 c flour" is cups, and "100 c/u" is "each"
const degrees = (letter: string, word: string, more: string) => new RegExp(
    "([-−]?\\d+(?:\\.\\d+)?)(?:\\s*[°º]\\s*" + letter + "?)?(?:(" + TO + ")(\\d+(?:\\.\\d+)?))?\\s*(°|º|degrees|grados)?\\s*(?:" + letter + "|(" + word + "))\\b(?![/)])" + more, "gi");
const CELSIUS = degrees("C", "Celsius|centígrados", "(?!\\s*\\([^)]*F\\))");        // "180°C (350°F)" already has both
const FAHRENHEIT = degrees("F", "Fahrenheit", "(?:\\s*\\(([^)]*°C)\\))?");
const AMOUNT = new RegExp("(" + NUMBER + ")(?:(" + TO + ")(" + NUMBER + "))?\\s*"
    + "(mililitros?|milliliters?|ml|litros?|liters?|l|kilogramos?|kilograms?|kilos?|kg|gramos?|grams?|g)\\b(?![/)])(?!\\s+(?:y|and)\\s+(?:medi[oa]|half|(?:un\\s+|tres\\s+)?cuartos?|\\d+\\/|[¼½¾⅓⅔⅛]))", "gi");

// One "180°C" or "180-200°C" -> the other kind, or null to leave it as typed
function otherDegrees(text: string, at: number, from: string, dash: string | undefined, to: string | undefined, marked: boolean, change: (n: number) => number): string | null {
    const before = text.slice(0, at);
    if (!startsHere(text, at) || /[\w°º]$/.test(before) || /\b(?:menos|minus)\s+$/i.test(before)) return null;
    const first = Number(from.replace("−", "-")), last = to === undefined ? first : Number(to);
    if ((!marked && last < 50) || !isRange(first, dash, last)) return null;
    return (change(first) || 0) + (to === undefined ? "" : dash! + change(last));
}

function metricUnit(word: string): string {
    const w = word.toLowerCase();
    return w.startsWith("ml") || w.startsWith("mil") ? "ml" : w.startsWith("k") ? "kg" : w.startsWith("l") ? "L" : "g";
}

// Directions as a US kitchen reads them, with what was typed kept beside it
//     "Bake at 180°C with 200 ml water" -> "Bake at 355°F (180°C) with 6 3/4 fl oz (200 ml) water"
//     a range changes both ends: "180-200°C" -> "355-390°F (180-200°C)"
//     ANYTHING it can't be sure of stays exactly as typed: a wrong amount is worse than a metric one
export function directionsToUS(text: string, drink = false): string {
    return text
        .replace(CELSIUS, (typed: string, from: string, dash: string | undefined, to: string | undefined, sign: string | undefined, word: string | undefined, at: number) => {
            const us = otherDegrees(text, at, from, dash, to, Boolean(sign ?? word) || /[°º]/.test(typed), toF);
            return us === null ? typed : us + "°F (" + from + (to === undefined ? "" : dash! + to) + "°C)";
        })
        .replace(AMOUNT, (typed: string, from: string, dash: string | undefined, to: string | undefined, word: string, at: number, whole: string) => {
            const unit = metricUnit(word);
            if (!startsHere(whole, at) || !isRange(numberOf(from), dash, to === undefined ? 0 : numberOf(to))) return typed;
            const low = toUS({ amount: numberOf(from), unit }, drink);
            const high = to === undefined ? low : toUS({ amount: numberOf(to), unit }, drink);
            if (low.unit === unit || low.unit !== high.unit) return typed;
            const amount = formatFraction(low.amount) + (to === undefined ? "" : dash! + formatFraction(high.amount));
            return amount + " " + low.unit.replace(" (wt)", "") + " (" + typed.trim() + ")";
        });
}

// Directions as they're shown: °F reads as °C when someone's set to metric
export function shownDirections(text: string): string {
    if (measures() !== "metric") return text;
    return text.replace(FAHRENHEIT, (typed: string, from: string, dash: string | undefined, to: string | undefined, sign: string | undefined, word: string | undefined, celsius: string | undefined, at: number) => {
        if (celsius) return celsius;            // "355°F (180°C)": what was typed
        const metric = otherDegrees(text, at, from, dash, to, Boolean(sign ?? word) || /[°º]/.test(typed), toC);
        return metric === null ? typed : metric + "°C";
    });
}
