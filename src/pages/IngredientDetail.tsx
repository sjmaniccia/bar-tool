// ===== IngredientDetail.tsx =====
// One ingredient:
//     sources       every product you can buy for it and every prep that makes it,
//                   with its cost; pick the house choice here
//     don't cost    for water and ice: recipes count it as $0
//     conversions   e.g. 1 each (lime) = 1 fl oz of juice, for units that can't convert on their own
//     used in       the recipes that call for it

import PageTop from "../components/PageTop";
import type { Ingredient } from "../data/types";
import { currentPrice } from "../data/prices";
import { ALLERGENS, ingredientAllergens, setAllergens, type Allergen } from "../data/allergens";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useDb } from "../data/storage";
import {
    addConversion, deleteIngredient, ingredientCost, recipesUsingIngredient, removeConversion,
    setHouseSource, setNoCost, updateIngredient
} from "../data/library";
import { houseSource, knownCostPerUnit, productOf, sourceKey, sourceName, sourceUnit, sourcesFor } from "../data/costing";
import { PURCHASE_UNITS, displayUnitFor } from "../data/units";
import { atLeast, findById, formatAmount, formatMoney, parseAmount } from "../data/utils";
import TextInput from "../components/TextInput";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { unitLabel } from "../data/lineText";

export default function IngredientDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { ingredientId } = useParams();
    const ingredient = findById(db.ingredients, ingredientId ?? null);

    if (ingredient === null) {
        return (
            <div className="page">
                <h1>{t("Ingredient not found")}</h1>
                <Link to="/ingredients">← {t("Ingredients")}</Link>
            </div>
        );
    }

    const sources = sourcesFor(ingredient.id);
    const house = houseSource(ingredient);
    const best = ingredientCost(ingredient);
    const usedIn = recipesUsingIngredient(ingredient.id);
    const conversions = db.ingredientConversions.filter((c) => c.ingredientId === ingredient.id);
    // Show every source's cost in the same unit so they can be compared
    const compareUnit = best?.unit ?? (sources[0] ? displayUnitFor(sourceUnit(sources[0])) : "");

    function remove() {
        if (!confirm(t("Delete {name}?", { name: ingredient!.name }))) return;
        if (deleteIngredient(ingredient!.id)) navigate("/ingredients");
        else alert(t("A recipe or a register add-on uses {name}. Change that first.", { name: ingredient!.name }));
    }

    return (
        <div className="page">
            <Link to="/ingredients" className="back">← {t("Ingredients")}</Link>
            <PageTop back={null} title={ingredient.name}
                sub={
                    <div className="tags">
                        {ingredient.noCost ? <span className="tag">{t("not costed")}</span>
                            : best && <span className="tag house">{formatMoney(best.cost)} / {unitLabel(best.unit)}</span>}
                        <span className="tag">{t(sources.length === 1 ? "1 source" : "{n} sources", { n: sources.length })}</span>
                    </div>
                }
                more={<button className="danger" onClick={remove}>{t("Delete")}</button>} />

            <section className="card">
                <h2>{t("Name")}</h2>
                <TextInput value={ingredient.name} required onSave={(name) => updateIngredient(ingredient.id, { name })} />
                <p className="muted small">{t("Renaming changes it in every recipe that uses it.")}</p>
            </section>

            <section className="card">
                <label className="switch-row bare">
                    <span><strong>{t("Don't cost this")}</strong>
                        <span className="muted small">{t("For free things like water and ice. Every recipe counts it as $0 and stops asking for a price.")}</span>
                    </span>
                    <input type="checkbox" role="switch" className="switch" checked={ingredient.noCost === true} aria-label={t("Don't cost this")}
                        onChange={(e) => setNoCost(ingredient.id, e.target.checked)} />
                </label>
            </section>

            <AllergenPicker ingredient={ingredient} />

            <section className="card table-card">
                <h2>{t("Where it comes from")}</h2>
                {sources.length === 0 ? (
                    <p className="card-pad muted">
                        <Phrase text={t("Nothing yet. Open a product on [Products] and set \"Counts as ingredient\" to {name}, or have a prep recipe make it.", { name: ingredient.name })} links={["/products"]} />
                    </p>
                ) : (
                    <div className="table-scroll">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>{t("House")}</th>
                                    <th>{t("Source")}</th>
                                    <th className="num">{t("Cost")} / {unitLabel(compareUnit)}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {/* No house choice: recipes use the cheapest source */}
                                <tr>
                                    <td><input type="radio" name="house" aria-label={t("No house choice")} checked={house === null}
                                        onChange={() => setHouseSource(ingredient.id, "")} /></td>
                                    <td className="muted">{t("No house choice, use the cheapest")}</td>
                                    <td></td>
                                </tr>
                                {sources.map((source) => {
                                    const cost = knownCostPerUnit(source, compareUnit, ingredient.id);
                                    const key = sourceKey(source);
                                    const product = source.kind === "unit" ? productOf(source.unit) : null;
                                    return (
                                        <tr key={key}>
                                            <td><input type="radio" name="house" aria-label={t("House: {name}", { name: sourceName(source) })}
                                                checked={house !== null && sourceKey(house) === key}
                                                onChange={() => setHouseSource(ingredient.id, key)} /></td>
                                            <td>
                                                {source.kind === "unit"
                                                    ? <Link to={"/products/" + product?.id}>{sourceName(source)}</Link>
                                                    : <Link to={"/recipes/" + source.recipe.id}>{sourceName(source)}</Link>}
                                                {best && !best.isHouse && sourceKey(best.source) === key && <span className="tag">{t("cheapest")}</span>}
                                            </td>
                                            <td className="num">{cost !== null ? atLeast(cost.cost, cost.complete)
                                                : <span className="muted">{t(source.kind === "unit" && currentPrice(source.unit.id) <= 0 ? "no price yet" : "can't convert")}</span>}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <div className="card-grid">
                <section className="card">
                    <h2>{t("Conversions")}</h2>
                    <p className="muted small">
                        {t("For units that can't convert on their own. A recipe says \"1 fl oz lime juice\" but you buy limes by the each? Add 1 each = 1 fl oz.")}
                    </p>
                    {conversions.length > 0 && (
                        <ul className="plain-list">
                            {conversions.map((c) => (
                                <li key={c.id}>
                                    {formatAmount(c.fromAmount)} {c.fromUnit} = {formatAmount(c.toAmount)} {c.toUnit}
                                    <button className="link-button" onClick={() => removeConversion(c.id)}>{t("remove")}</button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <ConversionForm ingredientId={ingredient.id} />
                </section>

                <section className="card">
                    <h2>{t("Used in")}</h2>
                    {usedIn.length === 0 ? <p className="muted">{t("No recipes use it yet.")}</p> : (
                        <ul className="plain-list">
                            {usedIn.map((r) => <li key={r.id}><Link to={"/recipes/" + r.id}>{r.name}</Link> <span className="tag">{t(r.type)}</span></li>)}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
}


// Add "1 each = 0.25 lb"
function ConversionForm({ ingredientId }: { ingredientId: string }) {
    const [form, setForm] = useState({ fromAmount: "1", fromUnit: "each", toAmount: "", toUnit: "fl oz" });
    const [error, setError] = useState("");

    // CHECK both amounts are numbers above 0 and the units differ, then add it
    function submit(event: FormEvent) {
        event.preventDefault();
        const from = parseAmount(form.fromAmount);
        const to = parseAmount(form.toAmount);
        if (isNaN(from) || from <= 0 || isNaN(to) || to <= 0) return setError(t("Enter both amounts, like 1 = 0.25."));
        if (form.fromUnit === form.toUnit) return setError(t("Pick two different units."));
        addConversion(ingredientId, from, form.fromUnit, to, form.toUnit);
        setForm({ ...form, toAmount: "" });
        setError("");
    }

    return (
        <form className="add-line" onSubmit={submit}>
            <input className="qty-input" value={form.fromAmount} aria-label={t("From amount")} onChange={(e) => setForm({ ...form, fromAmount: e.target.value })} />
            <select value={form.fromUnit} aria-label={t("From unit")} onChange={(e) => setForm({ ...form, fromUnit: e.target.value })}>
                {PURCHASE_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
            </select>
            <span>=</span>
            <input className="qty-input" value={form.toAmount} placeholder="0.25" aria-label={t("To amount")} onChange={(e) => setForm({ ...form, toAmount: e.target.value })} />
            <select value={form.toUnit} aria-label={t("To unit")} onChange={(e) => setForm({ ...form, toUnit: e.target.value })}>
                {PURCHASE_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
            </select>
            <button type="submit" className="secondary">{t("Add")}</button>
            {error && <p className="error">{error}</p>}
        </form>
    );
}


// What's in it that someone might be allergic to. Until a manager confirms, it's a guess
// from the name; every recipe using it shows the same list (data/allergens.ts).
function AllergenPicker({ ingredient }: { ingredient: Ingredient }) {
    const { list, guessed } = ingredientAllergens(ingredient);
    function toggle(a: string) {
        setAllergens(ingredient.id, list.includes(a as Allergen) ? list.filter((x) => x !== a) : [...list, a]);
    }
    return (
        <section className="card">
            <h2>{t("Allergens")}</h2>
            <div className="chip-row">
                {ALLERGENS.map((a) => (
                    <button key={a} type="button" className={"pick-chip small-chip" + (list.includes(a) ? " on" : "")} aria-pressed={list.includes(a)} onClick={() => toggle(a)}>{t(a)}</button>
                ))}
            </div>
            {guessed ? (
                <p className="muted small allergen-note">
                    {t(list.length > 0 ? "Guessed from the name." : "Nothing guessed from the name.") + " "}
                    <button className="link-button small" onClick={() => setAllergens(ingredient.id, list)}>{t(list.length > 0 ? "Confirm" : "Confirm: none")}</button>
                </p>
            ) : (
                <p className="muted small allergen-note">{t("Confirmed. Staff see this on every recipe that uses it.")}</p>
            )}
        </section>
    );
}
