// ===== Classics.tsx =====
// Classics: a menu every location starts with, at /menus/classics. It looks and opens like any other
// menu, but its drinks aren't the location's recipes until someone adds them, so "All recipes" and
// the costs only ever hold what they really make.
//     Search or filter by style; one line per drink
//     Tap one: its full spec in a sheet, with "Add to my recipes" (costed with your own
//     products, ready to tweak). One you already have has a ✓ and opens your own version
//     "Add all in this list" for a bar setting up from scratch
// Staff don't see it until a manager switches it on (data/place.ts classicsForStaff).

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { addClassic, CLASSIC_STYLES, CLASSICS, type Classic, type ClassicStyle } from "../data/classics";
import { classicsForStaff, setClassicsForStaff, useRecipesOnly } from "../data/place";
import { visibleRecipes } from "../data/visibility";
import { measureText } from "../data/lineText";
import { TINTS } from "../data/tints";
import { useSession } from "../cloud/session";
import { canEdit } from "../cloud/access";
import Presence from "../components/Presence";
import Sheet from "../components/Sheet";
import StaffSwitch from "../components/StaffSwitch";
import { smoothly } from "../smooth";
import { t } from "../language";

const STYLE_TINTS: Record<string, string> = {
    "Spirit-forward": TINTS[1], "Sour": TINTS[2], "Highball": TINTS[6], "Tiki": TINTS[5],
    "Sparkling": TINTS[3], "Brunch & after dinner": TINTS[4]
};

export default function Classics() {
    const db = useDb();
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [style, setStyle] = useState<ClassicStyle | "all">("all");
    const [open, setOpen] = useState<Classic | null>(null);
    const editable = canEdit(useSession().place?.role ?? null);   // staff can read, not add
    const book = useRecipesOnly();          // a recipe book has no staff
    const shared = classicsForStaff(db);

    if (!editable && !shared) {
        return (
            <div className="page">
                <h1>{t("Menu not found")}</h1>
                <Link to="/menus">← {t("Menus")}</Link>
            </div>
        );
    }

    // Which ones they already have, by name
    const yours = new Map(visibleRecipes(db, !editable).map((r) => [r.name.toLowerCase(), r.id]));
    const mine = (c: Classic) => yours.get(c.name.toLowerCase());

    // A classic shows IF it's in the chosen style AND its name or an ingredient matches the search
    const words = search.trim().toLowerCase();
    const shown = CLASSICS.filter((c) =>
        (style === "all" || c.style === style)
        && (words === "" || c.name.toLowerCase().includes(words) || c.build.some(([, , name]) => name.toLowerCase().includes(words))));
    const missing = shown.filter((c) => mine(c) === undefined);

    function addAll() {
        if (!confirm(t("Add {n} classics to your recipes?", { n: missing.length }))) return;
        smoothly(() => { for (const classic of missing) addClassic(classic); });
    }

    return (
        <div className="page menu-page">
            <Link to="/menus" className="back">← {t("Menus")}</Link>
            <div>
                <h1>{t("Classics")}</h1>
                <p className="muted classics-note">{editable
                    ? t("{n} drinks to start from. They aren't in your recipes until you add them.", { n: CLASSICS.length })
                    : t("{n} classic drinks, good to know anywhere.", { n: CLASSICS.length })}</p>
            </div>
            {editable && !book && <StaffSwitch on={shared} onChange={setClassicsForStaff} />}

            <div className="training-controls">
                <input type="search" placeholder={t("Search by name or ingredient (e.g. gin)")} aria-label={t("Search classics")}
                    value={search} onChange={(e) => setSearch(e.target.value)} />
                <div className="tab-row compact" role="tablist">
                    {(["all", ...CLASSIC_STYLES] as const).map((s) => (
                        <button key={s} role="tab" aria-selected={style === s} className={"tab" + (style === s ? " active" : "")}
                            onClick={() => smoothly(() => setStyle(s))}>{s === "all" ? t("All") : t(s)}</button>
                    ))}
                </div>
            </div>

            {shown.length === 0 ? <p className="muted">{t("No classics match.")}</p> : (
                <ul className="card menu-lines">
                    {shown.map((classic) => {
                        const id = mine(classic);
                        const inside = (
                            <>
                                <span className="menu-line-thumb" style={{ background: STYLE_TINTS[classic.style] }} aria-hidden="true">{classic.name.charAt(0)}</span>
                                <span className="menu-list-name">
                                    <strong>{classic.name}</strong>
                                    <span className="muted small">{t(classic.style)}</span>
                                </span>
                                {id !== undefined && <span className="status status-done">{t("✓ yours")}</span>}
                                <span className="chevron" aria-hidden="true">›</span>
                            </>
                        );
                        return (
                            <li key={classic.name} className="menu-line">
                                {id !== undefined
                                    ? <Link to={"/recipes/" + id} className="menu-line-row menu-list-row">{inside}</Link>
                                    : <button type="button" className="menu-line-row menu-list-row" onClick={() => setOpen(classic)}>{inside}</button>}
                            </li>
                        );
                    })}
                </ul>
            )}
            {missing.length > 1 && editable && (
                <div className="button-row">
                    <button className="secondary" onClick={addAll}>{t("Add all {n} shown to my recipes", { n: missing.length })}</button>
                </div>
            )}
            <Presence>
                {open && (
                    <Sheet title={open.name} onClose={() => setOpen(null)}>
                        <ClassicCard classic={open} onAdd={editable ? () => navigate("/recipes/" + addClassic(open)) : null} />
                    </Sheet>
                )}
            </Presence>
        </div>
    );
}

// onAdd: null = only reading (staff)
function ClassicCard({ classic, onAdd }: { classic: Classic; onAdd: (() => void) | null }) {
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
            {onAdd && <button onClick={onAdd}>{t("Add to my recipes")}</button>}
        </article>
    );
}
