// ===== GridMaker.tsx =====
// "Make a grid" for a recipe the drink rules can't sort (mostly food), for whoever can edit it.
//
//     1. ASK     Claude sorts the steps (one recipe page from the allowance)
//     2. CHECK   the app turns down anything that doesn't add up (data/foodGrid.ts), and points
//                out ingredients to look at twice
//     3. LOOK    the person looks it over, and taps a step to change what goes in it
//     4. SAVE    only now does anyone else see it
// If the recipe changes later, the grid goes away and the list is back until someone makes a new one.

import { useState } from "react";
import { limitReached, sortSteps } from "../../cloud/scan";
import { currentSession, useSession } from "../../cloud/session";
import { updateRecipe } from "../../data/actions";
import { linesFor } from "../../data/costing";
import { cantSort, checkSteps, foodLines, lineRef, lookTwice, looseEnds, moveLine, moveResult, stepsFrom, type CantSort } from "../../data/foodGrid";
import { recipeGrid, type GridLine } from "../../data/grid";
import { lineText } from "../../data/lineText";
import { db as data, useDb } from "../../data/storage";
import type { GridStep, Recipe } from "../../data/types";
import { toast } from "../../feedback";
import { t } from "../../language";
import { setRecipeStyle } from "../../recipeStyle";
import { useOnline } from "../../useOnline";
import Sheet from "../Sheet";
import RecipeGrid, { stepText } from "./RecipeGrid";
import Presence, { Fold } from "../Presence";

const WHY: Record<CantSort, string> = {
    few: "A grid needs at least 2 ingredients.",
    directions: "Add directions first, then make a grid.",
    twice: "An ingredient is listed twice. Add a note to each, like \"for the pan\", and try again.",
    split: "An ingredient goes in at more than one step, so this reads best as a list.",
    long: "This recipe is too long for a grid."
};

// The button. Nothing in the demo (no server), or when the recipe already has a grid from the drink rules
export default function GridMaker({ recipe }: { recipe: Recipe }) {
    const db = useDb();
    const session = useSession();
    const online = useOnline();
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [steps, setSteps] = useState<GridStep[] | null>(null);       // being checked
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;
    const lines = foodLines(recipe, db);
    const shown = recipeGrid(recipe, db);
    const saved = recipe.grid !== undefined && lines !== null && checkSteps(lines, recipe.directions, recipe.grid).ok;
    if (placeId === null || lines === null || lines.length === 0 || (shown !== null && !saved)) return null;

    async function make() {
        const cant = cantSort(lines!, recipe.directions);
        if (cant !== null) return setMessage(t(WHY[cant]));
        setBusy(true);
        setMessage("");
        // The lines as they're written here, in the same order as `lines`
        const ingredients = linesFor(recipe.id).map((line, i) => lineText({ amount: line.amount > 0 ? line.amount : null, unit: line.unit, countWord: line.countWord, note: line.note }, lines![i].name));
        const directions = recipe.directions;
        const reply = await sortSteps(placeId!, ingredients, directions).catch(() => null);
        setBusy(false);
        if (currentSession().place?.id !== placeId) return;          // opened another location meanwhile
        if (reply && !reply.ok && reply.declined) return setMessage(reply.error);
        if (reply === null || !reply.ok) return setMessage((reply && limitReached(reply.usage, "recipe")) || t("Couldn't make the grid right now. Try again in a minute."));
        // Someone may have changed the recipe while we waited
        const now = data.recipes.find((r) => r.id === recipe.id);
        const nowLines = now ? foodLines(now, data) : null;
        if (!now || nowLines === null || now.directions !== directions || JSON.stringify(nowLines) !== JSON.stringify(lines)) return setMessage(t("The recipe changed while the grid was being made. Try again."));
        if (reply.split) return setMessage(t(WHY.split));
        const sorted = stepsFrom(reply.steps, nowLines);
        // Steps that don't match the directions can't be fixed by hand, so don't show them
        const words = checkSteps(nowLines, directions, sorted);
        if (!words.ok && words.why === "not the same words as the directions") return setMessage(t("These directions couldn't be sorted safely, so this one stays a list."));
        setSteps(sorted);
    }

    return (
        <div className="grid-maker no-print">
            {saved
                ? <button type="button" className="link-button small" onClick={() => setSteps(recipe.grid!)}>{t("Fix the grid")}</button>
                : <button type="button" className="link-button small" disabled={busy || !online} onClick={make}>{busy ? t("Sorting the steps…") : online ? t("Make a grid") : t("Make a grid (needs a signal)")}</button>}
            {message && <p className="small muted" role="status">{message}</p>}
            <Presence>
                {steps !== null && (
                    <GridCheck recipe={recipe} lines={lines} start={steps} onClose={() => setSteps(null)} />
                )}
            </Presence>
        </div>
    );
}

