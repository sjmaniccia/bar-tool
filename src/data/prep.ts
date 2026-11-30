// ===== prep.ts =====
// Today's prep list, from pars (pages/PrepList.tsx):
//     Simple syrup    par 2 qt · have ½ qt   →  make 1 batch (1 qt)... rounded UP to half batches
//
// A par is how much of a prep recipe should be ready when service starts, in the
// recipe's yield unit (Recipe.prepPar). Managers set pars; whoever preps types in
// what's on hand, and the list says how many batches to make.
//
// On hand is kept on this device, for today's business day only (it turns over at 5am).
// FIXME: share on-hand and "done" across devices (a synced, staff-writable kind), so a
//        manager's phone sees what the prep cook's tablet did.

import { db } from "./storage";
import type { Recipe } from "./types";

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


// ===== Today's counts on this device =====

export interface PrepState {
    day: string;                         // business day these are for
    onHand: Record<string, number>;      // recipe id -> amount on hand
    done: string[];                      // recipe ids made today
}

const KEY = "agave.prep.";

export function loadPrep(placeId: string, day: string): PrepState {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY + placeId) ?? "null") as PrepState | null;
        if (saved && saved.day === day) return { day, onHand: saved.onHand ?? {}, done: saved.done ?? [] };
    } catch {
        // storage blocked or broken: start fresh
    }
    return { day, onHand: {}, done: [] };
}

export function savePrep(placeId: string, state: PrepState) {
    try {
        localStorage.setItem(KEY + placeId, JSON.stringify(state));
    } catch {
        // storage blocked: today's list just won't survive a reload
    }
}
