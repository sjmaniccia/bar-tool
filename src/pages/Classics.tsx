// ===== Classics.tsx =====
// A library of classic cocktail specs to start from.
//     Search or filter by style; a grid of small tiles (3 across on a phone)
//     Tap one: its full spec in a sheet, with "Add to my recipes" (costed with your
//     own products, ready to tweak); a ✓ on the tile = already in your recipes
//     "Add all in this list" for a bar setting up from scratch

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { addClassic, CLASSIC_STYLES, CLASSICS, hasRecipeNamed, type Classic, type ClassicStyle } from "../data/classics";
import { MiniGrid, MiniTile } from "../components/MiniGrid";
import Sheet from "../components/Sheet";

const STYLE_TINTS: Record<string, string> = {
    "Spirit-forward": TINTS[1], "Sour": TINTS[2], "Highball": TINTS[6], "Tiki": TINTS[5],
    "Sparkling": TINTS[3], "Brunch & after dinner": TINTS[4]
};
import { useSession } from "../cloud/session";
import { canEdit } from "../cloud/access";
import { TINTS } from "../data/tints";
import { measureText } from "../data/lineText";
import { t } from "../language";
import Presence from "../components/Presence";

export default function Classics() {
    useDb();   // redraw after adding, so "In your recipes" updates
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [style, setStyle] = useState<ClassicStyle | "all">("all");
    const [open, setOpen] = useState<Classic | null>(null);
    const editable = canEdit(useSession().place?.role ?? null);   // staff can read, not add

    // A classic shows IF it's in the chosen style AND its name or an ingredient matches the search
    const words = search.trim().toLowerCase();
    const shown = CLASSICS.filter((c) =>
        (style === "all" || c.style === style)
        && (words === "" || c.name.toLowerCase().includes(words) || c.build.some(([, , name]) => name.toLowerCase().includes(words))));

    function addAll() {
        const missing = shown.filter((c) => !hasRecipeNamed(c.name));
        if (missing.length === 0) return;
        if (!confirm(t("Add {n} classics to your recipes?", { n: missing.length }))) return;
        for (const classic of missing) addClassic(classic);
    }

    return (
        <div className="page tile-page">
            <Link to="/training" className="back">← {t("Training")}</Link>
            <div className="page-header plain">
                <div>
                    <h1>{t("Classics library")}</h1>
                    <p className="muted">{t("{n} classic specs. Add one and it's costed with your products, ready to make your own.", { n: CLASSICS.length })}</p>
                </div>
            </div>

            <div className="training-controls">
                <input type="search" placeholder={t("Search by name or ingredient (e.g. gin)")} aria-label={t("Search classics")}
                    value={search} onChange={(e) => setSearch(e.target.value)} />
                <div className="tab-row compact" role="tablist">
                    {(["all", ...CLASSIC_STYLES] as const).map((s) => (
                        <button key={s} role="tab" aria-selected={style === s} className={"tab" + (style === s ? " active" : "")}
                            onClick={() => setStyle(s)}>{s === "all" ? t("All") : t(s)}</button>
                    ))}
                </div>
            </div>

            <MiniGrid>
                {shown.map((classic) => (
                    <MiniTile key={classic.name} name={classic.name} tint={STYLE_TINTS[classic.style]} meta={t(classic.style)}
                        badge={hasRecipeNamed(classic.name) ? t("✓ yours") : undefined} onClick={() => setOpen(classic)} />
                ))}
            </MiniGrid>
            <Presence>
                {open && (
                    <Sheet title={open.name} onClose={() => setOpen(null)}>
                        <ClassicCard classic={open} editable={editable} onAdd={() => navigate("/recipes/" + addClassic(open))} />
                    </Sheet>
                )}
            </Presence>
            {shown.length === 0 && <p className="muted">{t("No classics match.")}</p>}
            {shown.length > 1 && editable && (
                <div className="button-row">
                    <button className="secondary" onClick={addAll}>{t("Add all {n} shown to my recipes", { n: shown.length })}</button>
                </div>
            )}
        </div>
    );
}

function ClassicCard({ classic, editable, onAdd }: { classic: Classic; editable: boolean; onAdd: () => void }) {
    const have = hasRecipeNamed(classic.name);
    return (
        <article className="classic classic-sheet">
            <span className="tag">{t(classic.style)}</span>
            <p className="muted small">{classic.description}</p>
            <ul className="spec-build">
                {classic.build.map(([amount, unit, name], i) => (
                    <li key={i}><span className="spec-amount">{measureText(amount, unit)}</span> {name}</li>
                ))}
            </ul>
            <div className="spec-meta small">
                <span><span className="field-label">{t("Glass")}</span> {classic.glass}</span>
                <span><span className="field-label">{t("Garnish")}</span> {classic.garnish}</span>
            </div>
            <p className="small">{classic.directions}</p>
            {editable && <div className="button-row">
                <button className={have ? "secondary" : ""} onClick={onAdd}>{have ? t("Add another copy") : t("Add to my recipes")}</button>
                {have && <span className="status status-done">{t("In your recipes")}</span>}
            </div>}
        </article>
    );
}
