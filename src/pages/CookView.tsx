// ===== CookView.tsx =====
// A recipe full screen, for making it: big type, the batch size you need,
// tap ingredients off as they go in, one step at a time with timers, and the screen stays on.
//     #/recipes/<id>/cook          one batch
//     #/recipes/<id>/cook?x=1.5    1½ batches (the prep list links like this)
// A recipe with a grid can be shown that way (components/recipe/RecipeGrid.tsx), with the same tapping and timers.
// Replaces the prep binder: prop a tablet on the shelf and cook from it.

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { findById, formatFraction } from "../data/utils";
import { linesFor } from "../data/costing";
import { familyOf } from "../data/units";
import { amountText, measureText } from "../data/lineText";
import { shownDirections } from "../data/measure";
import { measures } from "../measures";
import { cookWords } from "../data/cookWords";
import { staffCanSee } from "../data/visibility";
import { containsLine, recipeAllergens } from "../data/allergens";
import { batchChoices, clock, scaled, stepsOf, timerOf, timesLabel } from "../data/cook";
import { useSession } from "../cloud/session";
import { useKeepAwake } from "../components/useKeepAwake";
import { recipeGrid } from "../data/grid";
import { useRecipeStyle } from "../recipeStyle";
import RecipeGrid, { GridSwitch, stepText } from "../components/recipe/RecipeGrid";
import { t } from "../language";

const GRID_STEP = 1000;        // grid steps are numbered from here, so they never mix with the list's

