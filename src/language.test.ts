// ===== language.test.ts =====
// Nothing a translated screen says is missing its Spanish, the {blanks} and [links] match, and
// picking Spanish changes what's shown but never what's saved.

import { afterEach, describe, expect, it } from "vitest";
import { language, setLanguage, t } from "./language";
import { SPANISH } from "./spanish";
import { ALLERGENS, containsLine } from "./data/allergens";
import { CLASSIC_STYLES } from "./data/classics";
import { amountText, lineText, unitText } from "./data/lineText";
import { PURCHASE_UNITS } from "./data/units";
import { SPANISH_UNITS } from "./spanish";
import { buildQuiz, cardsFor } from "./data/training";
import { drinkFamily, missedText, practiceLabel, recallMissed, specChanges, specKey, spotQuestion, twinOf } from "./data/practice";
import { HOLIDAYS } from "./data/holidays";
import { JOBS } from "./cloud/profile";
import { timerOf } from "./data/cook";
import { replaceAll } from "./data/storage";
import { sampleData } from "./data/sampleData";

// Every file in src, as text
const files = import.meta.glob(["./**/*.ts", "./**/*.tsx", "!./**/*.test.ts", "!./language.ts", "!./spanish.ts"],
    { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const QUOTED = /"(?:[^"\\\n]|\\.)*"/g;
const unquote = (text: string) => JSON.parse(text) as string;

// The English a file asks to have translated: every "..." in the first part of each t( ),
// and each <Phrase text="..." />
//     t("Round done")   t(n === 1 ? "{n} recipe" : "{n} recipes", { n })
//     FOR EACH t( : walk to the comma or bracket that ends its first part, picking up the quotes
//     (not ones being compared, like type === "Dish")
function phrasesIn(file: string): string[] {
    const source = file.replace(/^\s*\/\/.*$/gm, "");     // examples in comments don't count
    const found = [...source.matchAll(/<Phrase text="([^"]*)"/g)].map((m) => m[1]);
    for (const call of source.matchAll(/(?<![\w.])t\(/g)) {
        let depth = 0;
        for (let i = call.index + 2; i < source.length; i++) {
            const ch = source[i];
            if (ch === "\"") {
                const quoted = source.slice(i).match(/^"(?:[^"\\\n]|\\.)*"/)![0];
                if (!/===\s*$/.test(source.slice(0, i))) found.push(unquote(quoted));
                i += quoted.length - 1;
            } else if ("([{".includes(ch)) depth++;
            else if (ch === "," && depth === 0) break;
            else if (")]}".includes(ch) && depth-- === 0) break;
        }
    }
    return found;
}

