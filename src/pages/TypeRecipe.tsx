// ===== TypeRecipe.tsx =====
// "Type one in" for someone using Agave in Spanish. (In English, "Type one in" opens the usual form.)
//
//     1. TYPE    the whole recipe in one box, however they'd say it. It's kept on the phone as
//                they type, so it can be written in the walk-in and read once there's signal
//     2. READ    the server reads it as Spanish and gives back the recipe in English, with the
//                cook's own words beside it (supabase/functions/scan-recipes)
//     3. CHECK   the same card scanning uses, in their own words; a pencil fixes a line
//     4. SAVE    the English is the recipe (costing, search, training); the Spanish is kept with it
// No signal, at the limit, or just prefer the form? "Use the form instead" is always there.

import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { readFixes } from "../cloud/readWords";
import { currentSession, useSession } from "../cloud/session";
import { limitReached, readTypedRecipe } from "../cloud/scan";
import { useRecipesOnly } from "../data/place";
import { blankLine, DraftCard } from "../components/recipe/DraftCard";
import { buildRecipeDrafts, saveRecipeDrafts, type RecipeDraft, type RecipeDraftLine } from "../data/recipeScan";
import { createRecipe } from "../data/actions";
import { keepTyping, savedTyping } from "../data/typed";
import { celebrate, toast } from "../feedback";
import { t } from "../language";

const LONGEST = 6000;       // the server's limit too (recipe-scan.ts MAX_TYPED)

export default function TypeRecipe() {
    const db = useDb();
    const navigate = useNavigate();
    const session = useSession();
    const recipesOnly = useRecipesOnly();
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;
    const [text, setText] = useState(() => savedTyping(placeId ?? ""));
    const [drafts, setDrafts] = useState<RecipeDraft[] | null>(null);     // null = still typing
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const online = useOnline();
    const ingredientOptions = useMemo(() => [...db.ingredients].sort((a, b) => a.name.localeCompare(b.name)), [db.ingredients]);

    // The demo has no server to read it, and staff can't add to a location's recipes
    if (!placeId || session.place?.role === "staff") return <Navigate to="/recipes" replace />;

    function type(value: string) {
        setText(value);
        setError("");
        keepTyping(placeId!, value);
    }

    async function read() {
        setBusy(true);
        setError("");
        const reply = await readTypedRecipe(placeId!, text.trim());
        setBusy(false);
        // The server's own messages are in English, so say it here: out of pages, or try again
        if (!reply.ok) {
            return setError(limitReached(reply.usage, "recipe")
                ? t("This location is out of recipe pages for now. Use the form, or try again later.")
                : t("Couldn't read it just now. What you typed is safe here."));
        }
        // A name is the one thing a recipe can't go without: open that box if there wasn't one
        const found = buildRecipeDrafts(reply.recipes, 1, recipesOnly, true)
            .map((d) => (d.name === "Untitled recipe" ? { ...d, name: "", open: -1 } : d));
        if (found.length === 0) return setError(t("Couldn't find a recipe in that. Add the ingredients and try again."));
        setDrafts(found);
        window.scrollTo(0, 0);
    }

    function change(key: string, changes: Partial<RecipeDraft>) {
        setDrafts((current) => current!.map((d) => (d.key === key ? { ...d, ...changes } : d)));
    }

    function changeLine(key: string, index: number, changes: Partial<RecipeDraftLine>) {
        setDrafts((current) => current!.map((d) => (d.key === key ? { ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...changes } : l)) } : d)));
    }

    // Fixes made while checking are put in English first (cloud/readWords.ts)
    async function save() {
        setBusy(true);
        const ready: RecipeDraft[] = [];
        for (const d of drafts!) ready.push(await readFixes({ ...d, name: d.name.trim() }));
        setBusy(false);
        if (currentSession().place?.id !== placeId) return;         // opened another location meanwhile
        const ids = saveRecipeDrafts(ready);
        keepTyping(placeId!, "");
        celebrate("small");
        toast(t("Recipe saved"), { sound: "success" });
        navigate(ids.length === 1 ? "/recipes/" + ids[0] : "/recipes", { replace: true });
    }

    function useForm() {
        navigate("/recipes/" + createRecipe("New recipe") + "?edit=1", { replace: true });
    }

    // ===== Checking =====
    if (drafts !== null) {
        const unnamed = drafts.some((d) => d.name.trim() === "");
        return (
            <div className="page page-narrow type-recipe">
                <h1>{t("Is this right?")}</h1>
                <p className="muted">{t("Tap the pencil to fix anything. Nothing is saved until you say so.")}</p>
                {drafts.map((d) => (
                    <DraftCard key={d.key} draft={d} recipesOnly={recipesOnly} ingredientOptions={ingredientOptions}
                        onChange={(changes) => change(d.key, changes)}
                        onLine={(i, changes) => changeLine(d.key, i, changes)}
                        onRemoveLine={(i) => change(d.key, { lines: d.lines.filter((_, j) => j !== i), open: null })}
                        onAddLine={() => change(d.key, { lines: [...d.lines, blankLine()], open: d.lines.length })} />
                ))}
                {unnamed && <p className="warn small">{t("Give it a name to save it.")}</p>}
                <div className="button-row">
                    <button onClick={() => void save()} disabled={unnamed || busy}>{busy ? t("Saving…") : t("Save recipe")}</button>
                    <button className="secondary" disabled={busy} onClick={() => setDrafts(null)}>{t("Back to what I typed")}</button>
                </div>
            </div>
        );
    }

    // ===== Typing =====
    return (
        <div className="page page-narrow type-recipe">
            <h1>{t("Type your recipe")}</h1>
            <p className="muted">{t("Write it the way you'd say it. Agave sorts out the ingredients, amounts and steps.")}</p>
            <textarea className="type-box" rows={12} maxLength={LONGEST} value={text} autoFocus aria-label={t("Type your recipe")}
                placeholder={t("Salsa verde: 2 lb tomatillos, 3 cloves garlic, a bunch of cilantro, salt to taste. Boil the tomatillos 10 minutes, then blend it all.")}
                onChange={(e) => type(e.target.value)} />
            {error && <p className="error" role="alert">{error}</p>}
            {!online && <p className="muted small">{t("No signal. Keep typing: it's saved on this phone, and you can read it in when you're back online.")}</p>}
            <div className="button-row">
                <button onClick={() => void read()} disabled={busy || !online || text.trim() === ""}>{busy ? t("Reading it…") : t("Next")}</button>
                <button className="link-button" onClick={useForm} disabled={busy}>{t("Use the form instead")}</button>
            </div>
            <p className="muted small">{t("What you type goes to Agave's server and to Claude (Anthropic) to be read.")}</p>
        </div>
    );
}

// Is there a connection right now? Updates the moment it changes
function useOnline(): boolean {
    const [online, setOnline] = useState(() => navigator.onLine);
    useEffect(() => {
        const update = () => setOnline(navigator.onLine);
        window.addEventListener("online", update);
        window.addEventListener("offline", update);
        return () => {
            window.removeEventListener("online", update);
            window.removeEventListener("offline", update);
        };
    }, []);
    return online;
}
