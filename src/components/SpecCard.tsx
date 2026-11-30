// ===== SpecCard.tsx =====
// One recipe the way staff learn it: name, glass, garnish, the build, the method.
// No costs, so it can go behind the bar. Used on a recipe's own page (staff),
// a menu's specs, and printing picked recipes. Each prints on its own half page.

import { amountText } from "../data/lineText";
import { useDb } from "../data/storage";
import { linesFor } from "../data/costing";
import { findById } from "../data/utils";
import { containsLine, recipeAllergens } from "../data/allergens";
import type { Recipe } from "../data/types";

export default function SpecCard({ recipe }: { recipe: Recipe }) {
    const db = useDb();
    const allergens = recipeAllergens(recipe.id, db).list;
    const pairs = (recipe.pairsWith ?? []).map((id) => findById(db.recipes, id)).filter((r) => r !== null && !r.archived).map((r) => r!.name);
    return (
        <article className="card spec">
            <h2>{recipe.name}</h2>
            <div className="spec-meta">
                {recipe.glass && <span><span className="field-label">Glass</span> {recipe.glass}</span>}
                {recipe.garnish && <span><span className="field-label">Garnish</span> {recipe.garnish}</span>}
            </div>
            <ul className="spec-build">
                {linesFor(recipe.id).map((line) => {
                    const name = line.ingredientId !== null
                        ? findById(db.ingredients, line.ingredientId)?.name
                        : findById(db.recipes, line.subRecipeId)?.name;
                    return (
                        <li key={line.id}>
                            <span className="spec-amount">{amountText(line.amount > 0 ? line : { ...line, amount: null })}</span>
                            <span>{name ?? (line.subRecipeId !== null ? "house prep" : "?")}{line.note ? (line.amount > 0 ? ", " : " ") + line.note : ""}</span>
                        </li>
                    );
                })}
            </ul>
            {allergens.length > 0 && <p className="allergen-line">{containsLine(allergens)}</p>}
            {recipe.directions && <p className="directions">{recipe.directions}</p>}
            {recipe.description && <p className="muted">{recipe.description}</p>}
            {recipe.sellLine && <p className="sell-line small"><span className="field-label">Sell it</span> {recipe.sellLine}</p>}
            {pairs.length > 0 && <p className="small"><span className="field-label">Goes with</span> {pairs.join(", ")}</p>}
        </article>
    );
}

export const PRINT_ICON = "M7 9V3h10v6 M7 17H4v-7h16v7h-3 M7 14h10v7H7z";

// A round printer icon (hidden on the printout itself)
export function PrintButton({ label = "Print" }: { label?: string }) {
    return (
        <button className="icon-circle no-print" aria-label={label} title={label} onClick={() => window.print()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d={PRINT_ICON} /></svg>
        </button>
    );
}
