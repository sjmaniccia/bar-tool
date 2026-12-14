// ===== measure.test.ts =====
// US and metric amounts: what a typed metric recipe is saved as, and how amounts show in metric.

import { afterEach, describe, expect, test } from "vitest";
import { setMeasures } from "../measures";
import { setLanguage } from "../language";
import { amountText, measureText } from "./lineText";
import { directionsToUS, shownDirections, toMetric, toUS } from "./measure";
import { convert } from "./units";

afterEach(() => {
    setMeasures("us");
    setLanguage("en");
});

const us = (amount: number, unit: string, drink = false) => { const m = toUS({ amount, unit }, drink); return m.amount + " " + m.unit; };
const metric = (amount: number, unit: string) => { const m = toMetric({ amount, unit }); return m.amount + " " + m.unit; };

describe("metric to US", () => {
    test("weights", () => {
        expect(us(1, "kg")).toBe("2.2 lb");
        expect(us(500, "g")).toBe("1.1 lb");
        expect(us(250, "g")).toBe("8.75 oz (wt)");
        expect(us(100, "g")).toBe("3.5 oz (wt)");
        expect(us(2, "g")).toBe("2 g");                 // too little to weigh in ounces
    });

    test("volumes, in food and in drinks", () => {
        expect(us(5, "ml")).toBe("1 tsp");
        expect(us(15, "ml")).toBe("1 Tbsp");
        expect(us(15, "ml", true)).toBe("0.5 fl oz");
        expect(us(45, "ml", true)).toBe("1.5 fl oz");
        expect(us(60, "ml", true)).toBe("2 fl oz");
        expect(us(250, "ml")).toBe("8.5 fl oz");
        expect(us(1, "L")).toBe("34 fl oz");
        expect(us(2, "L")).toBe("2.1 quart");
    });

    test("everything else is left alone", () => {
        expect(us(2, "cup")).toBe("2 cup");
        expect(us(3, "each")).toBe("3 each");
        expect(us(0, "ml")).toBe("0 ml");
    });

    test("is never more than 2% off what was typed", () => {
        for (const unit of ["g", "ml"]) {
            for (let n = 5; n <= 6000; n += 7) {
                const m = toUS({ amount: n, unit });
                expect(Math.abs(convert(m.amount, m.unit, unit)! - n) / n).toBeLessThan(0.021);
            }
        }
    });
});

describe("showing metric", () => {
    test("bar and kitchen amounts", () => {
        expect(metric(0.75, "fl oz")).toBe("22.5 ml");
        expect(metric(1, "fl oz")).toBe("30 ml");
        expect(metric(2, "fl oz")).toBe("60 ml");
        expect(metric(1, "cup")).toBe("240 ml");
        expect(metric(1, "lb")).toBe("450 g");
        expect(metric(2.2, "lb")).toBe("1 kg");
        expect(metric(34, "fl oz")).toBe("1 L");
        expect(metric(1, "tsp")).toBe("1 tsp");
        expect(metric(3, "each")).toBe("3 each");
    });

    test("only when it's switched on, in either language", () => {
        const line = { amount: 2, unit: "cup", countWord: "", note: "" };
        expect(amountText(line)).toBe("2 cups");
        setMeasures("metric");
        expect(amountText(line)).toBe("470 ml");
        expect(measureText(0.75, "fl oz")).toBe("22 1/2 ml");
        setLanguage("es");
        expect(amountText({ ...line, amount: 3, unit: "each", countWord: "clove" })).toBe("3 dientes");
    });
});

describe("inside directions", () => {
    test("a typed metric recipe gets US numbers, with what was typed beside them", () => {
        expect(directionsToUS("Bake at 180°C for 20 minutes.")).toBe("Bake at 355°F (180°C) for 20 minutes.");
        expect(directionsToUS("Hornea a 200 grados C con 250 ml de agua")).toBe("Hornea a 390°F (200°C) con 8 1/2 fl oz (250 ml) de agua");
        expect(directionsToUS("Cook to 74 C")).toBe("Cook to 165°F (74°C)");
    });

    test("leaves what it can't be sure of", () => {
        expect(directionsToUS("Hornea a 180 grados 10 minutos")).toBe("Hornea a 180 grados 10 minutos");
        expect(directionsToUS("Bake at 350°F. Add 2 cups and 3 cloves")).toBe("Bake at 350°F. Add 2 cups and 3 cloves");
        const once = directionsToUS("Bake at 180°C with 200 ml");
        expect(directionsToUS(once)).toBe(once);            // safe to run twice
    });

    test("°F shows as °C in metric", () => {
        expect(shownDirections("Bake at 350°F")).toBe("Bake at 350°F");
        setMeasures("metric");
        expect(shownDirections("Bake at 350°F, hold at 140 F")).toBe("Bake at 175°C, hold at 60°C");
        expect(shownDirections("Bake at 355°F (180°C)")).toBe("Bake at 180°C");
    });
});
