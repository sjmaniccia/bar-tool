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

// Degrees only count when they say which kind: "180°C", "180 C", "350 °F", "180 grados C"
//     "bake at 180 degrees" is left alone, since it could be either
const CELSIUS = /(\d+(?:\.\d+)?)\s*(?:°|º|degrees|grados)?\s*(?:C|Celsius|centígrados)\b(?!\))/gi;
const FAHRENHEIT = /(\d+(?:\.\d+)?)\s*(?:°|º|degrees|grados)?\s*(?:F|Fahrenheit)\b(?:\s*\(\d+°C\))?/gi;
const AMOUNT = /(\d+(?:\.\d+)?)\s*(ml|mililitros?|milliliters?|l|litros?|liters?|g|gramos?|grams?|kg|kilos?|kilogramos?|kilograms?)\b(?!\))/gi;

function metricUnit(word: string): string {
    const w = word.toLowerCase();
    return w.startsWith("ml") || w.startsWith("mil") ? "ml" : w.startsWith("k") ? "kg" : w.startsWith("l") ? "L" : "g";
}

// Directions as a US kitchen reads them, with what was typed kept beside it
//     "Bake at 180°C with 200 ml water" -> "Bake at 355°F (180°C) with 6 3/4 fl oz (200 ml) water"
export function directionsToUS(text: string, drink = false): string {
    return text
        .replace(CELSIUS, (_, c: string) => toF(Number(c)) + "°F (" + c + "°C)")
        .replace(AMOUNT, (typed: string, n: string, word: string) => {
            const us = toUS({ amount: Number(n), unit: metricUnit(word) }, drink);
            return us.unit === metricUnit(word) ? typed : formatFraction(us.amount) + " " + us.unit.replace(" (wt)", "") + " (" + typed + ")";
        });
}

// Directions as they're shown: °F reads as °C when someone's set to metric
export function shownDirections(text: string): string {
    if (measures() !== "metric") return text;
    return text.replace(FAHRENHEIT, (typed: string, f: string) => /\((\d+°C)\)/.exec(typed)?.[1] ?? toC(Number(f)) + "°C");
}
