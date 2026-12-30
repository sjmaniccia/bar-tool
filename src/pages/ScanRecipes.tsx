// ===== ScanRecipes.tsx =====
// Digitize a bar's recipe book: photograph the pages, check what Claude read, save.
//
//     1. PHOTOS   up to 30 pages at a time (one recipe or a whole spec sheet per page)
//     2. READ     each page is read on its own, two at a time, so recipes show up as
//                 pages finish and one bad photo doesn't stop the rest (it can be retried)
//     3. CHECK    every recipe as one compact card that reads like the recipe itself:
//                 picture, name, serves, each ingredient line ("2 onions, chopped"), directions.
//                 A small pencil opens just that line (or the recipe's details) to fix it.
//                 Tags on a line:
//                     "unit?"    a number with no unit ("2 onions"): tap to open the line,
//                                pick a unit or keep "count", then Done
//                     "check"    a close name or a product's name: make sure it's right (costing places)
//                     "new"      a new ingredient, made when saved (costing places)
//                 recipes the location already has start un-ticked
//                 a "Just recipes" place sees no ingredient matching, prices or glassware
//     4. SAVE     the ticked recipes (prep recipes first, so cocktails can use them),
//                 then their pictures are kept (Supabase Storage) and added one by one
//     ON FREE    30 pages a month (supabase/free-scans.sql). Out of them -> Try Pro, or type it in
//     5. NEXT     IF nobody else is in the location yet -> invite them right there
//                 ELSE on to the recipes

import PageTop from "../components/PageTop";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { usePlan } from "../cloud/plan";
import { limitReached, MAX_RECIPE_PAGES, scanRecipePage, scanUsage, shrinkPhoto, type ScanUsage } from "../cloud/scan";
import { changeRecipePhoto, cropPhoto } from "../cloud/photos";
import { celebrate, playSound, toast } from "../feedback";
import {
    buildRecipeDrafts, newIngredientNames, saveRecipeDrafts, savingOrder,
    type RecipeDraft, type RecipeDraftLine
} from "../data/recipeScan";
import { useRecipesOnly } from "../data/place";
import { findById } from "../data/utils";
import { ownRecipes } from "../data/examples";
import InviteCard from "../components/InviteCard";
import { useTeamSize } from "../components/useTeam";
import { ProInline } from "../components/Pro";
import PhotoPicker from "../components/PhotoPicker";
import { blankLine, DraftCard } from "../components/recipe/DraftCard";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { plainError } from "../cloud/plainErrors";

const AT_ONCE = 2;

type PageStatus = "waiting" | "reading" | "done" | "failed";

interface PageState {
    file: File;
    status: PageStatus;
    message: string;          // the error, or "2 recipes"
}

