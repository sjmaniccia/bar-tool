// ===== practice.ts =====
// Training that remembers. Each person has a card per recipe (TrainingCard) saying how
// well they know it, so practice is short and aimed at what they don't know yet.
//
//     PRACTICE      a few drinks at a time:
//                       1 specs that CHANGED since they learned them ("Lime ¾ → 1 oz")
//                       2 drinks DUE again (missed ones come back tomorrow, known ones later)
//                       3 up to 3 NEW drinks they haven't tried
//     RECALL        the main question: see only the drink's name, say the build (in your head or
//                   out loud), flip, then tap each part you got right: ingredients, amounts,
//                   glass, garnish. Producing the answer, not picking it from a list, is what
//                   makes it stick; grading part by part keeps people honest and shows what's weak
//     SPOT IT       for a drink they already know that has a near-twin on the list (a Daiquiri
//                   and a Gimlet): its spec with one thing wrong, tap the wrong line
//     FAMILY        the answer side says which family it's in ("the sour: spirit 2 · citrus 1 ·
//                   sweet ¾"), so new drinks are small changes to something known
//     MIXED         similar drinks come up next to each other in a round
//     BOXES         right -> up a box, comes back after 1, 3, 7, 14, 30 days
//                   wrong -> back to box 0, comes back today
//     LEARNED       right at least once, on the spec as it is now
//     SPEC CHANGES  a manager's device stamps each recipe's spec (stampSpecs); when it changes,
//                   everyone who learned the old one sees what changed and taps "Heard!"
//     SIGN-OFF      once someone has learned every drink on a menu, a manager watches them
//                   make a few and signs them off
//
// Everyone writes only their own cards; only managers sign off (supabase/training.sql).

import { commit, db, savedData } from "./storage";
import { alsoSaved } from "./draft";
import { me } from "./me";
import { businessDay } from "./tonight";
import { formatFraction, findById, parseAmount } from "./utils";
import { rawAmount, shuffle, specText, type Card } from "./training";
import { measureText } from "./lineText";
import { t } from "../language";
import type { Database, Recipe, SignOff, TrainingCard } from "./types";

const INTERVALS = [0, 1, 3, 7, 14, 30];     // days until a card comes back, by box
const MAX_BOX = INTERVALS.length - 1;
const NEW_PER_SESSION = 3;
const SESSION_SIZE = 8;
const SECONDS_PER_DRINK = 20;
export const CHANGE_DAYS = 14;              // how long a spec change shows as "changed"

