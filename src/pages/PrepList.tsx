// ===== PrepList.tsx =====
// Today's prep: what to make before service, and how many batches.
//     FOR each prep recipe with a par
//         type what's on hand -> "Make 1½ batches (12 fl oz)" -> tap to open it full screen at that size
//         tick it done when it's made
// Managers set the pars here too (Set pars), in each recipe's yield unit.

import { useState } from "react";
import { Link } from "react-router";
import { useDb } from "../data/storage";
import { formatFraction } from "../data/utils";
import { unitText } from "../data/lineText";
import { updateRecipe } from "../data/actions";
import { businessDay } from "../data/tonight";
import { prepRecipes, prepRows, prepState, setOnHand, toggleMade } from "../data/prep";
import { timesLabel } from "../data/cook";
import { canEdit } from "../cloud/access";
import { useSession } from "../cloud/session";
import AmountInput from "../components/AmountInput";
import { staffCanSee } from "../data/visibility";
import { PrepArt } from "../components/SectionArt";
import { dateStyle, t } from "../language";

// "1 1/2 cup", or "1 1/2 tazas" in Spanish. Always the recipe's own unit, even for someone who picked
// metric: what's on hand is typed in that unit
const inUnit = (amount: number, unit: string) => formatFraction(amount) + " " + unitText(unit, amount);

export default function PrepList() {
    useDb();    // redraw when recipes change, or another device checks something off
    const session = useSession();
    const manager = canEdit(session.place?.role ?? null);
    const day = businessDay();
    const state = prepState(day);
    const [settingPars, setSettingPars] = useState(false);

    const rows = prepRows(state).filter((r) => manager || staffCanSee(r.recipe));   // staff: only what they can open
    const toMake = rows.filter((r) => r.batches > 0 && !r.done).length;
    const counted = rows.filter((r) => r.onHand !== null).length;
    const dayLabel = new Date(day + "T12:00:00").toLocaleDateString(dateStyle(), { weekday: "long", month: "short", day: "numeric" });

    return (
        <div className="page prep-page">
            <div className="page-header with-art">
                <PrepArt />
                <div>
                    <h1>{t("Prep list")}</h1>
                    <p className="muted small">{dayLabel}
                        {rows.length > 0 && <> · {counted < rows.length ? t("{n} to check", { n: rows.length - counted }) : toMake === 0 ? t("all set") : t("{n} to make", { n: toMake })}</>}
                    </p>
                </div>
                {manager && (
                    <button className={settingPars ? "" : "secondary"} onClick={() => setSettingPars(!settingPars)}>
                        {settingPars ? t("Done") : t("Set pars")}
                    </button>
                )}
            </div>

            {settingPars ? <SetPars /> : rows.length === 0 ? (
                <section className="card empty-state">
                    <p><strong>{t("No pars yet.")}</strong></p>
                    <p className="muted">{manager
                        ? t("Set how much of each prep should be ready for service, and this list works out what to make every day.")
                        : t("A manager sets how much of each prep should be ready. Then this list shows what to make.")}</p>
                    {manager && <button onClick={() => setSettingPars(true)}>{t("Set pars")}</button>}
                </section>
            ) : (
                <>
                    <p className="muted small">{t("Check what's on hand. The list works out how much to make.")}</p>
                    <ul className="card prep-rows">
                        {rows.map((row) => {
                            const unit = row.recipe.yieldUnit;
                            return (
                                <li key={row.recipe.id} className={"prep-row" + (row.done ? " done" : "") + (row.onHand !== null && row.batches === 0 ? " covered" : "")}>
                                    <button className="prep-done" aria-pressed={row.done} aria-label={row.done ? t("Made") : t("Mark made")} onClick={() => toggleMade(day, row.recipe.id)}>
                                        {row.done ? "✓" : ""}
                                    </button>
                                    <div className="prep-what">
                                        <strong>{row.recipe.name}</strong>
                                        <span className="muted small">{t("par {amount}", { amount: inUnit(row.par, unit) })}</span>
                                    </div>
                                    <label className="prep-have">
                                        <span className="muted small">{t("Have")}</span>
                                        <AmountInput value={row.onHand} allowBlank placeholder="?" ariaLabel={t("On hand: {name}", { name: row.recipe.name })}
                                            onSave={(v) => setOnHand(day, row.recipe.id, v)} />
                                        <span className="muted small">{unitText(unit, row.onHand ?? 2)}</span>
                                    </label>
                                    <div className="prep-make">
                                        {row.done ? <span className="muted small">{t("Made")}</span>
                                            : row.batches === 0 ? <span className="muted small">{t("Enough")}</span>
                                            : (
                                                <Link className="prep-cook" to={"/recipes/" + row.recipe.id + "/cook" + (row.batches === 1 ? "" : "?x=" + row.batches)}>
                                                    <span>{t("Make {times}", { times: timesLabel(row.batches) })}</span>
                                                    <span className="small">{inUnit(row.makes, unit)}{row.onHand === null ? " " + t("(not checked)") : ""}</span>
                                                </Link>
                                            )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}
        </div>
    );
}

// Managers: a par for every prep recipe (blank = not on the list)
function SetPars() {
    const recipes = prepRecipes();
    if (recipes.length === 0) {
        return (
            <section className="card empty-state">
                <p className="muted">{t("No prep recipes yet. Make a recipe with the type Prep (syrups, juices, sauces), then give it a par here.")}</p>
                <Link to="/recipes">{t("Recipes")} →</Link>
            </section>
        );
    }
    return (
        <>
            <p className="muted small">{t("How much should be ready when service starts. Leave it blank to keep a recipe off the list.")}</p>
            <ul className="card prep-rows">
                {recipes.map((recipe) => (
                    <li key={recipe.id} className="prep-row pars">
                        <div className="prep-what">
                            <strong>{recipe.name}</strong>
                            <span className="muted small">{t("a batch makes {amount}", { amount: inUnit(recipe.yieldAmount, recipe.yieldUnit) })}</span>
                        </div>
                        <label className="prep-have">
                            <span className="muted small">{t("Par")}</span>
                            <AmountInput value={recipe.prepPar ?? null} allowBlank placeholder="—" ariaLabel={t("Par: {name}", { name: recipe.name })}
                                onSave={(v) => updateRecipe(recipe.id, { prepPar: v === null || v <= 0 ? undefined : v })} />
                            <span className="muted small">{unitText(recipe.yieldUnit, recipe.prepPar ?? 2)}</span>
                        </label>
                    </li>
                ))}
            </ul>
        </>
    );
}
