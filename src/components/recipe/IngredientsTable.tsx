// ===== IngredientsTable.tsx =====
// The ingredients table on a recipe page:
//     Quantity | Unit | Ingredient | Source (which product/vendor) | Labor | Cost | remove
// Quantity, unit and source can be changed right in the table.
// The last row adds a new ingredient (type a name; new ones are created).

import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { Recipe, RecipeLine } from "../../data/types";
import { db } from "../../data/storage";
import { atLeast, findById, formatMoney, parseAmount } from "../../data/utils";
import { PURCHASE_UNITS, displayUnitFor, familyOf, unitsInFamily } from "../../data/units";
import {
    lineKnownCost, lineLaborCost, sourceForLine, sourcesFor, sourceKey, sourceName, sourceUnit,
    usesRecipe, ingredientMakesLoop, isNotCosted, whyNoCost
} from "../../data/costing";
import { setNoCost } from "../../data/library";
import { addLine, findIngredientByName, getOrCreateIngredient, removeLine, setLineChoice, updateLine } from "../../data/actions";
import AmountInput from "../AmountInput";
import { unitLabel } from "../../data/lineText";
import { t } from "../../language";
import { useUnsavedForm } from "./unsaved";

// What a recipe looks like in the add box: "Recipe: Simple Syrup" ("Receta: …" in Spanish)
const recipePrefix = () => t("Recipe: ");

// The units a line can use
//     sub-recipe: units in the same family as what it makes
//     ingredient: any unit (conversions decide what can be costed)
function unitsForLine(line: RecipeLine): string[] {
    if (line.subRecipeId !== null) {
        const sub = findById(db.recipes, line.subRecipeId);
        return sub === null ? PURCHASE_UNITS : unitsInFamily(familyOf(sub.yieldUnit));
    }
    return PURCHASE_UNITS;
}

// Why a line is using the source it's using, in plain words
function reasonText(reason: "chosen" | "house" | "cheapest"): string {
    return reason === "chosen" ? t("chosen for this recipe") : reason === "house" ? t("house") : t("cheapest (no house choice)");
}

