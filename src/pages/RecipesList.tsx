// ===== RecipesList.tsx =====
// All recipes: a title, a search box and the recipes. + adds one (type it in, or scan it); sorting,
// picking several and everything else is behind the dots.
//     ?look=1   only the ones that need a look: over the cost target, or missing a price (data/needsLook.ts)
// A "Just recipes" place: a plain list instead (picture, name, serves), A to Z, no costs.
// Shown as a grid of small tiles (3 across on a phone, cost % on each); bars can switch to
// the detailed table with the list icon.

import { startNewRecipe } from "../cloud/newRecipe";
import { clearExamples, hasExamples, isExample, recipeCount } from "../data/examples";
import { useState } from "react";
import PageTop from "../components/PageTop";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { summarize, type RecipeSummary } from "../data/costing";
import { deleteRecipe, linesUsingRecipe, updateRecipe } from "../data/actions";
import { searchMatch, visibleRecipes } from "../data/visibility";
import { needsLook } from "../data/needsLook";
import { mostOpened } from "../data/opened";
import { cloudEnabled } from "../cloud/client";
import { PRINT_ICON } from "../components/SpecCard";
import { addToMenu, createMenu } from "../data/menus";
import { myRecipesBook, openMyRecipes, useSession } from "../cloud/session";
import { toast } from "../feedback";
import Sheet from "../components/Sheet";
import { atLeast, findById, formatFraction, formatMoney, formatPercent } from "../data/utils";
import { usePersonalBook, useRecipesOnly } from "../data/place";
import { useMemberNames } from "../cloud/names";
import Phrase from "../components/Phrase";
import { Icon, SCAN_ICON } from "../components/LineIcon";
import { MiniGrid, MiniTile } from "../components/MiniGrid";
import { MenuPeek } from "./MenusList";
import type { Recipe } from "../data/types";
import { TYPE_TINTS } from "../data/tints";
import { t } from "../language";
import Presence from "../components/Presence";


type SortKey = "name" | "opened" | "type" | "cost" | "ingredientRatio" | "profit";

const SORTS: { key: SortKey; label: string }[] = [
    { key: "name", label: "Name" },
    { key: "opened", label: "Opened most" },
    { key: "type", label: "Type" },
    { key: "cost", label: "Cost, low to high" },
    { key: "ingredientRatio", label: "Cost %, high to low" },
    { key: "profit", label: "Profit, high to low" }
];

const SEARCH_ICON = "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13 M15.5 15.5l5 5";
const MENU_ICON = "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4";
const TRASH_ICON = "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6";
const ARCHIVE_ICON = "M3 4h18v4H3z M5 8v12h14V8 M10 12h4";

// A recipe's summary, or null if it uses itself (the list says so instead of showing a cost)
function safeSummary(recipe: Recipe): RecipeSummary | null {
    const summary = summarize(recipe);
    return summary.loops ? null : summary;
}

