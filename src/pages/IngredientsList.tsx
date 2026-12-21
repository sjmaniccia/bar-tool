// ===== IngredientsList.tsx =====
// Every ingredient recipes can ask for, with where it comes from and what it costs.
//     house  = the source you chose (a product you buy, or a recipe you make)
//     no house choice = the cheapest source is used, marked "cheapest"

import PageTop from "../components/PageTop";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSession } from "../cloud/session";
import { useDb } from "../data/storage";
import { createIngredient, ingredientCost, recipesUsingIngredient } from "../data/library";
import { sourceName, sourcesFor } from "../data/costing";
import { atLeast } from "../data/utils";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { unitLabel } from "../data/lineText";
import { toCheck } from "../data/allergens";

export default function IngredientsList() {
    const db = useDb();
    const demo = useSession().mode === "local";       // sample data is only for the demo
    const navigate = useNavigate();
    const [search, setSearch] = useState("");

    const unchecked = toCheck(db).length;
    const rows = db.ingredients
        .filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name));

    function newIngredient() {
        navigate("/ingredients/" + createIngredient(t("New ingredient")));
    }

    return (
        <div className="page">
            <PageTop title={t("Ingredients")} sub={db.ingredients.length === 0 && t("What recipes ask for, and which product or prep fills it.")}
                add={{ label: t("New ingredient"), onClick: newIngredient }} />

            {unchecked > 0 && (
                <Link to="/ingredients/allergens" className="card allergen-banner">
                    <strong>{t(unchecked === 1 ? "1 ingredient not checked for allergens" : "{n} ingredients not checked for allergens", { n: unchecked })}</strong>
                    <span className="small">{t("Check them")} ›</span>
                </Link>
            )}

            <div className="toolbar">
                <input type="search" placeholder={t("Search ingredients…")} aria-label={t("Search ingredients")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>

            {rows.length === 0 ? (
                <section className="card empty">
                    {db.ingredients.length === 0
                        ? (demo ? <Phrase text="No ingredients yet. They're added as you write recipes, or load sample data from the [Dashboard]." links={["/dashboard"]} /> : t("No ingredients yet. They're added as you write recipes."))
                        : t("No ingredients match that search.")}
                </section>
            ) : (
                <div className="card table-card">
                    <div className="table-scroll">
                        <table className="table stack">
                            <thead>
                                <tr>
                                    <th>{t("Ingredient")}</th>
                                    <th>{t("Comes from")}</th>
                                    <th className="num">{t("Cost")}</th>
                                    <th className="num hide-phone">{t("Sources")}</th>
                                    <th className="num hide-phone">{t("Used in")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((ingredient) => {
                                    const cost = ingredientCost(ingredient);
                                    const sources = sourcesFor(ingredient.id).length;
                                    const used = recipesUsingIngredient(ingredient.id).length;
                                    return (
                                        <tr key={ingredient.id} className="clickable" onClick={() => navigate("/ingredients/" + ingredient.id)}>
                                            <td><Link to={"/ingredients/" + ingredient.id} onClick={(e) => e.stopPropagation()}>{ingredient.name}</Link></td>
                                            <td className="small">
                                                {ingredient.noCost ? <span className="tag">{t("not costed")}</span>
                                                    : cost === null
                                                    ? <span className="tag warn-tag">{t(sources > 0 ? "no price yet" : "no source yet")}</span>
                                                    : <>{sourceName(cost.source)} <span className={"tag" + (cost.isHouse ? " house" : "")}>{t(cost.isHouse ? "house" : "cheapest")}</span></>}
                                            </td>
                                            <td data-label={t("Cost")} className="num">{ingredient.noCost ? "$0" : cost === null ? "—" : atLeast(cost.cost, cost.complete) + " / " + unitLabel(cost.unit)}</td>
                                            <td className="num hide-phone">{sources}</td>
                                            <td className="num hide-phone">{used === 0 ? "—" : t(used === 1 ? "1 recipe" : "{n} recipes", { n: used })}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
