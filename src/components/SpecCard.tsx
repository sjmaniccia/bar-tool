// ===== SpecCard.tsx =====
// One recipe the way staff learn it: name, glass, garnish, the build, the method.
// No costs, so it can go behind the bar. Used on a recipe's own page (staff),
// a menu's specs, and printing picked recipes. Each prints on its own half page.

import { usePlan } from "../cloud/plan";
import { Link } from "react-router";
import { placeBrand } from "../data/brand";
import { amountText } from "../data/lineText";
import { shownDirections } from "../data/measure";
import { cookWords } from "../data/cookWords";
import { useDb } from "../data/storage";
import { linesFor } from "../data/costing";
import { findById } from "../data/utils";
import { containsLine, recipeAllergens } from "../data/allergens";
import type { Recipe } from "../data/types";
import { recipeGrid } from "../data/grid";
import { useRecipeStyle } from "../recipeStyle";
import RecipeGrid, { GridSwitch, stepText } from "./recipe/RecipeGrid";
import { t } from "../language";

//     hideName   the page already shows it (a manager's recipe page)
//     recipeFirst  ingredients and directions on top, glass and garnish after (a recipe's own page)
//     canGrid    offer the list / grid switch (a recipe's own page; printing is always the list)
//     linkPreps  a house prep's line links to its own recipe ("Lime juice ›")
export default function SpecCard({ recipe, hideName = false, linkPreps = false, canGrid = false, recipeFirst = false }: { recipe: Recipe; hideName?: boolean; linkPreps?: boolean; canGrid?: boolean; recipeFirst?: boolean }) {
    const db = useDb();
    const allergens = recipeAllergens(recipe.id, db).list;
    const logo = placeBrand(db, usePlan().isPro).logo;       // the location's logo, on printed specs
    const pairs = (recipe.pairsWith ?? []).map((id) => findById(db.recipes, id)).filter((r) => r !== null && !r.archived).map((r) => r!.name);
    const grid = canGrid ? recipeGrid(recipe, db) : null;
    const asGrid = useRecipeStyle() === "grid" && grid !== null;

    // One ingredient: how much, and what (the same words in the list and the grid)
    const lines = linesFor(recipe.id).map((line) => {
        const name = line.ingredientId !== null
            ? findById(db.ingredients, line.ingredientId)?.name
            : findById(db.recipes, line.subRecipeId)?.name;
        const prepId = line.subRecipeId ?? findById(db.ingredients, line.ingredientId)?.houseRecipeId ?? null;
        const shown = name ? cookWords(recipe, name) : (line.subRecipeId !== null ? t("house prep") : "?");
        return {
            id: line.id,
            amount: <span className="spec-amount">{amountText(line.amount > 0 ? line : { ...line, amount: null })}</span>,
            what: <span>{linkPreps && prepId ? <Link to={"/recipes/" + prepId} className="prep-link">{shown} <span className="muted small">({t("house prep")} ›)</span></Link> : shown}{line.note ? (line.amount > 0 ? ", " : " ") + cookWords(recipe, line.note) : ""}</span>
        };
    });
    const details = (recipe.glass || recipe.garnish) && (
        <div className="spec-meta">
            {recipe.glass && <span><span className="field-label">{t("Glass")}</span> {cookWords(recipe, recipe.glass)}</span>}
            {recipe.garnish && <span><span className="field-label">{t("Garnish")}</span> {cookWords(recipe, recipe.garnish)}</span>}
        </div>
    );
    return (
        <article className="card spec">
            {logo && <img className="spec-logo print-only" src={logo} alt="" />}
            {!hideName && <h2>{recipe.name}</h2>}
            {!recipeFirst && details}
            {canGrid && <GridSwitch grid={grid} />}
            {asGrid && (
                <div className="no-print">
                    <RecipeGrid grid={grid} step={(s) => stepText(shownDirections(grid.steps[s]))}
                        ingredient={(id) => {
                            const line = lines.find((l) => l.id === id)!;
                            return <>{line.amount} {line.what}</>;
                        }} />
                </div>
            )}
            <ul className={"spec-build" + (asGrid ? " print-only" : "")}>
                {lines.map((line) => <li key={line.id}>{line.amount}{line.what}</li>)}
            </ul>
            {allergens.length > 0 && <p className="allergen-line">{containsLine(allergens)}</p>}
            {recipe.directions && <p className={"directions" + (asGrid ? " print-only" : "")}>{shownDirections(cookWords(recipe, recipe.directions))}</p>}
            {recipeFirst && details}
            {recipe.description && <p className="muted">{cookWords(recipe, recipe.description)}</p>}
            {recipe.sellLine && <p className="sell-line small"><span className="field-label">{t("Sell it")}</span> {recipe.sellLine}</p>}
            {pairs.length > 0 && <p className="small"><span className="field-label">{t("Goes with")}</span> {pairs.join(", ")}</p>}
        </article>
    );
}

export const PRINT_ICON = "M7 9V3h10v6 M7 17H4v-7h16v7h-3 M7 14h10v7H7z";

// A round printer icon (hidden on the printout itself)
export function PrintButton({ label = t("Print") }: { label?: string }) {
    return (
        <button className="icon-circle no-print" aria-label={label} title={label} onClick={() => window.print()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d={PRINT_ICON} /></svg>
        </button>
    );
}
