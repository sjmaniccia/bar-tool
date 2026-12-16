// ===== MenusList.tsx =====
// Menus: groups of recipes (the fall list, brunch) with their average cost and profit.
// Classics sits under them: a menu Agave comes with, to start from.

import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { createMenu, itemsOf, menuStats } from "../data/menus";
import { findById, formatMoney, formatPercent } from "../data/utils";
import { useState } from "react";
import { useSession } from "../cloud/session";
import { classicsForStaff, useRecipesOnly } from "../data/place";
import { staffCanSee, visibleMenus } from "../data/visibility";
import { CLASSICS } from "../data/classics";
import { smoothly } from "../smooth";
import { FamilyMenusList } from "./FamilyMenus";
import Phrase from "../components/Phrase";
import { TINTS } from "../data/tints";
import { ArtMenuPages } from "../components/HeaderArt";
import { t } from "../language";

export default function MenusList() {
    return useRecipesOnly() ? <FamilyMenusList /> : <PlaceMenusList />;
}

function PlaceMenusList() {
    const db = useDb();
    const demo = useSession().mode === "local";       // sample data is only for the demo
    const navigate = useNavigate();
    const staff = useSession().place?.role === "staff";
    const [showArchived, setShowArchived] = useState(false);
    const archived = db.menus.filter((m) => m.archived).length;
    // Staff: live menus, to read and print (no costs). Managers: archived ones on request.
    const menus = visibleMenus(db, staff, showArchived).sort((a, b) => a.name.localeCompare(b.name));

    return (
        <div className="page menu-page tile-page">
            <div className="page-header with-art">
                <ArtMenuPages />
                <div>
                    <h1>{t("Menus")}</h1>
                    <p className="muted">{t("Group recipes into menus to see their margins together and print their specs for staff.")}</p>
                </div>
                {!staff && <button className="icon-circle new-circle" aria-label={t("New menu")} title={t("New menu")} onClick={() => navigate("/menus/" + createMenu("New menu"))}>+</button>}
            </div>

            {menus.length === 0 && staff && classicsForStaff(db) ? null : menus.length === 0 ? (
                <section className="card empty">{staff ? t("No menus yet. A manager makes them.") : (demo ? <Phrase text="No menus yet. Make one with +, or load sample data from the [Dashboard]." links={["/dashboard"]} /> : t("No menus yet. Make one with +."))}</section>
            ) : (
                // One line per menu: a peek at what's on it, the name, the count, avg cost · avg profit
                <ul className="card menu-lines">
                    {menus.map((menu) => {
                        const stats = menuStats(menu.id);
                        const recipes = itemsOf(menu.id).map((i) => findById(db.recipes, i.recipeId)).filter((r) => r !== null && (!staff || staffCanSee(r)));
                        return (
                            <li key={menu.id} className="menu-line">
                                <Link to={"/menus/" + menu.id + (staff ? "/specs" : "")} className="menu-line-row menu-list-row">
                                    <MenuPeek name={menu.name} />
                                    <span className="menu-list-name">
                                        <strong>{menu.name}</strong>
                                        <span className="muted small">{t(recipes.length === 1 ? "{n} item" : "{n} items", { n: recipes.length })}{menu.archived ? " · " + t("archived") : !staff && menu.staffCanSee === false ? " · " + t("managers only") : ""}</span>
                                    </span>
                                    {!staff && (
                                        <span className="menu-line-nums">
                                            {stats.averageCostRatio === null ? <span className="muted">{stats.unpriced > 0 ? t("missing prices") : t("no prices")}</span>
                                                : <>{formatPercent(stats.averageCostRatio)}<span className="muted"> · {formatMoney(stats.averageProfit ?? 0)}</span></>}
                                        </span>
                                    )}
                                    <span className="chevron" aria-hidden="true">›</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
            {(!staff || classicsForStaff(db)) && <ClassicsLine staffSee={staff || classicsForStaff(db)} />}
            {!staff && menus.length > 0 && <p className="muted small">{t("Avg cost of menu price · avg profit per item sold. Items with a price missing are left out.")}</p>}
            {!staff && archived > 0 && (
                <button className="link-button" onClick={() => smoothly(() => setShowArchived(!showArchived))}>
                    {showArchived ? t("Hide archived menus") : t("Show archived menus ({n})", { n: archived })}
                </button>
            )}
        </div>
    );
}

// Classics, under their own menus: the same look, so it reads as a menu (pages/Classics.tsx)
export function ClassicsLine({ staffSee = true }: { staffSee?: boolean }) {
    return (
        <ul className="card menu-lines">
            <li className="menu-line">
                <Link to="/menus/classics" className="menu-line-row menu-list-row">
                    <MenuPeek name={t("Classics")} />
                    <span className="menu-list-name">
                        <strong>{t("Classics")}</strong>
                        <span className="muted small">{t("{n} drinks to start from", { n: CLASSICS.length })}{staffSee ? "" : " · " + t("managers only")}</span>
                    </span>
                    <span className="chevron" aria-hidden="true">›</span>
                </Link>
            </li>
        </ul>
    );
}

// A small tinted square with the menu's first letter, so each menu is easy to spot
export function MenuPeek({ name }: { name: string }) {
    // SET tint FROM the name, so a menu keeps the same color
    let sum = 0;
    for (const ch of name) sum += ch.charCodeAt(0);
    return (
        <span className="menu-peek" aria-hidden="true" style={{ background: TINTS[sum % TINTS.length] }}>
            {name.trim().charAt(0).toUpperCase() || "·"}
        </span>
    );
}