// One table row
function LineRow({ line }: { line: RecipeLine }) {
    const ingredient = findById(db.ingredients, line.ingredientId);
    const sub = findById(db.recipes, line.subRecipeId);
    const known = lineKnownCost(line);
    const cost = known?.cost ?? null;
    const why = whyNoCost(line);
    const labor = lineLaborCost(line);
    const sources = ingredient ? sourcesFor(ingredient.id) : [];
    const pick = ingredient ? sourceForLine(line) : null;
    const notCosted = isNotCosted(line);

    // What's shown under the source picker
    let sourceNote = "";
    if (notCosted) {
        sourceNote = t("Not costed");
    } else if (why === "loop") {
        sourceNote = t("This goes in a circle: it uses this recipe");
    } else if (ingredient && sources.length === 0) {
        sourceNote = t("No products yet");
    } else if (cost === null && line.unit === "") {
        sourceNote = t("Needs an amount");
    } else if (why === "price") {
        sourceNote = t("No price yet");
    } else if (why === "conversion") {
        // Nothing converts: name the unit of the first thing it could come from
        const from = pick?.source ?? sources[0];
        sourceNote = from ? t("Needs a conversion from {from} to {to}", { from: unitLabel(line.unit), to: unitLabel(sourceUnit(from)) }) : t("Needs a conversion");
    } else if (pick) {
        sourceNote = reasonText(pick.reason);
    }

    // The in-house recipe behind this line, if any, so its name can link to it
    const linkedRecipe = sub ?? (pick?.source.kind === "recipe" ? pick.source.recipe : null);

    return (
        <tr>
            <td className="qty">
                <AmountInput
                    value={line.amount}
                    className="qty-input"
                    ariaLabel={t("Quantity")}
                    onSave={(value) => value !== null && value > 0 && updateLine(line.id, { amount: value })}
                />
            </td>
            <td className="unit">
                <select value={line.unit} aria-label={t("Unit")} onChange={(e) => updateLine(line.id, { unit: e.target.value })}>
                    {unitsForLine(line).map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                </select>
            </td>
            <td className="name">
                <strong>{ingredient?.name ?? sub?.name ?? "?"}</strong>
                {sub && <span className="tag">{t("recipe")}</span>}
                {(line.countWord || line.note) && (
                    <div className="muted small">{[line.countWord && t("count of {word}", { word: line.countWord }), line.note].filter(Boolean).join(" · ")}</div>
                )}
                {linkedRecipe && (
                    <div><Link to={"/recipes/" + linkedRecipe.id} className="small">{t("Open recipe →")}</Link></div>
                )}
            </td>
            <td className="source-cell">
                {ingredient && sources.length > 1 ? (
                    // When a different source is picked, save it as this line's choice
                    <select
                        aria-label={t("Source")}
                        value={line.choicePurchaseUnitId ? "unit:" + line.choicePurchaseUnitId : line.choiceRecipeId ? "recipe:" + line.choiceRecipeId : ""}
                        onChange={(e) => setLineChoice(line.id, e.target.value)}
                    >
                        <option value="">{t("House / cheapest")}</option>
                        {sources.map((s) => <option key={sourceKey(s)} value={sourceKey(s)}>{sourceName(s)}</option>)}
                    </select>
                ) : pick ? (
                    <span>{sourceName(pick.source)}</span>
                ) : null}
                {sourceNote && <div className={"small " + (cost === null || why === "loop" ? "warn" : "muted")}>
                    {pick && sources.length > 1 ? sourceName(pick.source) + " · " : ""}{sourceNote}
                </div>}
                {/* Nothing to buy it as: maybe it's free. (IF it has a product, the fix is a price, so this isn't offered) */}
                {ingredient && (notCosted || sources.length === 0) && (
                    <button type="button" className="link-button small no-print" onClick={() => setNoCost(ingredient.id, !notCosted)}>
                        {t(notCosted ? "Cost it" : "Free, like water? Don't cost it")}
                    </button>
                )}
            </td>
            <td className="num labor" data-label={t("Labor")}>{labor > 0 ? formatMoney(labor) : "—"}</td>
            <td className="num cost" data-label={t("Cost")}>{cost === null ? <span className="warn">—</span> : atLeast(cost, known!.complete)}</td>
            <td className="remove no-print">
                <button className="icon-button danger" aria-label={t("Remove")} title={t("Remove")} onClick={() => removeLine(line.id)}>✕</button>
            </td>
        </tr>
    );
}

// The add row at the bottom: [ingredient or recipe name] [amount] [unit] [Add]
function AddRow({ recipe }: { recipe: Recipe }) {
    const [name, setName] = useState("");
    const [amount, setAmount] = useState("");
    const [unit, setUnit] = useState("fl oz");
    const [error, setError] = useState("");

    // Suggestions: every ingredient, plus every recipe that wouldn't make a loop
    const ingredientOptions = db.ingredients.filter((i) => !ingredientMakesLoop(i.id, recipe.id)).map((i) => i.name);
    const recipeOptions = db.recipes.filter((r) => !usesRecipe(r.id, recipe.id)).map((r) => recipePrefix() + r.name);

    // WHEN a name is typed or picked, start the unit on what it's measured in
    function changeName(value: string) {
        setName(value);
        setError("");
        if (value.startsWith(recipePrefix())) {
            const sub = db.recipes.find((r) => r.name === value.slice(recipePrefix().length));
            if (sub) setUnit(sub.yieldUnit);
            return;
        }
        const existing = findIngredientByName(value);
        const first = existing ? sourcesFor(existing.id)[0] : undefined;
        if (first) setUnit(displayUnitFor(sourceUnit(first)));
    }

    // WHEN Add is clicked
    //     CHECK the amount is a number
    //     IF it's "Recipe: X", add X as a sub-recipe (unless it would loop)
    //     ELSE add the ingredient, creating it if it's new (unless it would loop)
    //     -> FALSE if something needs fixing
    function add(): boolean {
        const parsed = parseAmount(amount);
        if (name.trim() === "") return problem(t("Type an ingredient or recipe."));
        if (isNaN(parsed) || parsed <= 0) return problem(t("Enter an amount like 2, 3/4 or 1 1/2."));

        if (name.startsWith(recipePrefix())) {
            const sub = db.recipes.find((r) => r.name === name.slice(recipePrefix().length));
            if (!sub) return problem(t("No recipe with that name."));
            if (usesRecipe(sub.id, recipe.id)) return problem(t("{name} already uses this recipe.", { name: sub.name }));
            addLine(recipe.id, null, sub.id, parsed, unit);
        } else {
            const existing = findIngredientByName(name);
            if (existing && ingredientMakesLoop(existing.id, recipe.id)) {
                return problem(t("This recipe makes {name}, so it can't use it.", { name: existing.name }));
            }
            addLine(recipe.id, getOrCreateIngredient(name).id, null, parsed, unit);
        }
        setName("");
        setAmount("");
        setError("");
        return true;
    }

    function problem(words: string): false {
        setError(words);
        return false;
    }

    useUnsavedForm(name.trim() !== "", add);        // typed but not added yet: Save adds it

    return (
        <tr className="add-row no-print">
            <td colSpan={7}>
                <form className="add-line" onSubmit={(event: FormEvent) => { event.preventDefault(); add(); }}>
                    <input
                        className="add-name"
                        list="add-ingredient-options"
                        placeholder={t("Ingredient (e.g. Lime juice)")}
                        value={name}
                        onChange={(e) => changeName(e.target.value)}
                        aria-label={t("Ingredient")}
                    />
                    <datalist id="add-ingredient-options">
                        {ingredientOptions.map((n) => <option key={n} value={n} />)}
                        {recipeOptions.map((n) => <option key={n} value={n} />)}
                    </datalist>
                    <input className="qty-input" placeholder="1 1/2" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={t("Amount")} />
                    <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={t("Unit")}>
                        {PURCHASE_UNITS.concat("serving").map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                    </select>
                    <button type="submit">+ {t("Add")}</button>
                </form>
                {error && <p className="error">{error}</p>}
            </td>
        </tr>
    );
}

export default function IngredientsTable({ recipe, lines }: { recipe: Recipe; lines: RecipeLine[] }) {
    return (
        <section className="card table-card">
            <h2>{t("Ingredients")}</h2>
            <div className="table-scroll">
                <table className="table ingredients">
                    <thead>
                        <tr>
                            <th>{t("Qty")}</th>
                            <th>{t("Unit")}</th>
                            <th>{t("Ingredient")}</th>
                            <th>{t("Source")}</th>
                            <th className="num">{t("Labor")}</th>
                            <th className="num">{t("Cost")}</th>
                            <th className="no-print"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {lines.map((line) => <LineRow key={line.id} line={line} />)}
                        {lines.length === 0 && (
                            <tr><td colSpan={7} className="muted">{t("No ingredients yet. Add the first one below.")}</td></tr>
                        )}
                        <AddRow recipe={recipe} />
                    </tbody>
                </table>
            </div>
        </section>
    );
}
