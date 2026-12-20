// ===== tints.ts =====
// The soft colors behind a recipe with no photo (its first letter on a tint), named in styles.css
// (--tint-1 to --tint-7, light and dark), so every page uses the same ones.

export const TINTS = ["var(--tint-1)", "var(--tint-2)", "var(--tint-3)", "var(--tint-4)", "var(--tint-5)", "var(--tint-6)", "var(--tint-7)"];

// By kind of recipe
export const TYPE_TINTS: Record<string, string> = { Cocktail: TINTS[0], Dish: TINTS[1], Beer: TINTS[2], Prep: TINTS[3] };