// "2026-11-29" + 3 -> "2026-12-02"
function addDays(day: string, days: number): string {
    return new Date(Date.parse(day + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}


// ===== The spec, as staff learn it =====

interface SpecShape {
    lines: { name: string; amount: string }[];
    glass: string;
    garnish: string;
}

// A recipe's spec as one piece of text: the build (sorted by name), the glass, the garnish.
// Costs, photos and notes aren't part of it, so changing those isn't a "spec change".
export function specKey(recipeId: string, data: Database = db): string {
    const recipe = findById(data.recipes, recipeId);
    if (!recipe) return "";
    const lines = data.recipeLines
        .filter((l) => l.recipeId === recipeId)
        .map((l) => ({
            name: (l.ingredientId !== null ? findById(data.ingredients, l.ingredientId)?.name : findById(data.recipes, l.subRecipeId)?.name) ?? "?",
            amount: formatFraction(l.amount) + " " + l.unit
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    const shape: SpecShape = { lines, glass: recipe.glass.trim(), garnish: recipe.garnish.trim() };
    return JSON.stringify(shape);
}

function parseKey(key: string): SpecShape | null {
    try {
        return key ? JSON.parse(key) as SpecShape : null;
    } catch {
        return null;
    }
}

// A stamped amount as it's shown: "3/4 fl oz" -> "3/4 oz" in Spanish (the stamp itself stays as it was saved)
function shownAmount(amount: string): string {
    const match = amount.match(/^([\d\s/.]+) (\D.*)$/);
    return match ? measureText(parseAmount(match[1]), match[2]) : amount;
}

// What changed between two specs, in a few words each:
//     "Lime juice ¾ fl oz → 1 fl oz", "+ Aperol ½ fl oz", "− Simple syrup", "Glass: Coupe → Rocks"
export function specChanges(fromKey: string, toKey: string): string[] {
    const from = parseKey(fromKey), to = parseKey(toKey);
    if (!from || !to) return [];
    const out: string[] = [];
    const before = new Map(from.lines.map((l) => [l.name, l.amount]));
    const after = new Map(to.lines.map((l) => [l.name, l.amount]));
    for (const [name, amount] of after) {
        const old = before.get(name);
        if (old === undefined) out.push("+ " + name + " " + shownAmount(amount));
        else if (old !== amount) out.push(name + " " + shownAmount(old) + " → " + shownAmount(amount));
    }
    for (const name of before.keys()) if (!after.has(name)) out.push("− " + name);
    if (from.glass !== to.glass) out.push(t("Glass") + ": " + (from.glass || t("none")) + " → " + (to.glass || t("none")));
    if (from.garnish !== to.garnish) out.push(t("Garnish") + ": " + (from.garnish || t("none")) + " → " + (to.garnish || t("none")));
    return out;
}

// Managers' devices keep each recipe's stamp up to date (staff can't change recipes)
//     no stamp yet -> stamp it (not a change)
//     key differs  -> remember the old one and when it changed
//     Stamps the SAVED version: a recipe still being edited isn't what staff should learn yet
//     Returns TRUE if anything was stamped
export function stampSpecs(data: Database = db): boolean {
    let changed = false;
    const saved = data === db ? savedData() : data;
    for (const recipe of data.recipes) {
        if (recipe.archived) continue;
        const key = specKey(recipe.id, saved);
        if (key === "") continue;       // not saved yet
        if (!recipe.specStamp) {
            recipe.specStamp = { key, previous: "", changedAt: "" };
            changed = true;
        } else if (recipe.specStamp.key !== key) {
            recipe.specStamp = { key, previous: recipe.specStamp.key, changedAt: new Date().toISOString() };
            changed = true;
        } else continue;
        if (data === db) alsoSaved(recipe.id, { specStamp: recipe.specStamp });
    }
    if (changed && data === db) commit();
    return changed;
}

// The spec as stamped (falls back to working it out, before any manager's device stamped it)
export function currentSpec(recipe: Recipe, data: Database = db): string {
    return recipe.specStamp?.key ?? specKey(recipe.id, data);
}

// Recipes whose spec changed in the last two weeks, newest first
export function recentChanges(recipeIds: string[], data: Database = db, now = Date.now()): Recipe[] {
    const ids = new Set(recipeIds);
    return data.recipes
        .filter((r) => ids.has(r.id) && r.specStamp?.changedAt && now - Date.parse(r.specStamp.changedAt) < CHANGE_DAYS * 86400000)
        .sort((a, b) => b.specStamp!.changedAt.localeCompare(a.specStamp!.changedAt));
}


// ===== Cards =====

export function cardOf(recipeId: string, userId = me(), data: Database = db): TrainingCard | null {
    return data.trainingCards.find((c) => c.userId === userId && c.recipeId === recipeId) ?? null;
}

// Learned = right at least once, on the spec as it is now
export function isLearned(card: TrainingCard | null, recipe: Recipe, data: Database = db): boolean {
    return card !== null && card.box >= 1 && card.learnedSpec === currentSpec(recipe, data);
}

// They learned it, then it changed
export function needsRelearn(card: TrainingCard | null, recipe: Recipe, data: Database = db): boolean {
    return card !== null && card.learnedSpec !== "" && card.learnedSpec !== currentSpec(recipe, data);
}

// Save how a practice question went
//     right -> up a box (the new spec counts as learned); comes back in 1, 3, 7… days
//     wrong -> box 0, comes back today; remember what was missed
export function recordResult(recipeId: string, right: boolean, missed = "", userId = me()) {
    const recipe = findById(db.recipes, recipeId);
    if (!recipe) return;
    const today = businessDay();
    let card = cardOf(recipeId, userId);
    if (!card) {
        card = { id: userId + "|" + recipeId, userId, recipeId, box: 0, due: today, right: 0, wrong: 0, lastAt: "", missed: "", learnedSpec: "" };
        db.trainingCards.push(card);
    }
    const spec = currentSpec(recipe);
    const changed = card.learnedSpec !== spec;
    if (right) {
        // A changed spec starts over at box 1: it's learned again, not "solid"
        card.box = changed ? 1 : Math.min(card.box + 1, MAX_BOX);
        card.right++;
        card.missed = "";
        card.learnedSpec = spec;
    } else {
        card.box = 0;
        card.wrong++;
        card.missed = missed;
    }
    card.due = addDays(today, INTERVALS[card.box]);
    card.lastAt = new Date().toISOString();
    commit();
}

// "Heard!" on a spec change: they've seen the new spec. It's not LEARNED until they build it
// right in practice (box 0, due today), so nobody gets signed off on a spec they only read.
export function hearSpec(recipeId: string, userId = me()) {
    const recipe = findById(db.recipes, recipeId);
    const card = cardOf(recipeId, userId);
    if (!recipe || !card) return;
    card.learnedSpec = currentSpec(recipe);
    card.box = 0;
    card.due = businessDay();
    commit();
}


// ===== What to practice =====

// The next practice round for someone, from a set of cards (one menu, or everything)
//     changed specs first, then what's due (fewest boxes first), then a few new ones
export function practiceQueue(cards: Card[], userId = me(), data: Database = db, random = Math.random): Card[] {
    const today = businessDay();
    const changed: Card[] = [], due: { card: Card; box: number }[] = [], fresh: Card[] = [];
    for (const card of cards) {
        const recipe = findById(data.recipes, card.id);
        if (!recipe) continue;
        const mine = cardOf(card.id, userId, data);
        if (mine === null) fresh.push(card);
        else if (needsRelearn(mine, recipe, data)) changed.push(card);
        else if (mine.due <= today) due.push({ card, box: mine.box });
    }
    due.sort((a, b) => a.box - b.box);
    const round = [...changed, ...due.map((d) => d.card), ...shuffle(fresh, random).slice(0, NEW_PER_SESSION)].slice(0, SESSION_SIZE);
    return mixSimilar(round);
}

// "Practice 4 drinks · 3 min"
export function practiceLabel(count: number): string {
    const minutes = Math.max(1, Math.round(count * SECONDS_PER_DRINK / 60));
    return t(count === 1 ? "Practice {n} drink" : "Practice {n} drinks", { n: count }) + " · " + minutes + " min";
}

export interface Progress {
    learned: number;
    total: number;
    lastAt: string;         // last practiced any of them ("" = never)
}

export function progressOn(recipeIds: string[], userId = me(), data: Database = db): Progress {
    let learned = 0, lastAt = "";
    for (const id of recipeIds) {
        const recipe = findById(data.recipes, id);
        const card = cardOf(id, userId, data);
        if (recipe && isLearned(card, recipe, data)) learned++;
        if (card && card.lastAt > lastAt) lastAt = card.lastAt;
    }
    return { learned, total: recipeIds.length, lastAt };
}


// ===== Sign-offs =====

export function signOffOf(userId: string, menuId: string, data: Database = db): SignOff | null {
    return data.signOffs.find((s) => s.userId === userId && s.menuId === menuId) ?? null;
}

// Ready: learned every drink on the menu, not signed off yet
export function readyForSignOff(userId: string, menuId: string, recipeIds: string[], data: Database = db): boolean {
    if (recipeIds.length === 0 || signOffOf(userId, menuId, data)) return false;
    return progressOn(recipeIds, userId, data).learned === recipeIds.length;
}

export function signOff(userId: string, menuId: string) {
    if (signOffOf(userId, menuId)) return;
    db.signOffs.push({ id: userId + "|" + menuId, userId, menuId, by: me(), at: new Date().toISOString() });
    commit();
}

export function undoSignOff(userId: string, menuId: string) {
    db.signOffs = db.signOffs.filter((s) => !(s.userId === userId && s.menuId === menuId));
    commit();
}

// What the team keeps getting wrong: recipes by misses, with the last thing missed
export function mostMissed(recipeIds: string[], data: Database = db): { recipe: Recipe; misses: number; what: string }[] {
    const ids = new Set(recipeIds);
    const byRecipe = new Map<string, { misses: number; what: string; at: string }>();
    for (const card of data.trainingCards) {
        if (!ids.has(card.recipeId) || card.wrong === 0) continue;
        const entry = byRecipe.get(card.recipeId) ?? { misses: 0, what: "", at: "" };
        entry.misses += card.wrong;
        if (card.missed && card.lastAt >= entry.at) {
            entry.what = card.missed;
            entry.at = card.lastAt;
        }
        byRecipe.set(card.recipeId, entry);
    }
    return [...byRecipe.entries()]
        .map(([id, e]) => ({ recipe: findById(data.recipes, id)!, misses: e.misses, what: e.what }))
        .filter((m) => m.recipe)
        .sort((a, b) => b.misses - a.misses)
        .slice(0, 5);
}


// ===== Families: the pattern behind a drink =====

const SPIRITS = /\b(rum|gin|vodka|tequila|mezcal|whiske?y|bourbon|rye|scotch|brandy|cognac|pisco|cacha[cç]a|aquavit)\b/i;
const CITRUS = /\b(lime|lemon|grapefruit|orange|yuzu)\b.*\bjuice\b|\bjuice\b.*\b(lime|lemon)\b/i;
const SWEET = /syrup|liqueur|triple sec|cointreau|curacao|cura[cç]ao|agave|honey|orgeat|grenadine|falernum|maraschino|sugar/i;
const BITTERS = /bitters/i;
const MIXERS = /\b(sodas?|tonic|ginger beer|ginger ale|colas?|sparkling|prosecco|champagne)\b/i;
const STIRRED = /vermouth|amaro|campari|aperol|chartreuse|b[eé]n[eé]dictine|sherry|lillet/i;

export interface Family {
    name: string;       // "The sour"
    pattern: string;    // "spirit 2 · citrus 1 · sweet ¾"
}

// "2 fl oz" -> "2", "¾ fl oz" -> "¾"
const short = (amount: string) => amount.replace(/\s*fl\s*oz$|\s*oz$|\s*ml$/i, "");

// Which family a drink belongs to, from its ingredients (null = can't tell)
export function drinkFamily(card: Card): Family | null {
    const find = (re: RegExp) => card.lines.find((l) => re.test(l.name));
    const spirit = find(SPIRITS), citrus = find(CITRUS), sweet = find(SWEET), bitters = find(BITTERS), mixer = find(MIXERS);
    if (spirit && citrus && sweet) {
        return { name: t("The sour"), pattern: t("spirit {a} · citrus {b} · sweet {c}", { a: short(spirit.amount), b: short(citrus.amount), c: short(sweet.amount) }) };
    }
    if (spirit && mixer) return { name: t("The highball"), pattern: t("spirit {a}, topped with {mixer}", { a: short(spirit.amount), mixer: mixer.name.toLowerCase() }) };
    if (spirit && bitters && !citrus) return { name: t("The old fashioned"), pattern: t("spirit, a little sweet, bitters, stirred") };
    if (spirit && card.lines.some((l) => STIRRED.test(l.name)) && !citrus) return { name: t("Spirit-forward"), pattern: t("spirit with a modifier, stirred") };
    return null;
}

// Put drinks of the same family next to each other (telling near-twins apart is where
// real mistakes happen), keeping the order otherwise
function mixSimilar(round: Card[]): Card[] {
    const families: string[] = [];
    for (const card of round) {
        const f = drinkFamily(card)?.name ?? card.id;
        if (!families.includes(f)) families.push(f);
    }
    return [...round].sort((a, b) => families.indexOf(drinkFamily(a)?.name ?? a.id) - families.indexOf(drinkFamily(b)?.name ?? b.id));
}


// ===== Recall: grade yourself part by part =====

export interface RecallParts {
    ingredients: boolean;
    amounts: boolean;
    glass: boolean;         // ignored when the drink has no glass
    garnish: boolean;       // ignored when it has no garnish
}

// The parts a drink has to be graded on
export function partsOf(card: Card): (keyof RecallParts)[] {
    const parts: (keyof RecallParts)[] = ["ingredients", "amounts"];
    if (card.glass) parts.push("glass");
    if (card.garnish) parts.push("garnish");
    return parts;
}

// What was missed ("" = all right). Saved with their card, so it stays in English; missedText shows it
export function recallMissed(card: Card, got: RecallParts): string {
    const missed = partsOf(card).filter((p) => !got[p]);
    return missed.join(", ");
}


// "amounts, garnish" -> "cantidades, garnitura" for someone reading in Spanish
export function missedText(missed: string): string {
    return missed.split(", ").map((part) => t(part)).join(", ");
}


// ===== Spot the mistake =====

// The drink on the list most like this one: shares the most ingredients (at least 2), or
// shares one and the family. null = no near-twin
export function twinOf(card: Card, all: Card[]): Card | null {
    const mine = new Set(card.raw.filter((l) => !l.hidden).map((l) => l.name));
    const family = drinkFamily(card)?.name;
    let best: Card | null = null, bestScore = 0;
    for (const other of all) {
        if (other.id === card.id) continue;
        const shared = other.raw.filter((l) => !l.hidden && mine.has(l.name)).length;
        const score = shared >= 2 ? shared + 1 : shared === 1 && family && drinkFamily(other)?.name === family ? 1.5 : 0;
        if (score > bestScore) {
            best = other;
            bestScore = score;
        }
    }
    return best;
}

// Spot it for a drink they already know (box 1+) that has a near-twin; recall otherwise
export function shouldSpot(card: Card, all: Card[], userId = me(), data: Database = db): boolean {
    const mine = cardOf(card.id, userId, data);
    return mine !== null && mine.box >= 1 && twinOf(card, all) !== null;
}

export interface SpotQuestion {
    card: Card;
    rows: string[];         // the spec as shown, one line each (with one thing wrong)
    wrong: number;          // which row is wrong
    fix: string;            // "It's 1 fl oz Lime juice"
}

// The spec with ONE thing changed: an amount nudged, an ingredient swapped for the twin's,
// or the twin's glass or garnish
export function spotQuestion(card: Card, all: Card[], random = Math.random): SpotQuestion {
    const twin = twinOf(card, all);
    const rows = card.lines.map(specText);
    const glassRow = card.glass || card.garnish ? [card.glass, card.garnish].filter(Boolean).join(" · ") : "";
    if (glassRow) rows.push(glassRow);

    type Change = { row: number; text: string; fix: string };
    const changes: Change[] = [];
    // Nudge an amount by a quarter (ounces) or a half (anything else)
    card.raw.forEach((l, i) => {
        if (l.amount <= 0 || l.hidden) return;
        const step = /oz/.test(l.unit) ? 0.25 : l.amount / 2;
        const other = l.amount > step ? l.amount - step : l.amount + step;
        changes.push({ row: i, text: specText({ ...card.lines[i], amount: rawAmount({ ...l, amount: other }) }), fix: t("It's {what}", { what: specText(card.lines[i]) }) });
    });
    // Swap in an ingredient the twin has and this one doesn't
    if (twin) {
        const mine = new Set(card.raw.map((l) => l.name));
        const theirs = twin.raw.filter((l) => !l.hidden && !mine.has(l.name));
        const known = card.raw.flatMap((l, i) => l.hidden ? [] : [i]);
        if (theirs.length > 0 && known.length > 0) {
            const i = known[Math.floor(random() * known.length)];
            const swap = theirs[Math.floor(random() * theirs.length)];
            changes.push({ row: i, text: specText({ ...card.lines[i], name: swap.name }), fix: t("It's {right}, not {wrong}", { right: card.lines[i].name, wrong: swap.name }) });
        }
        if (glassRow && twin.glass && twin.glass !== card.glass && card.glass) {
            changes.push({ row: rows.length - 1, text: [twin.glass, card.garnish].filter(Boolean).join(" · "), fix: t("It's served in a {glass}", { glass: card.glass }) });
        }
        if (glassRow && twin.garnish && twin.garnish !== card.garnish && card.garnish) {
            changes.push({ row: rows.length - 1, text: [card.glass, twin.garnish].filter(Boolean).join(" · "), fix: t("The garnish is {garnish}", { garnish: card.garnish }) });
        }
    }
    const change = changes[Math.floor(random() * changes.length)];
    const shown = [...rows];
    if (change) shown[change.row] = change.text;
    return { card, rows: shown, wrong: change ? change.row : -1, fix: change?.fix ?? "" };
}