export default function CookView() {
    const db = useDb();
    const navigate = useNavigate();
    const { recipeId } = useParams();
    const [params, setParams] = useSearchParams();
    const staff = useSession().place?.role === "staff";
    const awake = useKeepAwake();
    const style = useRecipeStyle();

    const asked = Number(params.get("x")) > 0 ? Number(params.get("x")) : 1;
    const [times, setTimes] = useState(asked);
    const [checked, setChecked] = useState<Set<string>>(new Set());
    const [doneSteps, setDoneSteps] = useState<Set<number>>(new Set());
    const [timers, setTimers] = useState<Map<number, number>>(new Map());    // step -> ends at (ms)
    const [, tick] = useState(0);
    const rang = useRef<Set<number>>(new Set());

    // One clock for every running timer; ring once when each reaches zero
    useEffect(() => {
        if (timers.size === 0) return;
        const id = setInterval(() => {
            tick((n) => n + 1);
            for (const [step, endsAt] of timers) {
                if (Date.now() >= endsAt && !rang.current.has(step)) {
                    rang.current.add(step);
                    ring();
                }
            }
        }, 500);
        return () => clearInterval(id);
    }, [timers]);

    const recipe = findById(db.recipes, recipeId ?? null);
    if (recipe === null || (staff && !staffCanSee(recipe))) {
        return (
            <div className="page">
                <h1>{t("Recipe not found")}</h1>
                <Link to="/recipes">← {t("All recipes")}</Link>
            </div>
        );
    }

    const lines = linesFor(recipe.id);
    const grid = recipeGrid(recipe, db);
    const asGrid = style === "grid" && grid !== null;
    const steps = stepsOf(shownDirections(cookWords(recipe, recipe.directions)));
    const allergens = recipeAllergens(recipe.id, db).list;
    const servings = recipe.yieldUnit === "serving";
    const makes = recipe.yieldAmount * times;
    const makesText = recipe.yieldAmount > 0
        ? t("Makes {amount}", { amount: !servings ? measureText(makes, recipe.yieldUnit)
            : t(makes === 1 ? "{n} drink" : recipe.type === "Dish" ? "{n} servings" : "{n} drinks", { n: formatFraction(makes) }) })
        : "";

    // This batch's amount: one batch reads exactly like the recipe; others are rounded to what you can measure (in metric, the ml and g do the rounding)
    const batch = (line: { amount: number; unit: string }) =>
        times === 1 ? line.amount : measures() === "metric" && familyOf(line.unit) !== "count" && line.unit !== "" ? line.amount * times : scaled(line.amount, times, line.unit);

    function close() {
        if (window.history.length > 1) navigate(-1);
        else navigate("/recipes/" + recipe!.id);
    }

    // A new batch size starts the checklist over (the amounts changed)
    function pickTimes(x: number) {
        setTimes(x);
        setChecked(new Set());
        setParams(x === 1 ? {} : { x: String(x) }, { replace: true });
    }

    function toggle<T>(set: Set<T>, value: T): Set<T> {
        const next = new Set(set);
        if (next.has(value)) next.delete(value);
        else next.add(value);
        return next;
    }

    // Start a step's timer, or stop it if it's running
    function timer(step: number, seconds: number) {
        const next = new Map(timers);
        rang.current.delete(step);
        if (next.has(step)) next.delete(step);
        else next.set(step, Date.now() + seconds * 1000);
        setTimers(next);
    }

    // An ingredient's words, the same in the list and the grid
    function wordsFor(line: (typeof lines)[number]) {
        const name = line.ingredientId !== null
            ? findById(db.ingredients, line.ingredientId)?.name
            : findById(db.recipes, line.subRecipeId)?.name;
        const amount = line.amount > 0 ? amountText({ ...line, amount: batch(line) }) : "";
        return { amount, what: (name ? cookWords(recipe!, name) : t("house prep")) + (line.note ? (amount ? ", " : " ") + cookWords(recipe!, line.note) : "") };
    }

    // A step's timer button, if it has a time in it
    function timerButton(id: number, text: string) {
        const seconds = timerOf(text);
        if (seconds === null) return null;
        const endsAt = timers.get(id);
        const left = endsAt === undefined ? null : Math.max(0, (endsAt - Date.now()) / 1000);
        return (
            <button className={"cook-timer" + (left === 0 ? " ringing" : left !== null ? " running" : "")} onClick={() => timer(id, seconds)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2 M9 2h6" /></svg>
                {left === null ? clock(seconds) : left === 0 ? t("Done!") : clock(left)}
            </button>
        );
    }

    // The step to look at: the first one not done
    const current = steps.findIndex((_, i) => !doneSteps.has(i));

    return (
        <div className={"cook" + (staff ? " house-locked" : "")}>
            <header className="cook-top">
                <button className="icon-circle cook-close" aria-label={t("Close")} title={t("Close")} onClick={close}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12 M18 6L6 18" /></svg>
                </button>
                <div className="cook-title">
                    <h1>{recipe.name}</h1>
                    <p className="muted">
                        {makesText}
                        {(recipe.glass || recipe.garnish) && <> · {[cookWords(recipe, recipe.glass), cookWords(recipe, recipe.garnish)].filter(Boolean).join(", ")}</>}
                    </p>
                </div>
                <span className={"cook-awake" + (awake === "on" ? " on" : "")} title={awake === "on" ? t("The screen won't go to sleep") : t("This device may still dim the screen")}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4" /></svg>
                    <span className="cook-awake-words">{awake === "on" ? t("Screen stays on") : awake === "trying" ? "…" : t("Screen may dim")}</span>
                </span>
            </header>

            {recipe.yieldAmount > 0 && (
                <div className="segmented cook-times" role="group" aria-label={t("Batch size")}>
                    {batchChoices(asked).map((x) => (
                        <button key={x} className={x === times ? "on" : ""} onClick={() => pickTimes(x)}>{timesLabel(x)}</button>
                    ))}
                </div>
            )}

            <GridSwitch grid={grid} />

            {asGrid && (
                <section>
                    <RecipeGrid big grid={grid}
                        ingredient={(id) => {
                            const { amount, what } = wordsFor(lines.find((l) => l.id === id)!);
                            const on = checked.has(id);
                            return (
                                <button className={"grid-tap" + (on ? " on" : "")} aria-pressed={on} onClick={() => setChecked(toggle(checked, id))}>
                                    <strong>{amount}</strong> {what}
                                </button>
                            );
                        }}
                        step={(s) => {
                            // The grid's steps are cut finer than the list's, so they're kept track of apart
                            const id = GRID_STEP + s, done = doneSteps.has(id), text = stepText(shownDirections(grid.steps[s]));
                            return (
                                <>
                                    <button className={"grid-tap" + (done ? " on" : "")} aria-pressed={done} onClick={() => setDoneSteps(toggle(doneSteps, id))}>{text}</button>
                                    {timerButton(id, text)}
                                </>
                            );
                        }} />
                    {allergens.length > 0 && <p className="allergen-line">{containsLine(allergens)}</p>}
                </section>
            )}

            {!asGrid && <div className="cook-body">
                <section>
                    <h2 className="section-label">{t("Ingredients")}</h2>
                    <ul className="cook-list">
                        {lines.map((line) => {
                            const { amount, what } = wordsFor(line);
                            const on = checked.has(line.id);
                            return (
                                <li key={line.id}>
                                    <button className={"cook-line" + (on ? " on" : "")} aria-pressed={on} onClick={() => setChecked(toggle(checked, line.id))}>
                                        <span className="cook-check" aria-hidden="true">{on ? "✓" : ""}</span>
                                        <span className="cook-amount">{amount}</span>
                                        <span className="cook-name">{what}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {allergens.length > 0 && <p className="allergen-line">{containsLine(allergens)}</p>}
                </section>

                <section>
                    <h2 className="section-label">{t("Steps")}</h2>
                    {steps.length === 0 && <p className="muted">{t("No directions yet.")}</p>}
                    <ol className="cook-steps">
                        {steps.map((step, i) => {
                            const done = doneSteps.has(i);
                            return (
                                <li key={i} className={"cook-step" + (done ? " done" : "") + (i === current ? " current" : "")}>
                                    <button className="cook-step-number" aria-label={t(done ? "Step {n} done" : "Mark step {n} done", { n: i + 1 })}
                                        onClick={() => setDoneSteps(toggle(doneSteps, i))}>
                                        {done ? "✓" : i + 1}
                                    </button>
                                    <p onClick={() => setDoneSteps(toggle(doneSteps, i))}>{step}</p>
                                    {timerButton(i, step)}
                                </li>
                            );
                        })}
                    </ol>
                </section>
            </div>}
        </div>
    );
}

// Buzz and beep when a timer is up (whatever the device can do)
function ring() {
    try {
        navigator.vibrate?.([300, 150, 300]);
    } catch {
        // no vibration
    }
    try {
        const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audio = new Audio();
        for (const [start, freq] of [[0, 880], [0.35, 880], [0.7, 1175]] as const) {
            const tone = audio.createOscillator();
            const volume = audio.createGain();
            tone.frequency.value = freq;
            volume.gain.setValueAtTime(0.25, audio.currentTime + start);
            volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + start + 0.3);
            tone.connect(volume).connect(audio.destination);
            tone.start(audio.currentTime + start);
            tone.stop(audio.currentTime + start + 0.3);
        }
    } catch {
        // no sound
    }
}
