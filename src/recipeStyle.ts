// ===== recipeStyle.ts =====
// How recipes are laid out: the usual list, or the grid (ingredients down the side, steps across).
// The list unless someone switches it. Each person picks their own, saved on this device like
// the language. What goes in the grid is worked out in data/grid.ts.

import { useSyncExternalStore } from "react";

export type RecipeStyle = "list" | "grid";

const KEY = "agave.recipeStyle";
const listeners = new Set<() => void>();
let current: RecipeStyle | null = null;     // null = not looked up yet

function recipeStyle(): RecipeStyle {
    if (current === null) {
        try {
            current = localStorage.getItem(KEY) === "grid" ? "grid" : "list";
        } catch {
            current = "list";      // storage blocked, or a test
        }
    }
    return current;
}

export function setRecipeStyle(next: RecipeStyle) {
    current = next;
    try {
        localStorage.setItem(KEY, next);
    } catch {
        // storage blocked: it still works until they leave
    }
    for (const listener of listeners) listener();
}

export function useRecipeStyle(): RecipeStyle {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, recipeStyle);
}
