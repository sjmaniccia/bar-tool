// ===== visibility.ts =====
// Who sees a recipe or menu.
//     ARCHIVED       retired: off everyone's lists (managers can bring it back), staff can't see it
//     MANAGERS ONLY  the "Staff can see it" switch is off: managers see it, staff don't
// The database enforces the staff part (staff-visibility.sql). This keeps staff
// screens right while an old copy is still on their phone.

import { spanishWords } from "./cookWords";
import type { Database, Menu, Recipe } from "./types";
import { findById } from "./utils";

export function staffCanSee(recipe: Recipe): boolean {
    return !recipe.archived && recipe.staffCanSee !== false;
}

export function menuIsLive(menu: Menu): boolean {
    return !menu.archived;
}

// The recipes this person should see in lists
//     staff -> only ones shared with staff; everyone -> nothing archived (unless asked)
export function visibleRecipes(db: Database, staff: boolean, withArchived = false): Recipe[] {
    return db.recipes.filter((r) => staff ? staffCanSee(r) : withArchived || !r.archived);
}

export function visibleMenus(db: Database, withArchived = false): Menu[] {
    return db.menus.filter((m) => withArchived || menuIsLive(m));
}

// Can staff open this recipe? (a menu line or a sub-recipe pointing at a hidden one)
export function staffCanSeeId(db: Database, recipeId: string | null): boolean {
    const recipe = findById(db.recipes, recipeId);
    return recipe !== null && staffCanSee(recipe);
}

// What a recipe is made of, as plain words, for searching by ingredient
//     "lime" finds a Daiquiri; sub-recipe names count too ("simple syrup")
export function ingredientNames(db: Database, recipeId: string): string[] {
    const names: string[] = [];
    for (const line of db.recipeLines) {
        if (line.recipeId !== recipeId) continue;
        const name = line.ingredientId !== null ? findById(db.ingredients, line.ingredientId)?.name : findById(db.recipes, line.subRecipeId)?.name;
        if (name) names.push(name);
    }
    return names;
}

// Does this recipe match the search? Name first, then what's in it.
//     RETURNS null (no match), "" (name matched), or the ingredient that matched ("has Lime Juice")
export function searchMatch(db: Database, recipe: Recipe, search: string): string | null {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return "";
    const name = recipe.name.toLowerCase();
    if (words.every((w) => name.includes(w))) return "";
    // Every word has to be in the name or some ingredient: "lime rum" finds a Daiquiri
    //     (and the cook's own words, for a recipe typed in Spanish: "ajo" finds the garlic)
    const parts = [...ingredientNames(db, recipe.id), ...spanishWords(recipe).filter((w) => w.length <= 40)];
    const lower = parts.map((p) => p.toLowerCase());
    const hits: string[] = [];
    for (const w of words) {
        if (name.includes(w)) continue;
        const i = lower.findIndex((p) => p.includes(w));
        if (i === -1) return null;
        if (!hits.includes(parts[i])) hits.push(parts[i]);
    }
    return hits.join(", ");
}
