// ===== EditDetails.tsx =====
// The "Edit details" form at the top of a recipe: type, yield, menu price,
// what it makes, and the training details (glass, garnish, description, directions).
// A "Just recipes" place: serves, notes and directions only.
// The name isn't here: it's edited in the page title (RecipeTitle.tsx).

import { useState, type FormEvent } from "react";
import type { Recipe, RecipeType } from "../../data/types";
import { familyOf, unitsInFamily, YIELD_UNITS } from "../../data/units";
import { servingSize } from "../../data/servings";
import { formatFraction, parseAmount, findById } from "../../data/utils";
import { db } from "../../data/storage";
import { getOrCreateIngredient, findIngredientByName, updateRecipe } from "../../data/actions";
import { recipeUsesIngredient } from "../../data/costing";
import { useUnsavedForm } from "./unsaved";
import { t } from "../../language";
import { unitLabel } from "../../data/lineText";

const TYPES: RecipeType[] = ["Cocktail", "Dish", "Beer", "Prep"];

interface Props {
    recipe: Recipe;
    onDone: () => void;   // called after Done or Cancel
    recipesOnly?: boolean;
}

export default function EditDetails({ recipe, onDone, recipesOnly = false }: Props) {
    // The form keeps its own copy while typing. Done puts it all in the recipe at once (the Save bar saves it)
    const makes = findById(db.ingredients, recipe.producesIngredientId);
    const [form, setForm] = useState({
        name: recipe.name,
        type: recipe.type,
        yieldAmount: formatFraction(recipe.yieldAmount),
        yieldUnit: recipe.yieldUnit,
        servingAmount: recipe.servingAmount ? formatFraction(recipe.servingAmount) : "",
        servingUnit: recipe.servingUnit ?? "",
        menuPrice: recipe.menuPrice === null ? "" : recipe.menuPrice.toFixed(2),
        makes: makes?.name ?? "",
        glass: recipe.glass,
        garnish: recipe.garnish,
        description: recipe.description,
        directions: recipe.directions,
        sellLine: recipe.sellLine ?? ""
    });
    const [pairs, setPairList] = useState<string[]>(recipe.pairsWith ?? []);
    const [error, setError] = useState("");
    const typed = JSON.stringify([form, pairs]);
    const [applied, setApplied] = useState(typed);      // what the recipe already has
    useUnsavedForm(typed !== applied, apply);

    // Change one field of the form copy
    function set(field: keyof typeof form, value: string) {
        setForm({ ...form, [field]: value });
    }

    // How big one serving is: only asked when it makes a volume, weight or number of things
    //     Left blank, the gray number in the box is what's used (a pint for beer)
    const family = familyOf(form.yieldUnit);
    const asksServing = !recipesOnly && form.type !== "Prep" && family !== null && family !== "serving";
    const guess = servingSize({ type: form.type as RecipeType, yieldAmount: 1, yieldUnit: form.yieldUnit, glass: form.glass });
    const servingUnit = familyOf(form.servingUnit) === family ? form.servingUnit : guess?.unit ?? (family === "weight" ? "oz (wt)" : "fl oz");

    function problem(words: string): false {
        setError(words);
        return false;
    }

    // WHEN Done or Save is clicked
    //     CHECK the yield and price are numbers, and "makes" wouldn't make a loop
    //     PUT everything in the recipe -> TRUE, or FALSE if something needs fixing
    function apply(): boolean {
        const yieldAmount = parseAmount(form.yieldAmount);
        const menuPrice = form.menuPrice.trim() === "" ? null : parseFloat(form.menuPrice);
        if (isNaN(yieldAmount) || yieldAmount <= 0) return problem(t(recipesOnly ? "Enter how many it serves, like 4." : "Enter how much it makes, like 1 or 1 1/2."));
        if (menuPrice !== null && (isNaN(menuPrice) || menuPrice < 0)) return problem(t("Enter a valid menu price, or leave it blank."));

        const servingAmount = !asksServing || form.servingAmount.trim() === "" ? undefined : parseAmount(form.servingAmount);
        if (servingAmount !== undefined && (isNaN(servingAmount) || servingAmount <= 0)) return problem(t("Enter how big one serving is, like 16, or leave it blank."));

        let producesIngredientId: string | null = null;
        if (form.makes.trim() !== "") {
            const existing = findIngredientByName(form.makes);
            if (existing !== null && recipeUsesIngredient(recipe.id, existing.id)) {
                return problem(recipe.name + " already uses " + existing.name + ", so it can't also make it.");
            }
            producesIngredientId = getOrCreateIngredient(form.makes).id;
        }

        updateRecipe(recipe.id, {
            type: form.type as RecipeType,
            yieldAmount,
            yieldUnit: recipesOnly ? "serving" : form.yieldUnit,
            servingAmount,
            servingUnit: servingAmount === undefined ? undefined : servingUnit,
            menuPrice,
            producesIngredientId,
            glass: form.glass.trim(),
            garnish: form.garnish.trim(),
            description: form.description.trim(),
            directions: form.directions.trim(),
            // Pairings go on the other recipes too, once it's saved (data/draft.ts)
            ...(recipesOnly ? {} : { sellLine: form.sellLine.trim() || undefined, pairsWith: pairs.length > 0 || recipe.pairsWith ? pairs : undefined })
        });
        setError("");
        setApplied(typed);
        return true;
    }

    return (
        <form className="card edit-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (apply()) onDone(); }}>
            <h2>{t("Edit details")}</h2>
            <div className="form-grid">
                {recipesOnly ? (
                    <label>{t("Serves")}
                        <input value={form.yieldAmount} inputMode="decimal" onChange={(e) => set("yieldAmount", e.target.value)} />
                    </label>
                ) : (
                    <>
                        <label>{t("Type")}
                            <select value={form.type} onChange={(e) => set("type", e.target.value)}>
                                {TYPES.map((type) => <option key={type} value={type}>{t(type)}</option>)}
                            </select>
                        </label>
                        <label>{t("Menu price per serving ($)")}
                            <input value={form.menuPrice} inputMode="decimal" placeholder={t("Not sold")} onChange={(e) => set("menuPrice", e.target.value)} />
                        </label>
                        <label>{t("Makes")}
                            <input value={form.yieldAmount} inputMode="decimal" onChange={(e) => set("yieldAmount", e.target.value)} />
                        </label>
                        <label>{t("Yield unit")}
                            <select value={form.yieldUnit} onChange={(e) => set("yieldUnit", e.target.value)}>
                                {YIELD_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                            </select>
                        </label>
                        {asksServing && (
                            <>
                                <label>{t("One serving is")}
                                    <input value={form.servingAmount} inputMode="decimal" placeholder={guess ? formatFraction(guess.amount) : t("How much you sell at a time")} onChange={(e) => set("servingAmount", e.target.value)} />
                                </label>
                                <label>{t("Serving unit")}
                                    <select value={servingUnit} onChange={(e) => set("servingUnit", e.target.value)}>
                                        {unitsInFamily(family).map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                                    </select>
                                </label>
                            </>
                        )}
                        <label className="span-2">{t("Makes ingredient (for preps like \"Lime juice\")")}
                            <input value={form.makes} list="ingredient-name-list" placeholder={t("Optional")} onChange={(e) => set("makes", e.target.value)} />
                            <datalist id="ingredient-name-list">
                                {db.ingredients.map((i) => <option key={i.id} value={i.name} />)}
                            </datalist>
                        </label>
                        <label>{t("Glass")}
                            <input value={form.glass} placeholder={t("Coupe")} onChange={(e) => set("glass", e.target.value)} />
                        </label>
                        <label>{t("Garnish")}
                            <input value={form.garnish} placeholder={t("Lime wheel")} onChange={(e) => set("garnish", e.target.value)} />
                        </label>
                    </>
                )}
                <label className="span-2">{t(recipesOnly ? "Notes (where it's from, tips)" : "Description (the story, for staff)")}
                    <textarea rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} />
                </label>
                <label className="span-2">{t("Directions")}
                    <textarea rows={3} value={form.directions} onChange={(e) => set("directions", e.target.value)} />
                </label>
                {!recipesOnly && form.type !== "Prep" && (
                    <>
                        <label className="span-2">{t("How to sell it (what servers say to a guest)")}
                            <textarea rows={2} value={form.sellLine} placeholder={t("Bright and tart, like a grown-up limeade. Fresh lime, a good white rum, nothing to hide behind.")}
                                onChange={(e) => set("sellLine", e.target.value)} />
                        </label>
                        <div className="span-2 form-field">
                            <span>{t("Goes well with")}</span>
                            <div className="pair-chips">
                                {pairs.map((id) => {
                                    const other = findById(db.recipes, id);
                                    return other && (
                                        <span key={id} className="chip pair-chip">{other.name}
                                            <button type="button" aria-label={t("Remove {name}", { name: other.name })} onClick={() => setPairList(pairs.filter((p) => p !== id))}>×</button>
                                        </span>
                                    );
                                })}
                                <select value="" aria-label={t("Add something that goes with it")} onChange={(e) => e.target.value && setPairList([...pairs, e.target.value])}>
                                    <option value="">+ {t("Add a pairing…")}</option>
                                    {db.recipes
                                        .filter((r) => r.id !== recipe.id && r.type !== "Prep" && !r.archived && !pairs.includes(r.id))
                                        .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))
                                        .map((r) => <option key={r.id} value={r.id}>{r.name} · {t(r.type === "Dish" ? "food" : r.type === "Cocktail" ? "cocktail" : "beer")}</option>)}
                                </select>
                            </div>
                        </div>
                    </>
                )}
            </div>
            {error && <p className="error">{error}</p>}
            <div className="button-row">
                <button type="submit">{t("Done")}</button>
                <button type="button" className="secondary" onClick={onDone}>{t("Cancel")}</button>
            </div>
        </form>
    );
}
