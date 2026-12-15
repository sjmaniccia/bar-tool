// ===== callIt.test.ts =====
// What "Call it" understands, in English and in Spanish.

import { afterEach, describe, expect, it } from "vitest";
import { setLanguage, languagePack } from "../language";
import { callIt, heardAs, PAGES } from "./callIt";
import { sampleData } from "./sampleData";

afterEach(() => setLanguage("en"));

describe("what they mean", () => {
    it.each([
        ["86 the limes", "86", "limes"],
        ["86'd oysters", "86", "oysters"],
        ["out of Aperol", "86", "Aperol"],
        ["spilled 2 Tito's", "waste", "Tito's"],
        ["dropped a bottle of Aperol", "waste", "Aperol"],
        ["spilled", "waste", ""],
        ["Gimlet", null, "Gimlet"]
    ])("%s", (typed, does, what) => {
        expect(heardAs(typed)).toEqual({ does, what });
        // A crew mixes both, so English still works with Agave in Spanish
        setLanguage("es");
        expect(heardAs(typed)).toEqual({ does, what });
    });

    it.each([
        ["86 los limones", "86", "limones"],
        ["Ya no hay limón", "86", "limón"],
        ["se acabó el Aperol", "86", "Aperol"],
        ["se acabaron las piñas", "86", "piñas"],
        ["tiré 2 Tito's", "waste", "Tito's"],
        ["tire una Paloma", "waste", "Paloma"],
        ["se me cayó una botella de Aperol", "waste", "Aperol"],
        ["se rompió", "waste", ""],
        ["Tirador", null, "Tirador"]
    ])("%s", (typed, does, what) => {
        setLanguage("es");
        expect(heardAs(typed)).toEqual({ does, what });
        // The same typed on a phone that splits the accent from its letter
        expect(heardAs(typed.normalize("NFD"))).toEqual({ does, what });
    });

    it("the \"something spilled\" button starts a sentence it understands", () => {
        setLanguage("es");
        expect(heardAs(languagePack()!.callIt.spilled + "Gimlet")).toEqual({ does: "waste", what: "Gimlet" });
    });
});

describe("what comes up", () => {
    it("finds a page by its Spanish word, accents or not", () => {
        setLanguage("es");
        const first = (typed: string) => callIt(sampleData(), typed, false).filter((h) => h.kind === "page").map((h) => h.kind === "page" && h.to);
        expect(first("pedido")).toContain("/orders");
        expect(first("menú")).toContain("/menus");
        expect(first("catálogo")).toContain("/catalog");
    });

    it("every page has Spanish words, and none are for a page that's gone", () => {
        setLanguage("es");
        expect(Object.keys(languagePack()!.callIt.pages).sort()).toEqual(PAGES.map((p) => p.to).sort());
    });

    it("staff never see a manager's page, whatever the language", () => {
        setLanguage("es");
        expect(callIt(sampleData(), "ventas", true).filter((h) => h.kind === "page")).toEqual([]);
    });
});
