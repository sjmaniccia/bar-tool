import { beforeEach, describe, expect, test } from "vitest";
import { db, replaceAll } from "./storage";
import { exampleData } from "./examples";
import { matchParts, plain, searchItems, usualItems, wasteItems, type WasteItem } from "./wasteSearch";

const item = (name: string, kind: WasteItem["kind"] = "recipe"): WasteItem => ({ kind, id: name, name, sub: "" });

describe("finding what was wasted by typing", () => {
    const items = ["Margarita", "Spicy Margarita", "Frozen Margarita Mix", "Martini", "Café Brûlot", "Old Fashioned", "Lime Juice"].map((n) => item(n))
        .concat([item("Margarita Salt", "product"), item("Mezcal", "product")]);

    test("names starting with it come first (drinks before products), then a word starting with it", () => {
        expect(searchItems(items, "marg").map((i) => i.name)).toEqual(["Margarita", "Margarita Salt", "Spicy Margarita", "Frozen Margarita Mix"]);
    });

    test("case, accents and punctuation don't matter", () => {
        expect(searchItems(items, "CAFE").map((i) => i.name)).toEqual(["Café Brûlot"]);
        expect(plain("Café Brûlot!")).toBe("cafe brulot");
    });

    test("every typed word can start a different word", () => {
        expect(searchItems(items, "spicy marg").map((i) => i.name)).toEqual(["Spicy Margarita"]);
        expect(searchItems(items, "marg spicy").map((i) => i.name)).toEqual(["Spicy Margarita"]);
    });

    test("nothing typed, nothing found; never more than 8", () => {
        expect(searchItems(items, "  ")).toEqual([]);
        const many = Array.from({ length: 20 }, (_, i) => item("Lager " + i));
        expect(searchItems(many, "lager")).toHaveLength(8);
    });

    test("the bold part is what they typed, at the start of a word", () => {
        expect(matchParts("Spicy Margarita", "marg")).toEqual([{ text: "Spicy ", hit: false }, { text: "Marg", hit: true }, { text: "arita", hit: false }]);
        expect(matchParts("Martini", "xyz")).toEqual([{ text: "Martini", hit: false }]);
    });
});

describe("what a location can log", () => {
    beforeEach(() => replaceAll(exampleData("2026-12-01")));

    test("drinks and dishes (not prep) and products by size, with what was logged most first", () => {
        const all = wasteItems(db, false);
        expect(all.some((i) => i.kind === "recipe" && i.name === "Gimlet (Example)")).toBe(true);
        expect(all.some((i) => i.name === "Simple Syrup (Example)")).toBe(false);          // prep
        expect(all.some((i) => i.kind === "product")).toBe(true);
        const gimlet = all.find((i) => i.name === "Gimlet (Example)")!;
        db.wasteEntries.push({ id: "w1", date: "2026-11-30", kind: "recipe", recipeId: gimlet.id, formatId: null, quantity: 1, reason: "spill", note: "" });
        expect(usualItems(db, all, "2026-12-01").map((i) => i.name)).toEqual(["Gimlet (Example)"]);
    });
});
