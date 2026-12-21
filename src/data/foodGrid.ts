// ===== foodGrid.ts =====
// A food recipe's grid (grid.ts does drinks by rule). Claude sorts the steps once
// (supabase/functions/scan-recipes), a manager checks it (components/recipe/GridMaker.tsx), and
// it's saved on the recipe as recipe.grid: each step, what goes in, and which earlier steps it
// builds on.
//
//     "Melt the butter"         uses Butter
//     "Mix in the sugar"        uses Sugar, takes step 1
//     "Bake 30 minutes"         takes step 2
//
// Claude isn't trusted to be right. checkSteps() turns the steps into a grid ONLY IF
//     the steps, read in order, are the directions word for word (nothing lost, added or changed)
//     every ingredient goes in exactly once
//     every step's result goes on to exactly one later step, and it all ends up in one dish
// It runs when the grid is made and again every time it's shown, so a grid can't outlive the
// recipe it was made for. What it can't prove, it points out to the person checking (lookTwice).

import { plain, WEAK, wordsOf, type GridBox, type GridLine, type GridResult } from "./grid";
import { findById } from "./utils";
import type { Database, GridStep, Recipe } from "./types";
import type { SortedStep } from "../../supabase/functions/_shared/recipe-grid";

export type { SortedStep };

// A recipe's ingredients, or null when one no longer exists
export function foodLines(recipe: Recipe, db: Database): GridLine[] | null {
    const lines: GridLine[] = [];
    for (const line of db.recipeLines.filter((l) => l.recipeId === recipe.id)) {
        const name = line.ingredientId !== null ? findById(db.ingredients, line.ingredientId)?.name : findById(db.recipes, line.subRecipeId)?.name;
        if (!name) return null;
        lines.push({ id: line.id, name, note: line.note });
    }
    return lines;
}

// How a saved grid points at an ingredient: its name, so copies of the recipe keep their grid
//     the same one listed twice ("butter, melted" and "butter, for the pan") -> with its note too
export function lineRef(line: GridLine, lines: GridLine[]): string {
    const name = line.name.trim().toLowerCase();
    const twice = lines.filter((l) => l.name.trim().toLowerCase() === name).length > 1;
    return twice ? name + " | " + (line.note ?? "").trim().toLowerCase() : name;
}

