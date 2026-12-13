// ===== catalog.test.ts =====
// The bottle catalog reads right, every line of it, and adding from it is safe.

import { beforeEach, describe, expect, test } from "vitest";
import { BEER, WINE } from "./beerWine";
import { addFromCatalog, CATALOG, CATALOG_KINDS, kindOf, plainWords, readSize, searchCatalog } from "./catalog";
import { LIQUEURS } from "./liqueurs";
import { MIXERS } from "./mixers";
import { SPIRITS } from "./spirits";
import { CLASSICS } from "../classics";
import { recipeIngredientCost, sourcesFor } from "../costing";
import { FAMILIES } from "../library";
import { sampleData } from "../sampleData";
import { db, emptyData, replaceAll } from "../storage";
import { PURCHASE_UNITS } from "../units";

const GROUPS = [...SPIRITS, ...LIQUEURS, ...WINE, ...BEER, ...MIXERS];
const find = (name: string) => CATALOG.find((e) => e.name === name)!;

describe("the lists", () => {
    test("there's plenty in it, of every kind", () => {
        expect(CATALOG.length).toBeGreaterThan(1500);
        for (const kind of CATALOG_KINDS) expect(CATALOG.filter((e) => kindOf(e) === kind).length).toBeGreaterThan(150);
    });

    test("every line has a name, a real ABV or none, and sizes Agave knows", () => {
        for (const group of GROUPS) {
            for (const line of group.bottles.split("\n").filter((l) => l.trim() !== "")) {
                const [name, , abv = "", , sizes = ""] = line.split("|");
                expect(line.split("|").length, line).toBeLessThanOrEqual(5);
                expect(name.trim(), line).not.toBe("");
                expect(name, line).toBe(name.trim());
                if (abv !== "") expect(Number(abv) >= 0 && Number(abv) <= 96, line).toBe(true);
                for (const code of (sizes || group.sizes).split(" ")) {
                    const size = readSize(code);
                    expect(size, line + " size " + code).not.toBeNull();
                    expect(PURCHASE_UNITS, line).toContain(size!.sizeUnit);
                }
            }
        }
    });

    test("nothing is in it twice", () => {
        const seen = new Map<string, number>();
        for (const entry of CATALOG) seen.set(plainWords(entry.name), (seen.get(plainWords(entry.name)) ?? 0) + 1);
        expect([...seen].filter(([, n]) => n > 1).map(([name]) => name)).toEqual([]);
    });

    test("families are ones the product page offers", () => {
        for (const group of GROUPS) expect(FAMILIES, group.category).toContain(group.family);
    });

    test("the spirits in the classics all have bottles that count as them", () => {
        const countsAs = new Set(CATALOG.map((e) => e.countsAs));
        const made = new Set(["Simple syrup", "Honey-ginger syrup", "Hot coffee", "Espresso", "Lemon juice", "Lime juice", "Mint leaves"]);
        const missing = [...new Set(CLASSICS.flatMap((c) => c.build.map(([, , name]) => name)))].filter((name) => !made.has(name) && !countsAs.has(name));
        expect(missing).toEqual([]);
    });
});

describe("sizes", () => {
    test("the short codes", () => {
        expect(readSize("750")).toEqual({ unitSize: 750, sizeUnit: "ml", packaging: "bottle" });
        expect(readSize("1.75L")).toEqual({ unitSize: 1.75, sizeUnit: "L", packaging: "bottle" });
        expect(readSize("12c")).toEqual({ unitSize: 12, sizeUnit: "fl oz", packaging: "can" });
        expect(readSize("500b")).toEqual({ unitSize: 500, sizeUnit: "ml", packaging: "bottle" });
        expect(readSize("half")).toEqual({ unitSize: 0.5, sizeUnit: "barrel", packaging: "keg" });
        expect(readSize("huge")).toBeNull();
    });
});

describe("searching", () => {
    test("accents, capitals and apostrophes don't matter", () => {
        expect(searchCatalog("titos")[0].name).toBe("Tito's Handmade Vodka");
        expect(searchCatalog("patron silver")[0].name).toBe("Patrón Silver");
        expect(searchCatalog("ANEJO", "Spirits").length).toBeGreaterThan(20);
    });

    test("part of a word is enough, and the old name finds a renamed one", () => {
        expect(searchCatalog("bulle ry").map((e) => e.name)).toContain("Bulleit Rye");
        expect(searchCatalog("plantation 3").map((e) => e.name)).toContain("Planteray 3 Stars");
    });

    test("a kind keeps the others out", () => {
        expect(searchCatalog("", "Beer").every((e) => e.family === "Beer")).toBe(true);
        expect(searchCatalog("zzzz")).toEqual([]);
    });
});

describe("adding", () => {
    beforeEach(() => replaceAll(emptyData()));

    test("makes the product, its size and its ingredient", () => {
        expect(addFromCatalog([find("Tito's Handmade Vodka"), find("Ketel One")], "1L")).toBe(2);
        const [titos, ketel] = db.products;
        expect(titos).toMatchObject({ name: "Tito's Handmade Vodka", family: "Spirits", category: "Vodka", abv: 40 });
        expect(db.ingredients.map((i) => i.name)).toEqual(["Vodka"]);
        expect(ketel.ingredientId).toBe(titos.ingredientId);
        expect(db.formats.map((f) => f.unitSize + f.sizeUnit)).toEqual(["1L", "1L"]);
    });

    test("a bottle that doesn't come in the bar's usual size gets its own", () => {
        addFromCatalog([find("Angostura Aromatic Bitters"), find("Modelo Especial")], "1L");
        expect(db.formats.map((f) => f.unitSize + " " + f.sizeUnit)).toEqual(["4 fl oz", "12 fl oz"]);
    });

    test("skips what's already there, however it's spelled", () => {
        addFromCatalog([find("Patrón Silver")]);
        db.products[0].name = "PATRON SILVER";
        expect(addFromCatalog([find("Patrón Silver")])).toBe(0);
        expect(db.products.length).toBe(1);
    });

    test("beer isn't made into an ingredient", () => {
        addFromCatalog([find("Miller Lite")]);
        expect(db.products[0].ingredientId).toBeNull();
        expect(db.ingredients).toEqual([]);
    });

    test("never changes what a drink costs until there's a price", () => {
        replaceAll(sampleData());
        const before = db.recipes.map((r) => recipeIngredientCost(r.id));
        const rum = db.ingredients.find((i) => i.name === "White rum")!;
        const ways = sourcesFor(rum.id).length;
        addFromCatalog(CATALOG);
        expect(sourcesFor(rum.id).length).toBe(ways);
        expect(db.recipes.map((r) => recipeIngredientCost(r.id))).toEqual(before);
    });
});