// Look it over, fix it, save it
function GridCheck({ recipe, lines, start, onClose }: { recipe: Recipe; lines: GridLine[]; start: GridStep[]; onClose: () => void }) {
    const [steps, setSteps] = useState(start);
    const [open, setOpen] = useState<number | null>(null);       // the step being changed
    const result = checkSteps(lines, recipe.directions, steps);
    const loose = looseEnds(lines, steps);
    const doubts = lookTwice(lines, steps);
    const nameOf = (ref: string) => lines.find((l) => lineRef(l, lines) === ref)?.name ?? ref;

    function save() {
        updateRecipe(recipe.id, { grid: steps });
        setRecipeStyle("grid");
        toast(t("Grid added"), { sub: t("Save the recipe so everyone can use it."), sound: "tick" });
        onClose();
    }

    function remove() {
        updateRecipe(recipe.id, { grid: undefined });
        toast(t("Grid removed"));
        onClose();
    }

    return (
        <Sheet title={t("Check the grid")} onClose={onClose}>
            <div className="grid-check">
                <p className="muted small">{t("Does each step have the right ingredients? Tap a step below to fix it.")}</p>
                {result.ok && (
                    <RecipeGrid grid={result.grid} step={(s) => stepText(result.grid.steps[s])} ingredient={(id) => lines.find((l) => l.id === id)!.name} />
                )}
                {(doubts.length > 0 || !result.ok) && (
                    <ul className="warn-box grid-doubts" role="status">
                        {loose.refs.map((ref) => <li key={"r" + ref}>{t("{name} isn't in any step yet.", { name: nameOf(ref) })}</li>)}
                        {loose.steps.map((s) => <li key={"s" + s}>{t("What step {n} makes isn't used yet. Tick it in a later step.", { n: s + 1 })}</li>)}
                        {doubts.map((d) => <li key={"d" + d.ref}>{t("Look twice at {name}: step {n} mentions it.", { name: nameOf(d.ref), n: d.step + 1 })}</li>)}
                        {!result.ok && loose.refs.length === 0 && loose.steps.length === 0 && <li>{t("The steps don't add up yet. Tap one to fix it.")}</li>}
                    </ul>
                )}
                <ol className="grid-steps">
                    {steps.map((step, s) => {
                        const earlier = steps.slice(0, s).map((_, i) => i).filter((i) => steps[i].uses.length > 0 || steps[i].takes.length > 0);
                        return (
                            <li key={s}>
                                <button type="button" className="grid-step-row" aria-expanded={open === s} onClick={() => setOpen(open === s ? null : s)}>
                                    <strong>{s + 1}</strong>
                                    <span>
                                        {stepText(step.text)}
                                        <span className="muted small">{[...step.uses.map(nameOf), ...step.takes.filter((i) => earlier.includes(i)).map((i) => t("what step {n} made", { n: i + 1 }))].join(", ") || t("nothing goes in")}</span>
                                    </span>
                                </button>
                                <Fold open={open === s}>
                                    <div className="grid-picks">
                                        {earlier.map((i) => (
                                            <label key={"t" + i} className="check-row">
                                                <input type="checkbox" checked={step.takes.includes(i)} onChange={() => setSteps(moveResult(steps, s, i))} />
                                                <span>{t("What step {n} made", { n: i + 1 })} <span className="muted small">({stepText(steps[i].text)})</span></span>
                                            </label>
                                        ))}
                                        {lines.map((line) => {
                                            const ref = lineRef(line, lines);
                                            return (
                                                <label key={line.id} className="check-row">
                                                    <input type="checkbox" checked={step.uses.includes(ref)} onChange={() => setSteps(moveLine(steps, s, ref))} />
                                                    <span>{line.name}{line.note ? ", " + line.note : ""}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </Fold>
                            </li>
                        );
                    })}
                </ol>
                <div className="button-row">
                    <button type="button" disabled={!result.ok} onClick={save}>{doubts.length > 0 ? t("I looked twice, save it") : t("It's right, save it")}</button>
                    {recipe.grid && <button type="button" className="danger" onClick={remove}>{t("Remove the grid")}</button>}
                </div>
            </div>
        </Sheet>
    );
}
