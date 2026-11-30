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
import { updateRecipe } from "../data/actions";
import { businessDay } from "../data/tonight";
import { loadPrep, prepRecipes, prepRows, savePrep, type PrepState } from "../data/prep";
import { timesLabel } from "../data/cook";
import { canEdit } from "../cloud/access";
import { useSession } from "../cloud/session";
import AmountInput from "../components/AmountInput";
import { staffCanSee } from "../data/visibility";

export default function PrepList() {
    useDb();    // redraw when recipes change
    const session = useSession();
    const placeId = session.bar?.id ?? "local";
    const manager = canEdit(session.bar?.role ?? null);
    const day = businessDay();
    const [state, setState] = useState<PrepState>(() => loadPrep(placeId, day));
    const [settingPars, setSettingPars] = useState(false);

    function change(next: PrepState) {
        setState(next);
        savePrep(placeId, next);
    }
    function setOnHand(recipeId: string, amount: number | null) {
        const onHand = { ...state.onHand };
        if (amount === null) delete onHand[recipeId];
        else onHand[recipeId] = amount;
        change({ ...state, onHand });
    }
    function toggleDone(recipeId: string) {
        const done = state.done.includes(recipeId) ? state.done.filter((id) => id !== recipeId) : [...state.done, recipeId];
        change({ ...state, done });
    }

    const rows = prepRows(state).filter((r) => manager || staffCanSee(r.recipe));   // staff: only what they can open
    const toMake = rows.filter((r) => r.batches > 0 && !r.done).length;
    const counted = rows.filter((r) => r.onHand !== null).length;
    const dayLabel = new Date(day + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

    return (
        <div className="page prep-page">
            <div className="page-header">
                <div>
                    <h1>Prep list</h1>
                    <p className="muted small">{dayLabel}
                        {rows.length > 0 && <> · {counted < rows.length ? (rows.length - counted) + " to check" : toMake === 0 ? "all set" : toMake + " to make"}</>}
                    </p>
                </div>
                {manager && (
                    <button className={settingPars ? "" : "secondary"} onClick={() => setSettingPars(!settingPars)}>
                        {settingPars ? "Done" : "Set pars"}
                    </button>
                )}
            </div>

            {settingPars ? <SetPars /> : rows.length === 0 ? (
                <section className="card empty-state">
                    <p><strong>No pars yet.</strong></p>
                    <p className="muted">{manager
                        ? "Set how much of each prep should be ready for service, and this list works out what to make every day."
                        : "A manager sets how much of each prep should be ready. Then this list shows what to make."}</p>
                    {manager && <button onClick={() => setSettingPars(true)}>Set pars</button>}
                </section>
            ) : (
                <>
                    <p className="muted small">Check what's on hand. The list works out how much to make.</p>
                    <ul className="card prep-rows">
                        {rows.map((row) => {
                            const unit = row.recipe.yieldUnit;
                            return (
                                <li key={row.recipe.id} className={"prep-row" + (row.done ? " done" : "") + (row.onHand !== null && row.batches === 0 ? " covered" : "")}>
                                    <button className="prep-done" aria-pressed={row.done} aria-label={row.done ? "Made" : "Mark made"} onClick={() => toggleDone(row.recipe.id)}>
                                        {row.done ? "✓" : ""}
                                    </button>
                                    <div className="prep-what">
                                        <strong>{row.recipe.name}</strong>
                                        <span className="muted small">par {formatFraction(row.par)} {unit}</span>
                                    </div>
                                    <label className="prep-have">
                                        <span className="muted small">Have</span>
                                        <AmountInput value={row.onHand} allowBlank placeholder="?" ariaLabel={"On hand: " + row.recipe.name}
                                            onSave={(v) => setOnHand(row.recipe.id, v)} />
                                        <span className="muted small">{unit}</span>
                                    </label>
                                    <div className="prep-make">
                                        {row.done ? <span className="muted small">Made</span>
                                            : row.batches === 0 ? <span className="muted small">Enough</span>
                                            : (
                                                <Link className="prep-cook" to={"/recipes/" + row.recipe.id + "/cook" + (row.batches === 1 ? "" : "?x=" + row.batches)}>
                                                    <span>Make {timesLabel(row.batches)}</span>
                                                    <span className="small">{formatFraction(row.makes)} {unit}{row.onHand === null ? " (not checked)" : ""}</span>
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
                <p className="muted">No prep recipes yet. Make a recipe with the type Prep (syrups, juices, sauces), then give it a par here.</p>
                <Link to="/recipes">Recipes →</Link>
            </section>
        );
    }
    return (
        <>
            <p className="muted small">How much should be ready when service starts. Leave it blank to keep a recipe off the list.</p>
            <ul className="card prep-rows">
                {recipes.map((recipe) => (
                    <li key={recipe.id} className="prep-row pars">
                        <div className="prep-what">
                            <strong>{recipe.name}</strong>
                            <span className="muted small">a batch makes {formatFraction(recipe.yieldAmount)} {recipe.yieldUnit}</span>
                        </div>
                        <label className="prep-have">
                            <span className="muted small">Par</span>
                            <AmountInput value={recipe.prepPar ?? null} allowBlank placeholder="—" ariaLabel={"Par: " + recipe.name}
                                onSave={(v) => updateRecipe(recipe.id, { prepPar: v === null || v <= 0 ? undefined : v })} />
                            <span className="muted small">{recipe.yieldUnit}</span>
                        </label>
                    </li>
                ))}
            </ul>
        </>
    );
}
