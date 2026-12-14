// ===== readWords.test.ts =====
// Small edits typed in Spanish: saved in English with the cook's words beside them, and never lost
// when they can't be read. The server is faked.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({ asked: [] as string[], answer: null as null | Record<string, unknown>, place: "p1" }));
vi.mock("./scan", () => ({
    readTypedRecipe: async (_place: string, typed: string) => {
        server.asked.push(typed);
        return server.answer ? { ok: true, recipes: [server.answer], warnings: [], usage: null } : { ok: false, error: "no signal", usage: null };
    }
}));
vi.mock("./session", () => ({ currentSession: () => ({ mode: "ready", place: { id: server.place } }) }));
vi.mock("../feedback", () => ({ toast: vi.fn() }));

import { toast } from "../feedback";
import { buildRecipeDrafts, saveRecipeDrafts, type ScannedRecipe } from "../data/recipeScan";
import { sampleData } from "../data/sampleData";
import { db } from "../data/storage";
import { findById } from "../data/utils";
import { setLanguage } from "../language";
import { readFixes, readIngredient, saveRecipeWords } from "./readWords";

const daiquiri = () => findById(db.recipes, "r-daiquiri")!;
const onion = { ingredients: [{ name: "onion", note: "chopped", written: "cebolla", writtenNote: "picada" }] };

beforeEach(() => {
    Object.assign(db, sampleData());
    Object.assign(server, { asked: [], answer: null });
    vi.mocked(toast).mockClear();
    setLanguage("es");
});
afterEach(() => setLanguage("en"));

describe("directions and notes", () => {
    test("in Spanish: English is saved, the cook's words beside it", async () => {
        server.answer = { directions: "Shake 12 seconds." };
        await saveRecipeWords(daiquiri(), "directions", "Agita 12 segundos.");
        expect(daiquiri().directions).toBe("Shake 12 seconds.");
        expect(daiquiri().spanish).toEqual({ "Shake 12 seconds.": "Agita 12 segundos." });
    });

    test("words added by someone else while it's being read aren't lost", async () => {
        server.answer = { directions: "Shake 12 seconds." };
        const before = daiquiri();
        const saving = saveRecipeWords(before, "directions", "Agita 12 segundos.");
        // A sync swaps in fresh copies meanwhile
        db.recipes = db.recipes.map((r) => (r.id === before.id ? { ...r, spanish: { "Lime juice": "Jugo de limón" } } : r));
        await saving;
        expect(daiquiri().spanish).toEqual({ "Lime juice": "Jugo de limón", "Shake 12 seconds.": "Agita 12 segundos." });
    });

    test("can't be read: kept as typed, and it says so", async () => {
        await saveRecipeWords(daiquiri(), "directions", "Agita 12 segundos.");
        expect(daiquiri().directions).toBe("Agita 12 segundos.");
        expect(toast).toHaveBeenCalledOnce();
    });

    test("in English, or cleared: nothing is sent anywhere", async () => {
        await saveRecipeWords(daiquiri(), "description", "");
        setLanguage("en");
        await saveRecipeWords(daiquiri(), "directions", "Shake.");
        expect(daiquiri()).toMatchObject({ directions: "Shake.", description: "" });
        expect(server.asked).toEqual([]);
    });
});

describe("one ingredient", () => {
    test("a new word is asked about once, then known", async () => {
        server.answer = onion;
        expect(await readIngredient(daiquiri(), { name: "cebolla", note: "picada" })).toEqual({ name: "Onion", note: "chopped" });
        expect(daiquiri().spanish).toEqual({ Onion: "Cebolla", chopped: "picada" });
        await readIngredient(daiquiri(), { name: "Cebolla", note: "" });
        expect(server.asked).toHaveLength(1);
    });

    test("an ingredient you already have isn't sent", async () => {
        expect(await readIngredient(daiquiri(), { name: "lime juice", note: "" })).toEqual({ name: "Lime juice", note: "" });
        expect(server.asked).toEqual([]);
    });
});

describe("fixes made while checking a typed recipe", () => {
    const read: ScannedRecipe = {
        name: "Salsa", type: "Dish", glass: "", garnish: "", directions: "Blend.", description: "", menuPrice: null, yieldAmount: 1,
        yieldUnit: "serving", serves: null, hasPhoto: false, photoBox: null, written: { glass: "", garnish: "", directions: "Licúa.", description: "" },
        ingredients: [{ amount: 1, unit: "each", countWord: "", unitGuessed: false, name: "garlic", note: "", written: "ajo" }]
    };
    const draft = () => buildRecipeDrafts([read], 1, true, true)[0];

    test("nothing changed: nothing is asked", async () => {
        expect(await readFixes(draft())).toEqual(draft0(draft()));
        expect(server.asked).toEqual([]);
    });
    const draft0 = (d: ReturnType<typeof draft>) => ({ ...d, key: expect.any(String) });

    test("a name fixed in Spanish is saved in English", async () => {
        server.answer = { ...onion, directions: "Chop it all." };
        const d = draft();
        const fixed = await readFixes({ ...d, directions: "Pica todo.", lines: [{ ...d.lines[0], newName: "cebolla" }, { ...d.lines[0], newName: "", scanned: { ...d.lines[0].scanned, name: "" } }] });
        const [id] = saveRecipeDrafts([fixed]);
        const recipe = findById(db.recipes, id)!;
        const lines = db.recipeLines.filter((l) => l.recipeId === id);
        expect(lines).toHaveLength(1);                  // the empty line is left out
        expect(findById(db.ingredients, lines[0].ingredientId)!.name).toBe("Onion");
        expect(recipe.directions).toBe("Chop it all.");
        expect(recipe.spanish).toEqual({ Onion: "Cebolla", "Chop it all.": "Pica todo." });
    });

    test("can't be read: what they typed is kept", async () => {
        const d = draft();
        const fixed = await readFixes({ ...d, lines: [{ ...d.lines[0], newName: "cebolla" }] });
        expect(fixed.lines[0].newName).toBe("cebolla");
        expect(toast).toHaveBeenCalledOnce();
    });
});