// Words and numbers only, so punctuation and capitals don't matter but "350" and "325" do
const tokens = (text: string) => text.toLowerCase().replace(/[’']/g, "").match(/[\p{L}\p{N}½¼¾⅓⅔⅛]+/gu) ?? [];
const JOINS = new Set(["and", "then"]);

// Are the steps the directions, word for word and in order?
//     "and" or "then" between two steps can be left out; "1." in front of a line doesn't count
function sameWords(directions: string, steps: GridStep[]): boolean {
    const want = directions.split(/\n+/).flatMap((line) => tokens(line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s+/i, "")));
    let at = 0;
    for (const step of steps) {
        const words = tokens(step.text);
        if (words.length === 0) return false;
        while (at < want.length && JOINS.has(want[at]) && want[at] !== words[0]) at++;
        for (const word of words) if (want[at++] !== word) return false;
    }
    return at === want.length;
}

// Can this recipe be sorted at all? -> why not, or null. Checked before asking Claude (it costs a page)
export type CantSort = "few" | "directions" | "twice" | "split" | "long";
export function cantSort(lines: GridLine[], directions: string): CantSort | null {
    if (lines.length < 2) return "few";
    if (tokens(directions).length < 2) return "directions";
    if (lines.length > 40 || directions.length > 6000) return "long";
    if (new Set(lines.map((l) => lineRef(l, lines))).size < lines.length) return "twice";
    if (lines.some((l) => /\bdivided\b/i.test(l.note ?? "") || /\bdivided\b/i.test(l.name))) return "split";
    return null;
}

export function checkSteps(lines: GridLine[], directions: string, steps: GridStep[]): GridResult {
    const no = (why: string): GridResult => ({ ok: false, why });
    if (cantSort(lines, directions) !== null) return no("can't be sorted");
    if (steps.length === 0 || !sameWords(directions, steps)) return no("not the same words as the directions");

    // FOR EACH step: its rows are the rows of the steps it builds on, then what goes in now
    const refs = lines.map((l) => lineRef(l, lines));
    const placed = new Set<number>();
    const rowsOf: number[][] = [], boxOf: number[] = [], waiting = new Set<number>(), before: number[] = [];
    const boxes: { rows: number[]; column: number; steps: number[] }[] = [];
    for (let s = 0; s < steps.length; s++) {
        const { uses, takes } = steps[s];
        const into: number[] = [];
        for (const ref of uses) {
            const line = refs.indexOf(ref);
            if (line === -1) return no("not an ingredient: " + ref);
            if (placed.has(line)) return no("goes in twice: " + ref);
            placed.add(line);
            into.push(line);
        }
        if (takes.some((t) => !Number.isInteger(t) || t < 0 || t >= s)) return no("builds on a step that isn't before it");
        // "Preheat the oven" makes nothing, so nothing can build on it
        const from = [...new Set(takes)].filter((t) => !before.includes(t)).sort((a, b) => a - b);
        for (const t of from) if (!waiting.delete(t)) return no("used twice: " + steps[t].text);
        rowsOf[s] = [...from.flatMap((t) => rowsOf[t]), ...into];
        boxOf[s] = -1;
        if (rowsOf[s].length === 0) {
            before.push(s);
            continue;
        }
        waiting.add(s);
        if (from.length === 1 && into.length === 0) {
            // The same food as the last step ("bake") shares its box
            boxOf[s] = boxOf[from[0]];
            boxes[boxOf[s]].steps.push(s);
        } else {
            boxOf[s] = boxes.length;
            boxes.push({ rows: rowsOf[s], column: 1 + Math.max(0, ...from.map((t) => boxes[boxOf[t]].column)), steps: [s] });
        }
    }
    const missing = refs.filter((_, i) => !placed.has(i));
    if (missing.length > 0) return no("no step uses: " + missing.join(", "));
    if (waiting.size !== 1) return no("doesn't all end up together");

    const order = rowsOf[[...waiting][0]];
    const drawn: GridBox[] = boxes.map((b) => {
        const at = b.rows.map((r) => order.indexOf(r));
        return { from: Math.min(...at), to: Math.max(...at), column: b.column, steps: b.steps };
    });
    return { ok: true, grid: { rows: order.map((i) => lines[i].id), steps: steps.map((s) => s.text), before, boxes: drawn, columns: Math.max(...drawn.map((b) => b.column)) } };
}


// ===== Things to look at twice =====

// Words that are in lots of names or mean something else in a step ("baking sheet", "cream the butter")
const VAGUE = new Set("sauce water mix dough batter dressing paste powder seed sheet can stick cooking baking stock broth juice oil ground kosher chopped sliced heavy all purpose extract".split(" "));
const MADE = /^(mixture|mix|batter|dough|sauce|paste|marinade|slurry|pan|side|sheet)$/;

export interface Doubt {
    ref: string;            // the ingredient
    step: number;           // the step that names it, where it isn't (or isn't new)
}

// Ingredients whose name turns up in a step they aren't part of
//     named before it goes in: "Toss the cabbage" when the cabbage is put in later
//     named in an adding step after it's already in: "Add the cilantro" when it went in at step 1
//     only names that can mean one ingredient count, so this can miss things: that's why a person checks
export function lookTwice(lines: GridLine[], steps: GridStep[]): Doubt[] {
    const refs = lines.map((l) => lineRef(l, lines));
    const names = lines.map((l) => new Set(wordsOf(l.name.replace(/-/g, " ")).map(plain).filter((w) => !WEAK.has(w) && !VAGUE.has(w))));
    const doubts: Doubt[] = [];
    const inside: Set<string>[] = [];
    for (let s = 0; s < steps.length; s++) {
        inside[s] = new Set([...steps[s].uses, ...steps[s].takes.flatMap((t) => [...(inside[t] ?? [])])]);
        const words = wordsOf(steps[s].text.replace(/-/g, " ")).map(plain);
        for (let i = 0; i < lines.length; i++) {
            // The first word is the verb: "Butter the pan", "Cream the sugar"
            const at = words.findIndex((w, n) => n > 0 && names[i].has(w) && names.filter((name) => name.has(w)).length === 1);
            if (at === -1) continue;
            const made = MADE.test(words[at + 1] ?? "");                  // "the flour mixture"
            const getsReady = inside[s].size === 0;                         // "Butter and flour a pan"
            const adds = /^(add|stir in|fold in|mix in|whisk in|beat in|top|sprinkle|garnish|finish)\b/i.test(steps[s].text.trim());
            if (getsReady || made) continue;
            if (!inside[s].has(refs[i]) || (adds && !steps[s].uses.includes(refs[i]))) doubts.push({ ref: refs[i], step: s });
        }
    }
    return doubts.filter((d, n) => doubts.findIndex((other) => other.ref === d.ref) === n);
}


// ===== Claude's answer, and fixing it =====

// What the server sends back (ingredients and steps by number, counting from 1) -> steps to check and save
export function stepsFrom(sorted: SortedStep[], lines: GridLine[]): GridStep[] {
    return sorted.map((s) => ({
        text: s.text,
        uses: s.uses.filter((n) => lines[n - 1]).map((n) => lineRef(lines[n - 1], lines)),
        takes: s.takes.map((n) => n - 1)
    }));
}

// Tick an ingredient in a step: it leaves wherever it was. Tick it again and it's out
export function moveLine(steps: GridStep[], step: number, ref: string): GridStep[] {
    const here = steps[step].uses.includes(ref);
    return steps.map((s, i) => ({ ...s, uses: [...s.uses.filter((r) => r !== ref), ...(i === step && !here ? [ref] : [])] }));
}

// Tick an earlier step's result in a step, the same way
export function moveResult(steps: GridStep[], step: number, earlier: number): GridStep[] {
    const here = steps[step].takes.includes(earlier);
    return steps.map((s, i) => ({ ...s, takes: [...s.takes.filter((t) => t !== earlier), ...(i === step && !here ? [earlier] : [])] }));
}

// Ingredients not in any step yet, and steps whose result goes nowhere (besides the last one)
export function looseEnds(lines: GridLine[], steps: GridStep[]): { refs: string[]; steps: number[] } {
    const used = new Set(steps.flatMap((s) => s.uses)), taken = new Set(steps.flatMap((s) => s.takes));
    const makes = steps.map((s) => s.uses.length > 0 || s.takes.length > 0);
    const last = makes.lastIndexOf(true);
    return { refs: lines.map((l) => lineRef(l, lines)).filter((r) => !used.has(r)), steps: steps.map((_, i) => i).filter((i) => makes[i] && i !== last && !taken.has(i)) };
}
