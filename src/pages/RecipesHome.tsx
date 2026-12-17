// ===== RecipesHome.tsx =====
// What the Recipes tab opens: the recipes themselves, up front.
//
//     ┌ Recipes ─────────────── Gimlet ┐   the header box: drink names in menu-board type
//     │ 8 drinks and dishes · 3 preps  │
//     └────────────────────────────────┘
//                         (🔍) (📷) (+)     search is just the magnifying glass until it's tapped
//     Opened most     [G] [P] [O] [E] →     the ones you open most (data/opened.ts)
//     Cocktails · 8           See all ›     a shelf per kind, sideways
//     Preps · 3               See all ›
//     Needs a look                          (managers) over the cost target, or missing a price
//     Menus  Prep list  Events  …           the rest of the section, small
//
// Typing in search swaps all of that for the matches.

import { startNewRecipe } from "../cloud/newRecipe";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import HeaderBox from "../components/HeaderBox";
import { ArtRecipes } from "../components/HeaderArt";
import { MiniGrid, MiniTile } from "../components/MiniGrid";
import { useDb } from "../data/storage";
import { myRecipesBook, useSession } from "../cloud/session";
import { useRecipesOnly } from "../data/place";
import { stillExample } from "../data/examples";
import { searchMatch, visibleRecipes } from "../data/visibility";
import { summarize } from "../data/costing";
import { mostOpened } from "../data/opened";
import { TYPE_TINTS } from "../data/tints";
import { formatMoney, formatPercent } from "../data/utils";
import type { Recipe, RecipeType } from "../data/types";
import { t } from "../language";
import { SCAN_ICON } from "../components/LineIcon";

const KINDS: { type: RecipeType; label: string }[] = [
    { type: "Cocktail", label: "Cocktails" },
    { type: "Dish", label: "Dishes" },
    { type: "Beer", label: "Beer" },
    { type: "Prep", label: "Preps" }
];

const ICON = {
    search: "M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14 M16 16l4.5 4.5",
    warn: "M12 4l9 16H3z M12 10v4 M12 17v.01"
};

function Ic({ d, size = 18 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d} />
        </svg>
    );
}

const clean = (name: string) => name.replace(/\s*\(Example\)$/, "");

