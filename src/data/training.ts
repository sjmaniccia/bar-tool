// ===== training.ts =====
// Turns the bar's own recipes and tasting notes into flashcards and quizzes,
// so new staff learn the house specs (not someone else's).
//
//     CARDS     one per recipe: front = name, back = build, glass, garnish, method
//     QUIZ      multiple choice, built from the same cards:
//                   "Which drink is this?"           (shown the build)
//                   "How much X goes in a Y?"        (pick the amount)
//                   "What glass is a Y served in?"
//                   "Which product is this?"         (shown its tasting notes)

import { db } from "./storage";
import { linesFor } from "./costing";
import { itemsOf } from "./menus";
import { findById } from "./utils";
import { shownDirections } from "./measure";
import { amountText, measureText } from "./lineText";
import { stillExample } from "./examples";
import { cookWords } from "./cookWords";
import { t } from "../language";
import type { Recipe } from "./types";

export interface SpecLine {
    amount: string;     // "1 ½ fl oz", "8", "" (no amount: "top with soda")
    name: string;       // "White rum"
    note?: string;      // "chopped", "to top"
}

// One line of the build as it reads: "2 fl oz White rum", "8 Mint leaves", "Club soda to top"
export function specText(line: SpecLine): string {
    return (line.amount + " " + specWhat(line)).trim();
}

// The same without the amount, for lists that show it in its own column
export function specWhat(line: SpecLine): string {
    return line.name + (line.note ? (line.amount ? ", " : " ") + line.note : "");
}

export interface Card {
    id: string;
    name: string;
    glass: string;
    garnish: string;
    directions: string;
    description: string;
    lines: SpecLine[];
    raw: RawLine[];     // for the amount questions
}

export interface RawLine {
    amount: number;
    unit: string;
    name: string;
    countWord?: string;
    hidden?: boolean;   // a managers-only prep, not on this phone: shown as "house prep", never asked about
}

// Which recipes to study: one menu's, or every cocktail (preps and dishes left out)
export function cardsFor(menuId: string | null): Card[] {
    const recipes = menuId === null
        ? db.recipes.filter((r) => r.type === "Cocktail" && !r.archived).sort((a, b) => a.name.localeCompare(b.name))
        : itemsOf(menuId).map((item) => findById(db.recipes, item.recipeId)).filter((r): r is Recipe => r !== null && !r.archived);
    return recipes.map((recipe) => {
        const build = linesFor(recipe.id);
        const raw: RawLine[] = build.map((line) => {
            const name = line.ingredientId !== null
                ? findById(db.ingredients, line.ingredientId)?.name
                : findById(db.recipes, line.subRecipeId)?.name;
            return {
                amount: line.amount, unit: line.unit, countWord: line.countWord,
                name: name ?? (line.subRecipeId !== null ? t("house prep") : "?"),
                ...(name === undefined ? { hidden: true } : {})
            };
        });
        return {
            id: recipe.id,
            name: recipe.name,
            glass: recipe.glass,
            garnish: cookWords(recipe, recipe.garnish),
            directions: shownDirections(cookWords(recipe, recipe.directions)),
            description: recipe.description,
            lines: raw.map((l, i) => ({
                amount: rawAmount(l), name: l.name,
                ...(build[i].note ? { note: cookWords(recipe, build[i].note) } : {})
            })),
            raw
        };
    });
}

// "2 fl oz", "8", "3 cloves", "" (none)
export function rawAmount(line: RawLine): string {
    return amountText({ amount: line.amount, unit: line.unit, countWord: line.countWord ?? "", note: "" });
}

// Products that have tasting notes, for the "which product is this?" questions
//     staff don't study the made-up example gin
export function notedProducts(staff = false) {
    return db.products.filter((p) => p.notes.trim() !== "" && !(staff && stillExample(p)));
}


// ===== Quiz =====

export interface Question {
    prompt: string;
    detail: string[];      // extra lines under the prompt (the build, or the notes)
    choices: string[];
    answer: number;        // index into choices
    cardId: string | null; // to show the full card after answering
}