// Words kept in a list and translated when they're drawn: t(tab.label), t(PART_NAMES[p])
function listedWords(): string[] {
    const labels = [files["./components/Layout.tsx"], files["./pages/RecipesHome.tsx"]]
        .flatMap((source) => [...source.matchAll(/\blabel: ("(?:[^"\\\n]|\\.)*")/g)].map((m) => unquote(m[1])));
    const parts = [files["./components/TrainingParts.tsx"], files["./components/SellPractice.tsx"], files["./components/recipe/GridMaker.tsx"]]
        .flatMap((source) => [...source.matchAll(/const (?:PART_NAMES|ASK|WHY)\b[^=]*= \{([^}]*)\}/g)])
        .flatMap((m) => (m[1].match(QUOTED) ?? []).map(unquote)).filter((text) => text !== "");
    // Home's steps, the one-time tips, and Call it's starters
    const home = [files["./pages/Home.tsx"], files["./components/CallIt.tsx"]]
        .flatMap((source) => [...source.matchAll(/const (?:STEP_NAMES|LATER_NAMES|ROLE_NAMES|STARTER_LABELS)\b[^=]*= \{([^}]*)\}/g)])
        .flatMap((m) => [...m[1].matchAll(/: ("(?:[^"\\\n]|\\.)*")/g)].map((word) => unquote(word[1])));
    const tips = [files["./pages/Home.tsx"], files["./components/SetupTip.tsx"]]
        .flatMap((source) => [...source.matchAll(/\{ id: "[^"]*", title: .*\}/g)])
        .flatMap((m) => [...m[0].matchAll(/\b(?:title|body|text|action): ("(?:[^"\\\n]|\\.)*")/g)].map((word) => unquote(word[1])));
    const holidays = HOLIDAYS.flatMap((h) => [h.name, h.idea]);
    return [...labels, ...parts, ...home, ...tips, ...holidays, ...JOBS.map((job) => job.label),
        "Shift lead", "the owner", "staff", "Address", "Continue",
        "This invite link doesn't work anymore. Ask for a new one.", "You can't make that kind of invite link", "Keep your name under 60 characters",
        ...ALLERGENS, ...CLASSIC_STYLES, "Cocktail", "Dish", "Beer", "Prep", "US", "Metric",
        "check", "new", "A close match. Make sure it's the right ingredient.", "Not in Agave yet. It'll be added when you save.",
        "ingredients", "amounts", "glass", "garnish", "spot the mistake"];
}

const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(" ");
const links = (text: string) => (text.match(/\[[^\]]+\]/g) ?? []).length;

afterEach(() => setLanguage("en"));

describe("the Spanish list", () => {
    const used = [...new Set([...Object.values(files).flatMap(phrasesIn), ...listedWords()])];

    it("has every phrase the screens ask for", () => {
        expect(used.length).toBeGreaterThan(200);       // the search itself works
        expect(used.filter((text) => !(text in SPANISH))).toEqual([]);
    });

    it("has nothing left over that no screen uses", () => {
        expect(Object.keys(SPANISH).filter((text) => !used.includes(text))).toEqual([]);
    });

    it("keeps every {blank} and [link]", () => {
        const off = Object.entries(SPANISH).filter(([en, es]) => blanks(en) !== blanks(es) || links(en) !== links(es));
        expect(off.map(([en]) => en)).toEqual([]);
    });

    it("is never blank, and never formal or from Spain", () => {
        const wrong = Object.values(SPANISH).filter((es) => es.trim() === "" || /\b(usted|ustedes|vosotros|vuestr[oa]s?|zumo|móvil|ordenador)\b/i.test(es));
        expect(wrong).toEqual([]);
    });

    it("has a word for every unit", () => {
        expect([...PURCHASE_UNITS, "serving"].filter((unit) => !(unit.toLowerCase() in SPANISH_UNITS))).toEqual([]);
    });
});

// These screens are all Spanish now, so plain words between tags were forgotten
describe("finished screens", () => {
    const finished = ["./pages/Training.tsx", "./components/TrainingParts.tsx", "./components/SellPractice.tsx",
        "./components/SpecCard.tsx", "./pages/SpecBook.tsx", "./pages/CookView.tsx", "./pages/RecipesHome.tsx", "./pages/Classics.tsx",
        "./pages/TypeRecipe.tsx", "./components/recipe/DraftCard.tsx", "./components/recipe/RecipeLines.tsx",
        "./pages/AuthScreens.tsx", "./pages/NewPlace.tsx", "./pages/Home.tsx", "./components/Notices.tsx", "./components/SetupTip.tsx",
        "./components/AboutYou.tsx", "./components/AddressInput.tsx", "./components/InviteCard.tsx", "./components/ConfirmRole.tsx", "./components/CallIt.tsx"];
    // The same in both languages: names, examples and the language link itself
    const same = ["Agave", "Language / Idioma", "Shady's Corner", "KM7Q-2PXR", "(423) 555-0142", "1 CS · $__.__"];
    it.each(finished)("%s has no words outside t()", (path) => {
        const source = files[path].replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*.*?\*\/\}/gs, "");
        const inTags = [...source.matchAll(/(?<![=\s])>([^<>{}\n]*[A-Za-z]{2}[^<>{}\n]*)</g)].map((m) => m[1].trim()).filter((text) => !/[();=]/.test(text));
        const inLabels = [...source.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*[A-Za-z]{2}[^"]*)"/g)].map((m) => m[1]);
        expect([...inTags, ...inLabels].filter((text) => !same.includes(text))).toEqual([]);
    });
});

describe("picking a language", () => {
    it("starts in English, and switches", () => {
        expect(language()).toBe("en");
        expect(t("{n} of {total} learned", { n: 3, total: 8 })).toBe("3 of 8 learned");
        setLanguage("es");
        expect(t("{n} of {total} learned", { n: 3, total: 8 })).toBe("Te sabes 3 de 8");
    });

    it("shows English when there's no Spanish yet", () => {
        setLanguage("es");
        expect(t("Something brand new")).toBe("Something brand new");
    });

    it("a word JavaScript uses itself isn't taken for a phrase", () => {
        setLanguage("es");
        for (const word of ["constructor", "toString"]) {
            expect(t(word)).toBe(word);
            expect(amountText({ amount: 1, unit: "each", countWord: word, note: "" })).toBe("1 " + word);
        }
    });

    it("a name with {braces} in it can't break a phrase", () => {
        expect(t("No price yet for {what}", { what: "{n} Gin" })).toBe("No price yet for {n} Gin");
    });
});

describe("recipes in Spanish", () => {
    const line = (amount: number | null, unit: string, countWord = "", note = "") => ({ amount, unit, countWord, note });

    it("amounts read the way people say them", () => {
        setLanguage("es");
        expect(amountText(line(0.75, "fl oz"))).toBe("3/4 oz");
        expect(amountText(line(2, "cup"))).toBe("2 tazas");
        expect(amountText(line(0.5, "cup"))).toBe("1/2 taza");
        expect(amountText(line(8, "each", "leaf"))).toBe("8 hojas");
        expect(amountText(line(8, "each", "leaves"))).toBe("8 hojas");
        expect(amountText(line(2, "each", "knob"))).toBe("2 knobs");
        expect(lineText(line(3, "each", "clove"), "garlic")).toBe("3 dientes garlic");
    });

    it("weight and liquid ounces can't be mixed up", () => {
        setLanguage("es");
        expect(unitText("oz (wt)", 2)).not.toBe(unitText("fl oz", 2));
    });

    it("names the allergens", () => {
        setLanguage("es");
        expect(containsLine(["Egg", "Milk"])).toBe("Contiene huevo, leche");
    });

    it("timers work on directions written in Spanish", () => {
        expect(timerOf("Hierve 10 minutos")).toBe(600);
        expect(timerOf("Reposa de 5 a 7 minutos")).toBe(420);
        expect(timerOf("Deja enfriar 1 hora")).toBe(3600);
        expect(timerOf("Agita 12 segundos")).toBe(12);
        expect(timerOf("Simmer 10 minutes")).toBe(600);
    });
});

describe("training in Spanish", () => {
    it("asks in Spanish, with the right answer still right", () => {
        replaceAll(sampleData());
        setLanguage("es");
        const quiz = buildQuiz(cardsFor(null), false, 50);
        const amounts = quiz.filter((q) => q.prompt.includes("¿cuánto lleva de"));
        expect(amounts.length).toBeGreaterThan(0);
        for (const q of amounts) {
            expect(q.choices.every((c) => / oz$/.test(c) && !/fl oz/.test(c))).toBe(true);
            expect(new Set(q.choices).size).toBe(q.choices.length);
        }
        expect(quiz.some((q) => q.prompt.startsWith("How") || q.prompt.startsWith("What") || q.prompt.startsWith("Which"))).toBe(false);
        expect(practiceLabel(4)).toBe("Practica 4 tragos · 1 min");
    });

    it("the mistake to spot really is a mistake, and the family reads right", () => {
        replaceAll(sampleData());
        setLanguage("es");
        const cards = cardsFor(null).filter((c) => c.lines.length > 0);
        const card = cards.find((c) => c.id === "r-daiquiri")!;
        expect(drinkFamily(card)!.name).toBe("El sour");
        expect(drinkFamily(card)!.pattern).not.toContain("oz");
        for (let i = 0; i < 20; i++) {
            const question = spotQuestion(card, cards, () => i / 20);
            const real = [...card.lines.map((l) => l.amount + " " + l.name), [card.glass, card.garnish].filter(Boolean).join(" · ")];
            expect(question.rows[question.wrong]).not.toBe(real[question.wrong]);
            expect(question.rows.join()).not.toContain("fl oz");
        }
        expect(twinOf(card, cards)).not.toBeUndefined();
    });

    it("saves the same things in both languages", () => {
        replaceAll(sampleData());
        const card = cardsFor(null).find((c) => c.id === "r-daiquiri")!;
        const got = { ingredients: true, amounts: false, glass: true, garnish: false };
        const english = { spec: specKey("r-daiquiri"), missed: recallMissed(card, got) };
        setLanguage("es");
        expect({ spec: specKey("r-daiquiri"), missed: recallMissed(card, got) }).toEqual(english);
        expect(missedText(english.missed)).toBe("cantidades, garnitura");
    });

    it("shows a spec change in Spanish from the stamps as saved", () => {
        setLanguage("es");
        const stamp = (amount: string, glass: string) => JSON.stringify({ lines: [{ name: "Lime juice", amount }], glass, garnish: "" });
        expect(specChanges(stamp("3/4 fl oz", "Coupe"), stamp("1 1/2 fl oz", ""))).toEqual(["Lime juice 3/4 oz → 1 1/2 oz", "Vaso: Coupe → nada"]);
    });
});