export default function RecipesHome() {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const staff = session.place?.role === "staff";
    const book = useRecipesOnly();
    const placeId = session.place?.id ?? "local";
    const [searching, setSearching] = useState(false);
    const [search, setSearch] = useState("");

    const recipes = visibleRecipes(db, staff, false);
    const served = recipes.filter((r) => r.type !== "Prep");
    // The header's count: theirs, not the examples (unless that's all there is)
    const mine = recipes.filter((r) => !stillExample(r));
    const counted = mine.length > 0 ? mine : recipes;
    const servedCount = counted.filter((r) => r.type !== "Prep").length;
    const preps = counted.length - servedCount;
    const tile = (r: Recipe) => (
        <MiniTile key={r.id} name={r.name} photo={r.photo || undefined} tint={TYPE_TINTS[r.type]} to={"/recipes/" + r.id}
            meta={!staff && r.menuPrice !== null ? formatMoney(r.menuPrice) : t(r.type)} />
    );

    // Opened most; until a few have been opened, the ones on the menu
    const opened = mostOpened(placeId, 8).map((id) => recipes.find((r) => r.id === id)).filter((r): r is Recipe => r !== undefined);
    const onMenu = new Set(db.menuItems.map((m) => m.recipeId));
    const favorites = opened.length >= 2 ? opened : served.filter((r) => onMenu.has(r.id)).slice(0, 8);

    // Managers: what's over the cost target or missing a price
    const needs = staff ? [] : recipes.flatMap((r) => {
        const s = summarize(r);
        if (s.loops) return [{ recipe: r, text: t("Uses itself, so it can't be costed") }];
        if (s.missing.length > 0) return [{ recipe: r, text: t("No price yet for {what}", { what: s.missing.slice(0, 2).join(", ") }) }];
        if (r.menuPrice !== null && s.ingredientRatio !== null && s.ingredientRatio > s.targetCost + 0.05) {
            return [{ recipe: r, text: "Costs " + formatPercent(s.ingredientRatio) + " · " + formatMoney(Math.ceil(s.suggestedPrice)) + " would fix it" }];
        }
        return [];
    }).slice(0, 4);

    const more = staff
        ? [{ to: "/menus", label: "Menus" }, { to: "/prep", label: "Prep list" }, { to: "/training", label: "Training" }]
        : [{ to: "/menus", label: "Menus" }, { to: "/prep", label: "Prep list" }, { to: "/events", label: "Events" }, { to: "/ingredients", label: "Ingredients" }, { to: "/training", label: "Training" }];

    const matches = search ? recipes.filter((r) => searchMatch(db, r, search) !== null) : [];

    function newRecipe() {
        navigate(startNewRecipe());
    }

    return (
        <div className="page recipes-home">
            <HeaderBox heading compact title={t("Recipes")}
                lines={[{ icon: "glass", text: t(servedCount === 1 ? "{n} drink or dish" : "{n} drinks and dishes", { n: servedCount }) + (preps > 0 ? " · " + t(preps === 1 ? "{n} prep" : "{n} preps", { n: preps }) : "") }]}
                art={<ArtRecipes />} />

            <div className="list-tools">
                {searching || search ? (
                    <label className="search-box">
                        <Ic d={ICON.search} />
                        <input type="search" aria-label={t("Search recipes")} autoFocus value={search}
                            onChange={(e) => setSearch(e.target.value)} onBlur={() => { if (!search) setSearching(false); }} />
                    </label>
                ) : (
                    <button className="icon-circle" aria-label={t("Search recipes")} title={t("Search")} onClick={() => setSearching(true)}><Ic d={ICON.search} /></button>
                )}
                {!(searching || search) && <span className="list-tools-gap" />}
                {!staff && <Link className="icon-circle" to="/recipes/scan" aria-label={t("Scan recipes")} title={t("Scan recipes")}><Ic d={SCAN_ICON} /></Link>}
                {!staff && <button className="icon-circle new-circle solid" aria-label={t("New recipe")} title={t("New recipe")} onClick={newRecipe}>+</button>}
            </div>

            {search ? (
                matches.length > 0
                    ? <MiniGrid>{matches.map(tile)}</MiniGrid>
                    : <p className="muted">{t("Nothing called “{search}”. Try an ingredient, like “lime”.", { search })}</p>
            ) : (
                <>
                    {favorites.length > 0 && (
                        <Shelf title={opened.length >= 2 ? t("Opened most") : t("On the menu")}>{favorites.map(tile)}</Shelf>
                    )}
                    {KINDS.map(({ type, label }) => {
                        const these = recipes.filter((r) => r.type === type);
                        if (these.length === 0) return null;
                        return (
                            <Shelf key={type} title={t(label)} count={these.length} all={"/recipes?type=" + type}>
                                {these.slice(0, 10).map(tile)}
                            </Shelf>
                        );
                    })}
                    {recipes.length === 0 && (
                        <p className="muted">{t("No recipes yet. Scan a recipe book, or tap + to write one.")}</p>
                    )}

                    {needs.length > 0 && (
                        <section className="needs-list" aria-label={t("Needs a look")}>
                            <span className="section-label">{t("Needs a look")}</span>
                            {needs.map(({ recipe, text }) => (
                                <Link key={recipe.id} to={"/recipes/" + recipe.id} className="needs-row warn">
                                    <Ic d={ICON.warn} size={22} />
                                    <span><strong>{clean(recipe.name)}</strong><span>{text}</span></span>
                                </Link>
                            ))}
                        </section>
                    )}

                    <nav className="recipes-more" aria-label={t("Also in Recipes")}>
                        <span className="section-label">{t("Also in Recipes")}</span>
                        <div className="spec-chips">
                            {more.map((m) => <Link key={m.to} to={m.to} className="pill-link">{t(m.label)}</Link>)}
                            <Link to="/recipes" className="pill-link">{t("All recipes")}</Link>
                            {!staff && !book && myRecipesBook() && <Link to="/recipes/bring" className="pill-link">{t("Bring from My recipes")}</Link>}
                        </div>
                    </nav>
                </>
            )}
        </div>
    );
}

// A row of tiles that scrolls sideways, with how many there are and a way to see them all
function Shelf({ title, count, all, children }: { title: string; count?: number; all?: string; children: React.ReactNode }) {
    return (
        <section className="shelf" aria-label={title}>
            <div className="shelf-head">
                <span className="section-label">{title}{count !== undefined && <span className="shelf-count"> · {count}</span>}</span>
                {all && <Link to={all} className="shelf-all">{t("See all")} ›</Link>}
            </div>
            <div className="shelf-row">{children}</div>
        </section>
    );
}