export default function ScanRecipes() {
    const db = useDb();
    const session = useSession();
    const free = !usePlan().isPro;
    const [files, setFiles] = useState<File[]>([]);
    const [pages, setPages] = useState<PageState[]>([]);
    const [drafts, setDrafts] = useState<RecipeDraft[]>([]);
    const [error, setError] = useState("");
    const [usage, setUsage] = useState<ScanUsage | null>(null);
    const [saved, setSaved] = useState<string[] | null>(null);
    const [saving, setSaving] = useState("");     // "Saving pictures 2 of 5…" while saving
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;
    const recipesOnly = useRecipesOnly();
    const teamSize = useTeamSize(placeId, placeId !== null && !recipesOnly);

    useEffect(() => {
        if (!placeId) return;
        let current = true;
        void scanUsage(placeId, "recipe").then((u) => { if (current) setUsage(u); });
        return () => { current = false; };
    }, [placeId]);

    const ingredientOptions = useMemo(
        () => [...db.ingredients].sort((a, b) => a.name.localeCompare(b.name)),
        [db.ingredients]
    );

    if (!placeId) {
        return (
            <div className="page">
                <h1>{t("Scan recipes")}</h1>
                <section className="card card-pad-all">
                    <p>{t("Sign in to scan recipes. The photos are read on Agave's server, which the demo doesn't use.")}</p>
                    <p className="muted small"><Phrase text="You can still [add recipes by hand] or start from the [classics library]." links={["/recipes", "/menus/classics"]} /></p>
                </section>
            </div>
        );
    }
    const atLimit = limitReached(usage, "recipe");
    // Out of Free's pages for the month: the message, and the way to more
    const outOfFree = free && usage !== null && usage.month >= usage.monthlyLimit;
    const limitText = outOfFree ? t("This location has used its {n} free recipe pages for this month. Get more with Agave Pro, or type recipes in by hand.", { n: usage.monthlyLimit }) : atLimit;
    const reading = pages.some((p) => p.status === "waiting" || p.status === "reading");

    // Read the given pages, AT_ONCE at a time; each page's recipes appear as soon as it's done
    async function readPages(indexes: number[], list: PageState[]) {
        let next = 0;
        let declined = "";       // they said Not now: stop here instead of asking again for every page
        const setPage = (i: number, change: Partial<PageState>) =>
            setPages((current) => current.map((p, j) => (j === i ? { ...p, ...change } : p)));
        async function worker() {
            while (next < indexes.length) {
                const i = indexes[next++];
                if (declined) {
                    setPage(i, { status: "failed", message: declined });
                    continue;
                }
                setPage(i, { status: "reading", message: "" });
                try {
                    const photo = await shrinkPhoto(list[i].file);
                    if (declined) {
                        setPage(i, { status: "failed", message: declined });
                        continue;
                    }
                    const reply = await scanRecipePage(placeId!, photo);
                    if (reply.usage) setUsage(reply.usage);
                    if (!reply.ok) {
                        if (reply.declined) declined = reply.error;
                        setPage(i, { status: "failed", message: reply.error });
                        continue;
                    }
                    const found = buildRecipeDrafts(reply.recipes, i + 1, recipesOnly);
                    // Cut each recipe's picture out of the full-size photo (sharper than what was sent)
                    for (let k = 0; k < found.length; k++) {
                        const box = reply.recipes[k].photoBox;
                        if (!box) continue;
                        try {
                            const blob = await cropPhoto(list[i].file, box);
                            found[k] = { ...found[k], photoBlob: blob, photo: URL.createObjectURL(blob) };
                        } catch { /* no picture then */ }
                    }
                    setDrafts((current) => [...current.filter((d) => d.page !== i + 1), ...found].sort((a, b) => a.page - b.page));
                    const count = t(found.length === 1 ? "{n} recipe" : "{n} recipes", { n: found.length });
                    setPage(i, { status: "done", message: reply.warnings.length > 0 ? count + ". " + reply.warnings.join(" ") : count });
                    playSound("tick");
                } catch (e) {
                    setPage(i, { status: "failed", message: plainError(e instanceof Error ? e.message : String(e)) });
                }
            }
        }
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, indexes.length) }, worker));
    }

    function start() {
        const list = files.map((file) => ({ file, status: "waiting" as PageStatus, message: "" }));
        setPages(list);
        setDrafts([]);
        setSaved(null);
        void readPages(list.map((_, i) => i), list);
    }

    function retryFailed() {
        const failed = pages.map((p, i) => (p.status === "failed" ? i : -1)).filter((i) => i >= 0);
        void readPages(failed, pages);
    }

    function setDraft(key: string, change: Partial<RecipeDraft>) {
        setDrafts((current) => current.map((d) => (d.key === key ? { ...d, ...change } : d)));
    }

    function setLine(key: string, index: number, change: Partial<RecipeDraftLine>) {
        setDrafts((current) => current.map((d) => (d.key === key
            ? { ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...change } : l)) }
            : d)));
    }

    // Save the recipes right away, THEN add their pictures one at a time
    //     The recipes are safe from the first moment: leaving the page, losing the signal or
    //     opening another location can only cost a picture (changeRecipePhoto checks each one)
    async function save() {
        const ready = savingOrder(drafts);
        // Until a picture is uploaded, its address only works on this screen, so it isn't saved
        const ids = saveRecipeDrafts(ready.map((d) => (d.photoBlob ? { ...d, photo: "" } : d)));
        const pictures = ready.flatMap((d, i) => (d.photoBlob ? [{ id: ids[i], blob: d.photoBlob }] : []));
        let photoProblem = "";
        for (let i = 0; i < pictures.length; i++) {
            setSaving(t("Saving pictures {n} of {total}…", { n: i + 1, total: pictures.length }));
            const problem = await changeRecipePhoto(placeId, pictures[i].id, pictures[i].blob);
            if (problem) photoProblem = problem.error;
            if (problem?.switched) break;
        }
        setSaving("");
        setSaved(ids);
        setDrafts([]);
        setPages([]);
        setFiles([]);
        celebrate("big");
        toast(t(ids.length === 1 ? "1 recipe added" : "{n} recipes added", { n: ids.length }), { sub: photoProblem ? t("Some pictures weren't kept: {why}", { why: plainError(photoProblem) }) : t("Your recipe book is going digital.") });
    }

    function startOver() {
        if (drafts.length > 0 && !confirm(t("Start over? The recipes read so far won't be saved."))) return;
        setPages([]);
        setDrafts([]);
        setFiles([]);
        setSaved(null);
    }

    // ===== After saving =====
    if (saved !== null) {
        const mine = ownRecipes(db).length;
        const alone = !recipesOnly && teamSize === 1;
        return (
            <div className="page">
                <h1>{t(saved.length === 1 ? "Saved 1 recipe" : "Saved {n} recipes", { n: saved.length })}</h1>
                <section className="card card-pad-all">
                    <ul className="plain-list">
                        {saved.map((id) => {
                            const r = findById(db.recipes, id);
                            return r && <li key={id}><Link to={"/recipes/" + id}>{r.name}</Link>{!recipesOnly && <span className="muted small"> {t(r.type)}</span>}</li>;
                        })}
                    </ul>
                    {!recipesOnly && (
                        <p className="muted small">
                            <Phrase text="New ingredients have no cost until they're linked to a product or a prep recipe. Set them up on the [Ingredients] page, and recipe costs fill in." links={["/ingredients"]} />
                        </p>
                    )}
                    <div className="button-row">
                        <Link className={alone ? "button secondary" : "button"} to="/recipes">{t("All recipes")}</Link>
                        <button className="secondary" onClick={() => setSaved(null)}>{t("Scan more pages")}</button>
                    </div>
                </section>
                {alone && (
                    <section className="card step-card">
                        <div className="step-kicker">{t("Next step · {time}", { time: t("1 minute") })}</div>
                        <h2 className="step-title">{t(mine === 1 ? "Get your {n} recipe on everyone's phone" : "Get your {n} recipes on everyone's phone", { n: mine })}</h2>
                        <p className="step-body">{t("Specs, prep and quizzes on their phones. Never your costs.")}</p>
                        <InviteCard compact />
                    </section>
                )}
            </div>
        );
    }

    // ===== Choosing photos =====
    if (pages.length === 0) {
        return (
            <div className="page">
                <PageTop back={{ to: "/recipes", label: "All recipes" }} title={t("Scan recipes")} sub={t("Photograph each page of your recipe book or spec sheets. Several recipes on one page is fine.")} />
                <section className="card scan-card">
                    <PhotoPicker files={files} onChange={setFiles} onReject={setError} max={MAX_RECIPE_PAGES} />
                    {(error || limitText) && <p className="error" role="alert">{error || limitText}</p>}
                    <div className="button-row">
                        <button disabled={files.length === 0 || atLimit !== null} onClick={start}>
                            {files.length === 0 ? t("Read pages") : t(files.length === 1 ? "Read 1 page" : "Read {n} pages", { n: files.length })}
                        </button>
                        {usage && (
                            <span className="muted small scan-usage">
                                {free ? t("{month} of {monthly} free recipe pages used this month", { month: usage.month, monthly: usage.monthlyLimit }) : t("{month} of {monthly} recipe pages used this month · {today} of {daily} today", { month: usage.month, monthly: usage.monthlyLimit, today: usage.today, daily: usage.dailyLimit })}
                            </span>
                        )}
                    </div>
                </section>
                {outOfFree && <ProInline feature="recipes" />}
                <p className="muted small">
                    {t("The photos go to Agave's server and to Anthropic, the company that makes Claude, to be read, then they're thrown away. Nothing is saved until you press Save. Pictures on the pages are cut out and kept with the recipes.")}
                </p>
            </div>
        );
    }

    // ===== Reading and checking =====
    const chosen = drafts.filter((d) => d.include);
    const newNames = newIngredientNames(drafts);
    const done = pages.filter((p) => p.status === "done").length;
    const failed = pages.filter((p) => p.status === "failed").length;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1>{t("Check the recipes")}</h1>
                    <p className="muted">
                        {reading ? t("Reading page {n} of {total}… recipes show up as each page finishes.", { n: Math.min(done + failed + 1, pages.length), total: pages.length }) : t("Read {n} of {total} pages.", { n: done, total: pages.length })}
                    </p>
                </div>
                <div className="button-row">
                    <button className="secondary" onClick={startOver}>{t("Start over")}</button>
                    <button onClick={() => void save()} disabled={reading || chosen.length === 0 || saving !== ""}>{saving || t(chosen.length === 1 ? "Save 1 recipe" : "Save {n} recipes", { n: chosen.length })}</button>
                </div>
            </div>

            <section className="card scan-pages">
                {pages.map((p, i) => (
                    <div key={i} className={"scan-page " + p.status}>
                        <strong>{t("Page {n}", { n: i + 1 })}</strong>
                        <span className="small">{p.status === "waiting" ? t("waiting") : p.status === "reading" ? t("reading…") : p.message}</span>
                    </div>
                ))}
                {!reading && failed > 0 && <button className="secondary" onClick={retryFailed}>{t(failed === 1 ? "Try the failed page again" : "Try the {n} failed pages again", { n: failed })}</button>}
            </section>
            {!reading && failed > 0 && outOfFree && <ProInline feature="recipes" />}

            {!recipesOnly && newNames.length > 0 && (
                <section className="card card-pad-all scan-fill">
                    <div>
                        <strong>{t(newNames.length === 1 ? "1 new ingredient will be added." : "{n} new ingredients will be added.", { n: newNames.length })}</strong>
                        <span className="muted small"> {newNames.join(", ")}. {t("Tap a line's pencil to pick one you already have.")}</span>
                    </div>
                </section>
            )}

            {drafts.map((d) => (
                <DraftCard key={d.key} draft={d} recipesOnly={recipesOnly} ingredientOptions={ingredientOptions}
                    onChange={(change) => setDraft(d.key, change)}
                    onLine={(i, change) => setLine(d.key, i, change)}
                    onRemoveLine={(i) => setDraft(d.key, { lines: d.lines.filter((_, j) => j !== i), open: null })}
                    onAddLine={() => setDraft(d.key, { lines: [...d.lines, blankLine()], open: d.lines.length })} />
            ))}

            {!reading && drafts.length === 0 && (
                <section className="card card-pad-all"><p className="muted">{t("No recipes were found on these pages.")}</p></section>
            )}
        </div>
    );
}
