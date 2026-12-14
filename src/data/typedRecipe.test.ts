// ===== typedRecipe.test.ts =====
// A recipe typed in Spanish: saved in English with US measurements, the cook's words kept beside it.

import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { setLanguage } from "../language";
import { setMeasures } from "../measures";
import { buildRecipeDrafts, draftWords, saveRecipeDrafts, type ScannedRecipe } from "./recipeScan";
import { cookWords } from "./cookWords";
import { linesFor } from "./costing";
import { searchMatch } from "./visibility";
import { updateRecipe } from "./actions";
import { findById } from "./utils";
import { countWordSaved, countWordShown } from "./lineText";

beforeEach(() => {
    Object.assign(db, sampleData());
    setLanguage("es");
});
afterEach(() => {
    setLanguage("en");
    setMeasures("us");
});

// What the server sends back for "Salsa verde: 1 kg de tomatillo, 3 dientes de ajo picado... Hierve a 100 C"
const salsa: ScannedRecipe = {
    name: "Salsa verde", type: "Dish", glass: "", garnish: "", directions: "Boil 10 minutes, then blend.", description: "",
    menuPrice: null, yieldAmount: 1, yieldUnit: "serving", serves: 8, hasPhoto: false, photoBox: null,
    written: { glass: "", garnish: "", directions: "Hierve 10 minutos y licúa.", description: "" },
    ingredients: [
        { amount: 1, unit: "kg", countWord: "", unitGuessed: false, name: "tomatillo", note: "", written: "tomatillo" },
        { amount: 3, unit: "each", countWord: "clove", unitGuessed: false, name: "garlic", note: "chopped", written: "ajo", writtenNote: "picado" },
        { amount: 1, unit: "fl oz", countWord: "", unitGuessed: false, name: "lime juice", note: "", written: "jugo de limón" }
    ]
};

const save = (changes = {}) => {
    const [draft] = buildRecipeDrafts([salsa], 1, false, true);
    return findById(db.recipes, saveRecipeDrafts([{ ...draft, ...changes }])[0])!;
};
const names = (id: string) => linesFor(id).map((l) => findById(db.ingredients, l.ingredientId)!.name);

describe("a recipe typed in Spanish", () => {
    test("is saved in English, in US measurements", () => {
        const recipe = save();
        expect(recipe.directions).toBe("Boil 10 minutes, then blend.");
        expect(names(recipe.id)).toEqual(["Tomatillo", "Garlic", "Lime juice"]);
        expect(linesFor(recipe.id)[0]).toMatchObject({ amount: 2.2, unit: "lb" });
        expect(linesFor(recipe.id)[1]).toMatchObject({ amount: 3, unit: "each", countWord: "clove", note: "chopped" });
        expect(linesFor(recipe.id)[2].ingredientId).toBe("i-limejuice");        // the bar's own, so it's costed
    });

    test("reads in the cook's words in Spanish, and in English for everyone else", () => {
        const recipe = save();
        expect(cookWords(recipe, recipe.directions)).toBe("Hierve 10 minutos y licúa.");
        expect(cookWords(recipe, "Garlic")).toBe("Ajo");
        expect(cookWords(recipe, "Lime juice")).toBe("Jugo de limón");
        expect(cookWords(recipe, "chopped")).toBe("picado");
        setLanguage("en");
        expect(cookWords(recipe, recipe.directions)).toBe("Boil 10 minutes, then blend.");
        expect(cookWords(recipe, "Garlic")).toBe("Garlic");
    });

    test("is found by either word", () => {
        const recipe = save();
        expect(searchMatch(db, recipe, "ajo")).toBe("Ajo");
        expect(searchMatch(db, recipe, "garlic")).toBe("Garlic");
    });

    test("old Spanish never shows over newer English", () => {
        const recipe = save();
        updateRecipe(recipe.id, { directions: "Boil 15 minutes, then blend." });
        expect(cookWords(findById(db.recipes, recipe.id)!, "Boil 15 minutes, then blend.")).toBe("Boil 15 minutes, then blend.");
    });

    test("a part fixed while checking loses its old Spanish", () => {
        const recipe = save({ directions: "Roast, then blend." });
        expect(Object.values(recipe.spanish!)).not.toContain("Hierve 10 minutos y licúa.");
        const [draft] = buildRecipeDrafts([salsa], 1, false, true);
        expect(draftWords(draft, "Garlic")).toBe("Ajo");
        const lines = draft.lines.map((l, i) => (i === 1 ? { ...l, newName: "Shallot" } : l));
        expect(draftWords({ ...draft, lines }, "Shallot")).toBe("Shallot");
    });

    test("a scanned page in another language isn't mistaken for Spanish", () => {
        const french = { ...salsa, name: "Salade", language: "fr" };
        const recipe = findById(db.recipes, saveRecipeDrafts(buildRecipeDrafts([french], 1))[0])!;
        expect(recipe.spanish).toBeUndefined();
        expect(recipe.otherWords?.fr).toMatchObject({ Garlic: "Ajo" });
        expect(cookWords(recipe, "Garlic")).toBe("Garlic");
        expect(searchMatch(db, recipe, "ajo")).toBe("Ajo");
    });

    test("keeps the typed amounts when someone works in metric", () => {
        setMeasures("metric");
        expect(linesFor(save().id)[0]).toMatchObject({ amount: 1, unit: "kg" });
    });

    test("a name that's taken gets a number, and the first one isn't touched", () => {
        const first = save(), second = save(), third = save();
        expect([first.name, second.name, third.name]).toEqual(["Salsa verde", "Salsa verde (2)", "Salsa verde (3)"]);
    });

    test("an English recipe carries no Spanish, and a scan is saved as printed", () => {
        const { written: _, ...plain } = salsa;
        const english = { ...plain, ingredients: plain.ingredients.map(({ written: _w, writtenNote: _n, ...g }) => g) };
        const [id] = saveRecipeDrafts(buildRecipeDrafts([english], 1));
        expect("spanish" in findById(db.recipes, id)!).toBe(false);
        expect(linesFor(id)[0]).toMatchObject({ amount: 1, unit: "kg" });
    });

    test("count words typed in Spanish are saved in English", () => {
        expect(countWordSaved("dientes")).toBe("clove");
        expect(countWordSaved("puñito")).toBe("puñito");
        expect(countWordShown("clove")).toBe("diente");
        setLanguage("en");
        expect(countWordSaved(" Clove ")).toBe("clove");
    });
});
