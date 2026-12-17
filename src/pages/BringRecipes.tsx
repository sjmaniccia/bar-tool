// ===== BringRecipes.tsx =====
// "Bring your recipes": use recipes from your own My recipes book at this location (/recipes/bring).
// For someone who put their recipes in first and started the location after.
//     Opens by itself right after starting a location (?new=1), and any time from Recipes or Setup
//     Every recipe starts ticked; ones already here have a ✓ and are left alone
//     They're copied: yours stay in My recipes, and these belong to the location
// IF it was just started AND there's nothing to bring -> straight to Home
// The copying is in data/placeCopy.ts (planBring) and cloud/places.ts.

import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { alreadyThere } from "../data/placeCopy";
import { ownRecipes } from "../data/examples";
import type { Database } from "../data/types";
import { bringRecipes, myBookData } from "../cloud/places";
import { myRecipesBook, useSession } from "../cloud/session";
import BackButton from "../components/BackButton";
import { toast } from "../feedback";
import { t } from "../language";

export default function BringRecipes() {
    const db = useDb();
    const navigate = useNavigate();
    const place = useSession().place;
    const isNew = useSearchParams()[0].get("new") === "1";
    const [book, setBook] = useState<Database | "loading" | "failed">("loading");
    const [left, setLeft] = useState<Set<string>>(new Set());       // unticked
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let current = true;
        myBookData().then((data) => { if (current) setBook(data); }).catch(() => { if (current) setBook("failed"); });
        return () => { current = false; };
    }, []);

    const bookId = myRecipesBook()?.id ?? "";
    const mine = typeof book === "string" ? [] : ownRecipes(book).sort((a, b) => a.name.localeCompare(b.name));
    const here = new Set(mine.filter((r) => alreadyThere(r, db, bookId) !== null).map((r) => r.id));
    const free = mine.filter((r) => !here.has(r.id));
    const picked = free.filter((r) => !left.has(r.id));

    if (isNew && typeof book !== "string" && mine.length === 0) return <Navigate to="/" replace />;

    function toggle(id: string) {
        const next = new Set(left);
        if (next.has(id)) next.delete(id); else next.add(id);
        setLeft(next);
    }

    function bring() {
        if (typeof book === "string") return;
        setBusy(true);
        bringRecipes(book, picked.map((r) => r.id));
        toast(t(picked.length === 1 ? "{n} recipe added" : "{n} recipes added", { n: picked.length }), { sound: "success" });
        void navigate(isNew ? "/" : "/hub/recipes", { replace: true });
    }

    return (
        <div className="page page-narrow bring">
            {!isNew && <BackButton />}
            <div>
                <h1>{t("Bring your recipes")}</h1>
                <p className="muted">{t("Pick the ones {place} uses. Yours stay in My recipes too.", { place: place?.name ?? "" })}</p>
            </div>

            {book === "loading" && <p className="muted">{t("Getting your recipes…")}</p>}
            {book === "failed" && <p className="muted">{t("Couldn't reach My recipes. Try again when you're online.")}</p>}
            {typeof book !== "string" && mine.length === 0 && <p className="muted">{t("My recipes is empty, so there's nothing to bring yet.")}</p>}

            {mine.length > 0 && (
                <div className="card bring-list">
                    {free.length > 1 && (
                        <button type="button" className="link-button small bring-all" onClick={() => setLeft(picked.length > 0 ? new Set(free.map((r) => r.id)) : new Set())}>
                            {picked.length > 0 ? t("Untick all") : t("Tick all")}
                        </button>
                    )}
                    {mine.map((r) => (
                        <label key={r.id} className="bring-row">
                            <input type="checkbox" checked={here.has(r.id) || !left.has(r.id)} disabled={here.has(r.id)} onChange={() => toggle(r.id)} />
                            <span><strong>{r.name}</strong><span className="muted small">{t(r.type)}</span></span>
                            {here.has(r.id) && <span className="status status-done">{t("✓ here")}</span>}
                        </label>
                    ))}
                </div>
            )}

            <div className="button-row">
                {free.length > 0 && (
                    <button disabled={busy || picked.length === 0} onClick={bring}>
                        {picked.length === 1 ? t("Add {n} recipe", { n: 1 }) : t("Add {n} recipes", { n: picked.length })}
                    </button>
                )}
                {isNew && <Link to="/" replace className="button secondary">{t("Not now")}</Link>}
            </div>
        </div>
    );
}
