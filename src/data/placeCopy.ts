// ===== placeCopy.ts =====
// Send a recipe from this location to another location you manage (more than one location).
// Works out exactly what to write in the other location, without touching anything here:
//
//     FIND the recipe there: one sent before from this recipe, or one with the same name
//         IF found: update its build, keeping what's local there (its menu price, who sees it, its par)
//         ELSE: add it
//     INGREDIENTS are matched by name; any it doesn't have yet are added (its own products cost them)
//     SUB-RECIPES and house preps it needs (simple syrup...) are sent along the same way
//
// Two ways to use it:
//     planCopy    send one recipe to another location: what's there is updated
//     planBring   bring several from My recipes: what's already here is left alone, only new ones are added
//
// The other location's spec stamp is kept, so its staff see "spec changed" and relearn it.

import type { Change } from "../cloud/records";
import type { Database, Ingredient, Recipe, RecipeLine } from "./types";
import { makeId } from "./utils";

export interface CopyPlan {
    changes: Change[];
    added: string[];        // recipe names new there
    updated: string[];      // recipe names replaced there (same recipe sent before, or same name)
    newIngredients: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// This recipe in the other location: one copied from it before, or one with the same name
export function alreadyThere(recipe: Recipe, target: Database, sourcePlaceId: string): Recipe | null {
    return target.recipes.find((r) => r.copiedFrom?.placeId === sourcePlaceId && r.copiedFrom.recipeId === recipe.id)
        ?? target.recipes.find((r) => same(r.name, recipe.name) && !r.archived)
        ?? null;
}

export function planCopy(source: Database, recipeId: string, target: Database, sourcePlaceId: string, userId: string): CopyPlan {
    return plan(source, [recipeId], target, sourcePlaceId, userId, false);
}

export function planBring(source: Database, recipeIds: string[], target: Database, sourcePlaceId: string, userId: string): CopyPlan {
    return plan(source, recipeIds, target, sourcePlaceId, userId, true);
}

// Put a plan's new rows into the location that's open (planBring only ever adds)
export function applyAdditions(data: Database, changes: Change[]) {
    for (const change of changes) {
        if (change.data !== null) (data[change.kind as keyof Database] as unknown[]).push(change.data);
    }
}

// keep: TRUE = a recipe that's already there stays exactly as it is
function plan(source: Database, recipeIds: string[], target: Database, sourcePlaceId: string, userId: string, keep: boolean): CopyPlan {
    const made: CopyPlan = { changes: [], added: [], updated: [], newIngredients: [] };
    const recipeMap = new Map<string, string>();        // source recipe id -> its id there
    const ingredients: Ingredient[] = [...target.ingredients];
    const ingredientMap = new Map<string, string>();    // source ingredient id -> id there

    // An ingredient there by name, added if it's missing (and its house prep sent along)
    function ingredientThere(sourceId: string): string | null {
        if (ingredientMap.has(sourceId)) return ingredientMap.get(sourceId)!;
        const mine = source.ingredients.find((i) => i.id === sourceId);
        if (!mine) return null;
        const match = ingredients.find((i) => same(i.name, mine.name));
        if (match) {
            ingredientMap.set(sourceId, match.id);
            return match.id;
        }
        const added: Ingredient = { id: makeId(), name: mine.name, housePurchaseUnitId: null, houseRecipeId: null };
        if (mine.allergens) added.allergens = [...mine.allergens];
        if (mine.noCost) added.noCost = true;
        ingredients.push(added);
        ingredientMap.set(sourceId, added.id);
        made.newIngredients.push(added.name);
        // Made in house here (syrup, juice)? Send the recipe that makes it, and make it the house source there
        if (mine.houseRecipeId) {
            const prep = copy(mine.houseRecipeId);
            if (prep) added.houseRecipeId = prep;
        }
        made.changes.push({ kind: "ingredients", id: added.id, data: { ...added } as unknown as Record<string, unknown> });
        // "1 lemon = 0.25 lb" goes along, or the recipe can't be costed there
        for (const conversion of source.ingredientConversions) {
            if (conversion.ingredientId !== sourceId) continue;
            const id = makeId();
            made.changes.push({ kind: "ingredientConversions", id, data: { ...conversion, id, ingredientId: added.id } });
        }
        return added.id;
    }

    // Copy one recipe (and what it needs); returns its id there
    function copy(sourceRecipeId: string): string | null {
        if (recipeMap.has(sourceRecipeId)) return recipeMap.get(sourceRecipeId)!;
        const recipe = source.recipes.find((r) => r.id === sourceRecipeId);
        if (!recipe) return null;
        const existing = alreadyThere(recipe, target, sourcePlaceId);
        const id = existing?.id ?? makeId();
        recipeMap.set(sourceRecipeId, id);      // before the lines, so a loop can't run forever
        if (existing && keep) return id;

        const copied: Recipe = {
            ...recipe,
            id,
            copiedFrom: { placeId: sourcePlaceId, recipeId: recipe.id },
            createdBy: existing?.createdBy || userId,
            menuPrice: existing ? existing.menuPrice : recipe.menuPrice,   // each location sets its own prices
            staffCanSee: existing ? existing.staffCanSee : recipe.staffCanSee,
            prepPar: existing ? existing.prepPar : undefined,
            specStamp: existing?.specStamp,     // theirs: a change shows up as "spec changed" there
            pairsWith: existing?.pairsWith ?? [],
            producesIngredientId: null,
            archived: false
        };
        if (copied.prepPar === undefined) delete copied.prepPar;
        if (copied.specStamp === undefined) delete copied.specStamp;
        if (recipe.producesIngredientId) copied.producesIngredientId = ingredientThere(recipe.producesIngredientId);

        // Its old lines there go; the new build goes in
        if (existing) {
            for (const line of target.recipeLines) {
                if (line.recipeId === id) made.changes.push({ kind: "recipeLines", id: line.id, data: null });
            }
        }
        for (const line of source.recipeLines) {
            if (line.recipeId !== recipe.id) continue;
            const newLine: RecipeLine = {
                ...line,
                id: makeId(),
                recipeId: id,
                ingredientId: line.ingredientId ? ingredientThere(line.ingredientId) : null,
                subRecipeId: line.subRecipeId ? copy(line.subRecipeId) : null,
                choicePurchaseUnitId: null,     // products are each location's own
                choiceRecipeId: null
            };
            made.changes.push({ kind: "recipeLines", id: newLine.id, data: { ...newLine } as unknown as Record<string, unknown> });
        }
        made.changes.push({ kind: "recipes", id, data: { ...copied } as unknown as Record<string, unknown> });
        (existing ? made.updated : made.added).push(recipe.name);
        return id;
    }

    for (const id of recipeIds) copy(id);
    return made;
}

// What would be replaced there, to ask before sending (names, this recipe first)
export function wouldReplace(source: Database, recipeId: string, target: Database, sourcePlaceId: string): string[] {
    return planCopy(source, recipeId, target, sourcePlaceId, "").updated;
}
