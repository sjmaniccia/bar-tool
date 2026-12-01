// ===== prep.ts =====
// Today's prep list, from pars (pages/PrepList.tsx):
//     Simple syrup    par 2 qt · have ½ qt   →  make 1 batch (1 qt)... rounded UP to half batches
//
// A par is how much of a prep recipe should be ready when service starts, in the
// recipe's yield unit (Recipe.prepPar). Managers set pars; whoever preps types in
// what's on hand, and the list says how many batches to make.
//
// On hand and "made" are shared by every device at the location, for today's business day only
// (it turns over at 5am), so the manager's phone sees what the prep cook's tablet did.
// Staff can write them (prep cooks are staff); see supabase/prep.sql.

import { db, commit } from "./storage";
import { me } from "./me";
import { now } from "./utils";
import type { Database, PrepCount, Recipe } from "./types";

export interface PrepRow {
    recipe: Recipe;
    par: number;            // in the yield unit
    onHand: number | null;  // null = not counted yet today
    need: number;           // par - on hand (never below 0); the whole par until counted
    batches: number;        // how many batches to make (half batches), 0 = nothing to make
    makes: number;          // batches × yield
    done: boolean;
}

// Recipes that belong on a prep list: Prep type, or anything with a par (not archived)
export function prepRecipes(): Recipe[] {
    return db.recipes
        .filter((r) => !r.archived && (r.type === "Prep" || (r.prepPar ?? 0) > 0))
        .sort((a, b) => a.name.localeCompare(b.name));
}

// How many batches cover what's needed
//     batches = need ÷ yield, rounded UP to the next half batch
//     IF nothing is needed, 0
export function batchesFor(need: number, yieldAmount: number): number {
    if (need <= 0 || yieldAmount <= 0) return 0;
    return Math.ceil(need / yieldAmount * 2 - 1e-9) / 2;
}

export function prepRows(state: PrepState): PrepRow[] {
    const rows: PrepRow[] = [];
    for (const recipe of prepRecipes()) {
        const par = recipe.prepPar ?? 0;
        if (par <= 0) continue;
        const onHand = state.onHand[recipe.id] ?? null;
        const need = Math.max(0, par - (onHand ?? 0));
        const batches = batchesFor(need, recipe.yieldAmount);
        rows.push({ recipe, par, onHand, need, batches, makes: batches * recipe.yieldAmount, done: state.done.includes(recipe.id) });
    }
    // To make first, then the ones already covered; done ones last
    return rows.sort((a, b) => Number(a.done) - Number(b.done) || Number(b.batches > 0) - Number(a.batches > 0));
}


// ===== Today's counts, shared =====

export interface PrepState {
    day: string;                         // business day these are for
    onHand: Record<string, number>;      // recipe id -> amount on hand
    done: string[];                      // recipe ids made today
}

// What's been checked and made today, from the shared rows
export function prepState(day: string, data: Database = db): PrepState {
    const state: PrepState = { day, onHand: {}, done: [] };
    for (const row of data.prepCounts) {
        if (row.day !== day) continue;
        if (row.onHand !== null) state.onHand[row.recipeId] = row.onHand;
        if (row.done) state.done.push(row.recipeId);
    }
    return state;
}

// Change today's row for a recipe (made the first time it's touched)
function change(day: string, recipeId: string, changes: Partial<Pick<PrepCount, "onHand" | "done">>) {
    const id = day + "|" + recipeId;
    let row = db.prepCounts.find((r) => r.id === id);
    if (!row) {
        row = { id, day, recipeId, onHand: null, done: false, by: "", at: "" };
        db.prepCounts.push(row);
    }
    Object.assign(row, changes, { by: me(), at: now() });
    commit();
}

export function setOnHand(day: string, recipeId: string, amount: number | null) {
    change(day, recipeId, { onHand: amount });
}

export function toggleMade(day: string, recipeId: string) {
    const made = prepState(day).done.includes(recipeId);
    change(day, recipeId, { done: !made });
}
// FIXME: clear out old days' rows now and then (they're small, but they add up over a year)
