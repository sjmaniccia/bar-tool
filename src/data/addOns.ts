// ===== addOns.ts =====
// Register add-ons ("Double", "Make it Tito's", "Float"): what they do to the drink they're on.
// Square and Toast send them with each drink, as a count per name (cloud/pos.ts, registerDays.ts).
// Without them a double looks like missing liquor, so a manager answers once per add-on name,
// and the answer goes for every drink it's on.
//
//     more     more of the drink's own liquor: the same pour again, or an amount
//     swap     the drink's liquor becomes another one (same pour)
//     adds     an amount of something on top
//     ignore   nothing we count (rocks, salt rim, no ice)
//
//     THE DRINK'S LIQUOR   its biggest pour of spirits (the product's family, ELSE its name)
//     MONEY                an add-on's money is already in the drink's sales: none is added here
//     NOT ANSWERED         the drink counts as if it had no add-on, and the variance report says so

import { db, commit } from "./storage";
import { productOf, sourceForLine, linesFor } from "./costing";
import { addLineUsage, batchesFor, type UsageResult } from "./usage";
import { convert } from "./units";
import { findById, makeId } from "./utils";
import type { AddOn, Recipe, RecipeLine, SalesLine } from "./types";

export const addOnKey = (name: string) => name.trim().toLowerCase();

export type AddOnAnswer = Omit<AddOn, "id" | "posName">;

// The answer for an add-on name, or null
export function addOnAnswer(name: string): AddOn | null {
    const key = addOnKey(name);
    return db.addOns.find((a) => a.posName === key) ?? null;
}

// Is there enough of an answer to use?
//     swap needs what it becomes; adds needs what and how much
export function isAnswered(answer: AddOn | null): boolean {
    if (answer === null) return false;
    if (answer.action === "swap") return answer.ingredientId !== null;
    if (answer.action === "adds") return answer.ingredientId !== null && (answer.amount ?? 0) > 0;
    return true;
}

// Save the answer for an add-on name (null = take it back)
export function answerAddOn(name: string, answer: AddOnAnswer | null) {
    const key = addOnKey(name);
    const old = addOnAnswer(name);
    if (answer === null) db.addOns = db.addOns.filter((a) => a !== old);
    else if (old !== null) Object.assign(old, answer);
    else db.addOns.push({ id: makeId(), posName: key, ...answer });
    commit();
}


// ===== The drink's liquor =====

const SPIRIT_NAME = /\b(rum|gin|vodka|tequila|mezcal|whiske?y|bourbon|rye|scotch|brandy|cognac|pisco|cacha[cç]a|aquavit)\b/i;

function isSpirit(line: RecipeLine): boolean {
    if (line.subRecipeId !== null || line.ingredientId === null) return false;
    const picked = sourceForLine(line);
    if (picked?.source.kind === "unit") {
        const product = productOf(picked.source.unit);
        if (product !== null && product.family !== "") return product.family === "Spirits";
    }
    return SPIRIT_NAME.test(findById(db.ingredients, line.ingredientId)?.name ?? "");
}

// The recipe line with the drink's biggest pour of spirits, or null (a beer, a glass of wine)
//     FOR EACH spirit line: its pour in ml (a line that can't be turned into ml counts as 0)
//     the biggest wins; a tie goes to the first one
export function drinksLiquor(recipeId: string): RecipeLine | null {
    let best: RecipeLine | null = null;
    let bestMl = -1;
    for (const line of linesFor(recipeId)) {
        if (!isSpirit(line)) continue;
        const ml = convert(line.amount, line.unit, "ml") ?? 0;
        if (ml > bestMl) {
            best = line;
            bestMl = ml;
        }
    }
    return best;
}


// ===== What they use =====

// Add what `count` of an add-on used, on drinks of this recipe
//     -> "unanswered" IF nobody said yet, "no liquor" IF it needs one and the drink has none, ELSE "done"
//     (an amount someone typed is for ONE drink; the drink's own lines are for a whole batch)
//     more    the liquor line again: its own pour, or the answer's amount
//     swap    the liquor line comes back off, and the same pour of the new one goes on
//     adds    the answer's amount of the answer's ingredient
//     IF more or swap is on a drink with no liquor -> nothing is added
export function addOnUsage(recipe: Recipe, name: string, count: number, into: UsageResult): "done" | "unanswered" | "no liquor" {
    const answer = addOnAnswer(name);
    if (!isAnswered(answer)) return "unanswered";
    const batches = batchesFor(recipe, count);
    if (answer!.action === "ignore" || batches === 0) return "done";

    if (answer!.action === "adds") {
        addLineUsage(lineOf(recipe.id, answer!.ingredientId, answer!.amount!, answer!.unit), count, into);
        return "done";
    }
    const liquor = drinksLiquor(recipe.id);
    if (liquor === null) return "no liquor";
    if (answer!.action === "more") {
        if (answer!.amount !== null && answer!.amount > 0) addLineUsage({ ...liquor, amount: answer!.amount, unit: answer!.unit }, count, into);
        else addLineUsage(liquor, batches, into);
    } else {
        addLineUsage(liquor, -batches, into);
        addLineUsage(lineOf(recipe.id, answer!.ingredientId, liquor.amount, liquor.unit), batches, into);
    }
    return "done";
}

// A recipe line made up for an add-on (never saved)
function lineOf(recipeId: string, ingredientId: string | null, amount: number, unit: string): RecipeLine {
    return { id: "add-on", recipeId, ingredientId, subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null, amount, unit, countWord: "", note: "" };
}


// ===== For the screens =====

export interface AddOnSeen {
    name: string;          // as the register spells it (the first one seen)
    count: number;         // how many, on these sales
    drinks: string[];      // the items it was on, most first
    answer: AddOn | null;
}

// Every add-on on these sales lines, the most used first
//     (answering one doesn't move it, so it stays put while its amount is typed)
export function addOnsSeen(lines: SalesLine[]): AddOnSeen[] {
    const seen = new Map<string, { name: string; count: number; drinks: Map<string, number> }>();
    for (const line of lines) {
        for (const [name, count] of Object.entries(line.addOns ?? {})) {
            const key = addOnKey(name);
            const one = seen.get(key) ?? { name: name.trim(), count: 0, drinks: new Map() };
            one.count += count;
            one.drinks.set(line.itemName, (one.drinks.get(line.itemName) ?? 0) + count);
            seen.set(key, one);
        }
    }
    return [...seen.values()]
        .map((s) => ({ name: s.name, count: s.count, drinks: [...s.drinks].sort((a, b) => b[1] - a[1]).map(([d]) => d), answer: addOnAnswer(s.name) }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