// Shuffle a copy (Fisher-Yates). `random` can be swapped in tests.
export function shuffle<T>(items: T[], random = Math.random): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

// The right answer plus up to 3 different wrong ones, shuffled
//     meaning: two choices that mean the same can't both be offered ("Coupe" and "coupe glass")
function choicesWith(right: string, pool: string[], random: () => number, meaning = (choice: string) => choice): { choices: string[]; answer: number } {
    const different = new Map<string, string>();
    for (const choice of pool) if (!different.has(meaning(choice))) different.set(meaning(choice), choice);
    different.delete(meaning(right));
    const wrong = shuffle([...different.values()], random).slice(0, 3);
    const choices = shuffle([right, ...wrong], random);
    return { choices, answer: choices.indexOf(right) };
}

// "Coupe glass" -> "coupe", "Nick and Nora" -> "nick & nora"
function glassMeaning(glass: string): string {
    const plain = glass.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\band\b/g, "&");
    return plain.replace(/\bglass(es)?\b/g, "").replace(/\s+/g, " ").trim() || plain.trim();
}

// The same build reads the same, whatever order it's in
function buildMeaning(card: Card): string {
    return card.lines.map((l) => specText(l).toLowerCase()).sort().join("|");
}

// Wrong amounts that look believable: nearby pour sizes in the same unit
const POUR_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

function amountChoices(amount: number, unit: string): string[] {
    const near = POUR_STEPS.filter((s) => s !== amount).sort((a, b) => Math.abs(a - amount) - Math.abs(b - amount)).slice(0, 4);
    return near.map((s) => measureText(s, unit));
}

// Build a quiz
//     FOR each card: a "which drink" question (IF there are drinks with another build), an amount
//         question, and a glass question (IF it has a glass and others differ)
//     FOR each product with notes: a "which product" question (IF there are 2+)
//     Shuffle and keep up to `limit`
export function buildQuiz(cards: Card[], withProducts: boolean, limit = 10, random = Math.random, staff = false): Question[] {
    const questions: Question[] = [];
    // The bar's own glasses plus common ones, so there are always enough wrong answers
    const glasses = [...cards.map((c) => c.glass).filter((g) => g !== ""), "Coupe", "Rocks", "Highball", "Collins", "Nick & Nora", "Flute"];

    for (const card of cards) {
        if (card.lines.length === 0) continue;
        // A drink with the very same build would be a right answer too
        const build = buildMeaning(card);
        const others = cards.filter((c) => c.name !== card.name && buildMeaning(c) !== build).map((c) => c.name);
        if (others.length > 0) {
            const { choices, answer } = choicesWith(card.name, others, random);
            questions.push({
                prompt: t("Which drink is this?"),
                detail: card.lines.map(specText),
                choices, answer, cardId: card.id
            });
        }
        // Amounts only make sense for measured pours (not "8 each mint")
        const measured = card.raw.filter((l) => l.unit === "fl oz" && l.amount > 0 && !l.hidden);
        if (measured.length > 0) {
            const line = measured[Math.floor(random() * measured.length)];
            const right = measureText(line.amount, line.unit);
            const { choices, answer } = choicesWith(right, amountChoices(line.amount, line.unit), random);
            questions.push({
                prompt: t("How much {what} goes in a {drink}?", { what: line.name, drink: card.name }),
                detail: [], choices, answer, cardId: card.id
            });
        }
        if (card.glass !== "") {
            const { choices, answer } = choicesWith(card.glass, glasses, random, glassMeaning);
            questions.push({ prompt: t("What glass is a {drink} served in?", { drink: card.name }), detail: [], choices, answer, cardId: card.id });
        }
    }

    if (withProducts) {
        const products = notedProducts(staff);
        if (products.length >= 2) {
            for (const product of products) {
                const { choices, answer } = choicesWith(product.name, products.map((p) => p.name), random);
                questions.push({ prompt: t("Which product is this?"), detail: [product.notes], choices, answer, cardId: null });
            }
        }
    }

    return shuffle(questions, random).slice(0, limit);
}