export default function RecipesList() {
    const db = useDb();
    const demo = useSession().mode === "local";       // sample data is only for the demo
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [sort, setSortKey] = useState<SortKey>("name");
    const recipesOnly = useRecipesOnly();
    const names = useMemberNames();
    // Grid (default) or the detailed table, remembered on this device
    const [view, setViewState] = useState<"grid" | "list">(() => {
        try { return localStorage.getItem("agave.recipeView") === "list" ? "list" : "grid"; } catch { return "grid"; }
    });
    const setView = (v: "grid" | "list") => { setViewState(v); try { localStorage.setItem("agave.recipeView", v); } catch { /* private mode */ } };
    const [picked, setPicked] = useState<Set<string> | null>(null);     // null = not selecting
    const togglePick = (id: string) => {
        const next = new Set(picked);
        if (next.has(id)) next.delete(id); else next.add(id);
        setPicked(next);
    };
    const session = useSession();
    const staff = session.place?.role === "staff";
    const personal = usePersonalBook();
    const [showArchived, setShowArchived] = useState(false);
    const sortKey: SortKey = recipesOnly || staff ? "name" : sort;
    const [menuSheet, setMenuSheet] = useState(false);

    // Archive the picked recipes (or bring them all back, if every one picked is archived)
    const allArchived = picked !== null && picked.size > 0 && [...picked].every((id) => findById(db.recipes, id)?.archived);
    function archivePicked() {
        if (!picked || picked.size === 0) return;
        const archive = !allArchived;
        for (const id of picked) updateRecipe(id, { archived: archive });
        const what = picked.size === 1 ? findById(db.recipes, [...picked][0])?.name ?? "" : t("{n} recipes", { n: picked.size });
        toast(t(archive ? "Archived {what}" : "Brought back {what}", { what }),
            { sub: archive ? t("Staff can't see them. Find them under Archived.") : undefined });
        setPicked(null);
    }

    // Delete the picked recipes
    //     skip ones another recipe uses (a prep, say), and in a recipe book, ones someone else added
    function removePicked() {
        if (!picked || picked.size === 0) return;
        const all = [...picked].map((id) => findById(db.recipes, id)).filter((r) => r !== null);
        const mayDelete = (r: Recipe) => !recipesOnly || session.mode !== "ready" || session.place?.role === "owner" || r.createdBy === session.userId;
        const used = all.filter((r) => linesUsingRecipe(r.id) > 0);
        const notMine = all.filter((r) => !mayDelete(r));
        const going = all.filter((r) => !used.includes(r) && !notMine.includes(r));
        const notes = [
            used.length > 0 ? t("Kept (other recipes use them): {list}", { list: used.map((r) => r.name).join(", ") }) : "",
            notMine.length > 0 ? t("Kept (someone else added them): {list}", { list: notMine.map((r) => r.name).join(", ") }) : ""
        ].filter(Boolean).join("\n");
        if (going.length === 0) return alert(notes);
        const what = going.length === 1 ? going[0].name : t("{n} recipes", { n: going.length });
        if (!confirm(t("Delete {what}? This can't be undone.", { what }) + (notes ? "\n\n" + notes : ""))) return;
        for (const r of going) deleteRecipe(r.id);
        toast(t("Deleted {what}", { what }));
        setPicked(null);
    }

    // Each recipe with its summary, filtered by the search box
    //     by name OR what's in it ("lime" finds a Daiquiri); staff only see what's shared with them
    const [params] = useSearchParams();
    const looking = params.get("look") === "1" && !staff && !recipesOnly;
    const rows = visibleRecipes(db, staff, showArchived)
        .filter((recipe) => !looking || needsLook(recipe))
        .map((recipe) => ({ recipe, match: searchMatch(db, recipe, search) }))
        .filter((row) => row.match !== null)
        .map(({ recipe, match }) => ({ recipe, match: match ?? "", summary: recipesOnly || staff ? null : safeSummary(recipe) }));
    const archivedCount = db.recipes.filter((r) => r.archived).length;

    const rowMatch = (id: string) => rows.find((row) => row.recipe.id === id)?.match ?? "";

    // Opened most, on this device (data/opened.ts); never opened goes last
    const opened = sortKey === "opened" ? mostOpened(session.place?.id ?? "local", Infinity) : [];
    const openedRank = (id: string) => opened.includes(id) ? opened.indexOf(id) : opened.length;

    // Sort by the chosen column (blank values sort last, and so do costs with a price missing)
    const costed = (s: RecipeSummary | null) => s !== null && s.complete ? s : null;
    rows.sort((a, b) => {
        switch (sortKey) {
            case "name": return a.recipe.name.localeCompare(b.recipe.name);
            case "opened": return openedRank(a.recipe.id) - openedRank(b.recipe.id) || a.recipe.name.localeCompare(b.recipe.name);
            case "type": return a.recipe.type.localeCompare(b.recipe.type) || a.recipe.name.localeCompare(b.recipe.name);
            case "cost": return (costed(a.summary)?.ingredientCost ?? Infinity) - (costed(b.summary)?.ingredientCost ?? Infinity);
            case "ingredientRatio": return (costed(b.summary)?.ingredientRatio ?? -1) - (costed(a.summary)?.ingredientRatio ?? -1);
            case "profit": return (costed(b.summary)?.profit ?? -Infinity) - (costed(a.summary)?.profit ?? -Infinity);
        }
    });

    // Create a recipe and open it with the details form ready
    function newRecipe() {
        navigate(startNewRecipe());
    }

    // The same number as Home and a scan's "Saved 3 recipes"
    const count = recipeCount(visibleRecipes(db, staff));
    const countLine = t(count === 1 ? "{n} recipe" : "{n} recipes", { n: count });

    return (
        <div className="page tile-page">
            <PageTop title={personal ? t("My recipes") : t("All recipes")} sub={countLine}
                add={staff ? null : { label: t("Add a recipe"), ways: (
                    <>
                        <button onClick={newRecipe}>{t("Type one in")}</button>
                        {cloudEnabled && <Link className="button secondary" to="/recipes/scan"><Icon d={SCAN_ICON} size={18} /> {t("Scan recipes")}</Link>}
                        {!recipesOnly && myRecipesBook() && <Link className="button secondary" to="/recipes/bring">{t("Bring from My recipes")}</Link>}
                    </>
                ) }}
                main={picked && <button onClick={() => setPicked(null)}>{t("Done picking")}</button>}
                more={!staff && db.recipes.length > 0 && !picked && (
                    <>
                        {!recipesOnly && <ViewMenu sort={sortKey} onSort={setSortKey} view={view} onView={setView}
                            archived={archivedCount} showArchived={showArchived} onShowArchived={setShowArchived} />}
                        <button className="secondary" onClick={() => setPicked(new Set())}>{t("Pick recipes")}</button>
                        {hasExamples(db) && <button className="secondary" onClick={removeExamples}>{t("Remove the examples")}</button>}
                    </>
                )} />

            {db.recipes.length > 0 && (
                <label className="search-box">
                    <Icon d={SEARCH_ICON} size={18} />
                    <input type="search" aria-label={t("Search recipes")} placeholder={t("A name, or an ingredient")} value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
            )}
            {looking && <p className="muted small">{t("Over the cost target, or missing a price")} <Link to="/recipes">{t("Show all")}</Link></p>}
            {!staff && !picked && <ExamplesNote />}
            {staff && session.mode === "ready" && <MineCard />}
            {picked && <p className="muted small pick-hint">{t("Tap recipes to pick them.")}</p>}
            {showArchived && <p className="muted small pick-hint">{t("Showing archived recipes too.")} <button className="link-button" onClick={() => setShowArchived(false)}>{t("Hide them")}</button></p>}

            {rows.length === 0 ? (
                <section className="card empty">
                    {db.recipes.length === 0 && recipesOnly
                        ? <Phrase text="No recipes yet. [Scan a page] from a cookbook or a recipe card, or type one in with +." links={["/recipes/scan"]} />
                        : db.recipes.length === 0
                        ? (demo ? <Phrase text="No recipes yet. Create one, start from the [classics library], or load sample data from the [Dashboard]." links={["/menus/classics", "/dashboard"]} /> : <Phrase text="No recipes yet. Create one, or start from the [classics library]." links={["/menus/classics"]} />)
                        : staff && rows.length === 0 && search === ""
                        ? t("No recipes shared with staff yet.")
                        : t("No recipes match that search.")}
                </section>
            ) : personal && !picked ? (
                <ul className="notebook-list">
                    {rows.map(({ recipe }) => (
                        <li key={recipe.id}>
                            <Link to={"/recipes/" + recipe.id}>
                                {recipe.photo && <img className="notebook-photo" src={recipe.photo} alt="" loading="lazy" />}
                                <span className="notebook-name">{recipe.name}</span>
                                <span className="notebook-meta muted small">{search && rowMatch(recipe.id) ? t("has {what}", { what: rowMatch(recipe.id) }) : [recipe.type === "Dish" ? "" : t(recipe.type), recipe.glass].filter(Boolean).join(" · ")}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : recipesOnly ? (
                <MiniGrid>
                    {rows.map(({ recipe }) => (
                        <MiniTile key={recipe.id} name={recipe.name} photo={recipe.photo || undefined}
                            meta={search && rowMatch(recipe.id) ? t("has {what}", { what: rowMatch(recipe.id) }) : names.get(recipe.createdBy) ? t("By {name}", { name: names.get(recipe.createdBy)! }) : recipe.yieldUnit === "serving" && recipe.yieldAmount > 1 ? t("Serves {n}", { n: formatFraction(recipe.yieldAmount) }) : undefined}
                            to={"/recipes/" + recipe.id} picked={picked ? picked.has(recipe.id) : null} onClick={() => togglePick(recipe.id)} />
                    ))}
                </MiniGrid>
            ) : view === "grid" || picked || staff ? (
                <MiniGrid>
                    {rows.map(({ recipe, summary }) => {
                        const over = summary?.ingredientRatio != null && summary.ingredientRatio > summary.targetCost + 0.05;
                        return (
                            <MiniTile key={recipe.id} name={recipe.name} photo={recipe.photo || undefined} tint={TYPE_TINTS[recipe.type]} to={"/recipes/" + recipe.id}
                                picked={picked ? picked.has(recipe.id) : null} onClick={() => togglePick(recipe.id)}
                                badge={recipe.archived ? t("archived") : recipe.staffCanSee === false && !staff ? t("managers") : summary !== null && summary.missing.length > 0 ? t("no price") : undefined}
                                meta={search && rowMatch(recipe.id) ? t("has {what}", { what: rowMatch(recipe.id) })
                                    : staff ? t(recipe.type)
                                    : <>{summary?.ingredientRatio != null ? <span className={over ? "warn" : ""}>{atLeast(summary.ingredientRatio, summary.complete, formatPercent)}</span> : t(recipe.type)}
                                    {recipe.menuPrice !== null ? " · " + formatMoney(recipe.menuPrice) : ""}</>} />
                        );
                    })}
                </MiniGrid>
            ) : (
                <div className="card table-card">
                    <table className="table stack">
                        <thead>
                            <tr>
                                <th>{t("Recipe")}</th>
                                <th className="num">{t("Menu price")}</th>
                                <th className="num">{t("Total cost")}</th>
                                <th className="num">{t("Ingredient %")}</th>
                                <th className="num">{t("Profit")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(({ recipe, summary }) => (
                                // Clicking anywhere on the row opens the recipe
                                <tr key={recipe.id} className="clickable" onClick={() => navigate("/recipes/" + recipe.id)}>
                                    <td>
                                        {recipe.photo && <img className="recipe-thumb" src={recipe.photo} alt="" loading="lazy" />}
                                        <Link to={"/recipes/" + recipe.id} onClick={(e) => e.stopPropagation()}>
                                            <strong>{recipe.name}</strong>
                                        </Link>{" "}
                                        <span className="tag">{t(recipe.type)}</span>
                                        {summary !== null && summary.missing.length > 0 && (
                                            <span className="tag warn-tag" title={t("No price yet for {what}", { what: summary.missing.join(", ") })}>{t("missing prices")}</span>
                                        )}
                                    </td>
                                    <td data-label={t("Menu price")} className="num">{recipe.menuPrice !== null ? formatMoney(recipe.menuPrice) : "—"}</td>
                                    <td data-label={t("Total cost")} className="num">
                                        {summary === null ? t("loop") : atLeast(summary.ingredientCost, summary.complete)}
                                        {summary !== null && !summary.perServing && <span className="muted"> /{recipe.yieldUnit}</span>}
                                    </td>
                                    {/* Red when ingredient cost is more than 5 points over the target for this type */}
                                    <td data-label={t("Ingredient %")} className={"num" + (summary?.ingredientRatio != null && summary.ingredientRatio > summary.targetCost + 0.05 ? " warn" : "")}>
                                        {summary?.ingredientRatio != null ? atLeast(summary.ingredientRatio, summary.complete, formatPercent) : "—"}
                                    </td>
                                    <td data-label={t("Profit")} className="num">{summary?.profit != null && summary.complete ? formatMoney(summary.profit) : "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {/* Picked: print, add to a menu, archive, delete. Staff don't pick (house recipes don't leave the app). */}
            {picked && (
                <div className="pick-bar">
                    <span>{t("{n} picked", { n: picked.size })}</span>
                    <span className="pick-actions labeled">
                        <Link className={"icon-circle" + (picked.size === 0 ? " disabled" : "")} aria-disabled={picked.size === 0} aria-label={t("Print")} title={t("Print")}
                            to={picked.size === 0 ? "#" : "/recipes/print?ids=" + [...picked].join(",")}><Icon d={PRINT_ICON} size={18} /><span className="icon-label">{t("Print")}</span></Link>
                        {!staff && (
                            <button className="icon-circle" disabled={picked.size === 0} aria-label={t("Add to a menu")} title={t("Add to a menu")} onClick={() => setMenuSheet(true)}>
                                <Icon d={MENU_ICON} size={18} /><span className="icon-label">{t("Menu")}</span>
                            </button>
                        )}
                        {!staff && !recipesOnly && (
                            <button className="icon-circle" disabled={picked.size === 0} aria-label={allArchived ? t("Bring back") : t("Archive")} title={allArchived ? t("Bring back") : t("Archive")} onClick={archivePicked}>
                                <Icon d={ARCHIVE_ICON} size={18} /><span className="icon-label">{allArchived ? t("Unarchive") : t("Archive")}</span>
                            </button>
                        )}
                        {!staff && (
                            <button className="icon-circle danger-icon" disabled={picked.size === 0} aria-label={t("Delete")} title={t("Delete")} onClick={removePicked}>
                                <Icon d={TRASH_ICON} size={18} /><span className="icon-label">{t("Delete")}</span>
                            </button>
                        )}
                    </span>
                </div>
            )}
            <Presence>{menuSheet && picked && <AddToMenuSheet recipeIds={[...picked]} onClose={() => setMenuSheet(false)} onDone={() => { setMenuSheet(false); setPicked(null); }} />}</Presence>
        </div>
    );
}

// How the list looks, in the dots' sheet: tiles or a list with costs, the order, and archived ones
function ViewMenu({ sort, onSort, view, onView, archived, showArchived, onShowArchived }: {
    sort: SortKey; onSort: (key: SortKey) => void; view: "grid" | "list"; onView: (v: "grid" | "list") => void;
    archived: number; showArchived: boolean; onShowArchived: (on: boolean) => void;
}) {
    return (
        <>
            <label className="form-field">
                <span>{t("Sort by")}</span>
                <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)}>
                    {SORTS.map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
                </select>
            </label>
            <button className="secondary" onClick={() => onView(view === "grid" ? "list" : "grid")}>{view === "grid" ? t("Show as a list with costs") : t("Show as tiles")}</button>
            {archived > 0 && (
                <button className="secondary" onClick={() => onShowArchived(!showArchived)}>{showArchived ? t("Hide archived") : t("Show archived ({n})", { n: archived })}</button>
            )}
        </>
    );
}

// Add the picked recipes to a menu: a new one (type a name) or one that's already there
function AddToMenuSheet({ recipeIds, onClose, onDone }: { recipeIds: string[]; onClose: () => void; onDone: () => void }) {
    const db = useDb();
    const navigate = useNavigate();
    const [name, setName] = useState("");
    const count = recipeIds.length === 1 ? findById(db.recipes, recipeIds[0])?.name ?? t("{n} recipe", { n: 1 }) : t("{n} recipes", { n: recipeIds.length });

    // FOR each recipe: add it (a menu skips ones it already has)
    function addAll(menuId: string, menuName: string, open: boolean) {
        for (const id of recipeIds) addToMenu(menuId, id);
        toast(t("Added {what} to {menu}", { what: count, menu: menuName }));
        onDone();
        if (open) navigate("/menus/" + menuId);
    }

    function makeNew(e: React.FormEvent) {
        e.preventDefault();
        if (name.trim() === "") return;
        addAll(createMenu(name.trim()), name.trim(), true);
    }

    return (
        <Sheet title={t("Add {what} to a menu", { what: count })} onClose={onClose}>
            <form className="add-line new-menu-line" onSubmit={makeNew}>
                <input value={name} placeholder={t("New menu name")} aria-label={t("New menu name")} onChange={(e) => setName(e.target.value)} />
                <button type="submit" disabled={name.trim() === ""}>{t("New menu")}</button>
            </form>
            {db.menus.length > 0 && (
                <ul className="menu-lines sheet-list">
                    {[...db.menus].sort((a, b) => a.name.localeCompare(b.name)).map((menu) => (
                        <li key={menu.id} className="menu-line">
                            <button className="menu-line-row menu-list-row sheet-pick" onClick={() => addAll(menu.id, menu.name, false)}>
                                <MenuPeek name={menu.name} />
                                <span className="menu-list-name"><strong>{menu.name}</strong></span>
                                <span className="chevron" aria-hidden="true">+</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </Sheet>
    );
}


// On a staff member's recipe list: the way into their own recipes (made the first time)
export function MineCard() {
    const navigate = useNavigate();
    const has = myRecipesBook() !== null;
    async function open() {
        navigate("/");
        await openMyRecipes();
    }
    return (
        <button type="button" className="mine-card" onClick={() => void open()}>
            <span>
                <span className="handwritten">{t("My recipes")}</span>
                <span className="mine-sub muted small">{has ? t("Ones you created. They go with you.") : t("Keep your own creations. They stay yours wherever you work.")}</span>
            </span>
            <span className="mine-go" aria-hidden="true">›</span>
        </button>
    );
}


// The worked example every new location starts with (data/examples.ts).
//     Removing it is behind the dots. The line here only shows while there's nothing of theirs yet
function removeExamples() {
    if (!confirm(t("Remove every (Example) item? The example drink, preps, products, distributor, invoice and menu go. Anything of yours stays."))) return;
    clearExamples();
    toast(t("Examples removed"), { sub: t("It's all yours from here."), sound: "tick" });
}

function ExamplesNote() {
    const db = useDb();
    if (!hasExamples(db) || db.recipes.some((r) => !isExample(r.id))) return null;
    return <p className="muted small">{t("Open the Gimlet to see how a cost adds up.")}</p>;
}
