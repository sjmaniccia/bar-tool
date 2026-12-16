// ===== MenuDetail.tsx =====
// One menu: its recipes in order, one line each (price · cost %), with the averages on top.
// The name and note are edited where they sit; a line's pencil moves it or takes it off.
// Red cost % = over that recipe type's target. The printer icon (top right) prints the specs.

import { PRINT_ICON } from "../components/SpecCard";
import { useState } from "react";
import { toast } from "../feedback";
import { Link, useNavigate, useParams } from "react-router";
import { useDb } from "../data/storage";
import { addToMenu, deleteMenu, menuRows, menuStats, moveItem, removeFromMenu, updateMenu } from "../data/menus";
import { AT_LEAST_NOTE, atLeast, findById, formatMoney, formatPercent } from "../data/utils";
import TextInput from "../components/TextInput";
import EditableTitle from "../components/EditableTitle";
import PencilIcon from "../components/PencilIcon";
import { useRecipesOnly } from "../data/place";
import { FamilyMenuDetail } from "./FamilyMenus";
import { TYPE_TINTS } from "../data/tints";
import { t } from "../language";
import { Fold } from "../components/Presence";
import StaffSwitch from "../components/StaffSwitch";
import { smoothly } from "../smooth";
import { TRASH_ICON } from "../components/LineIcon";

export default function MenuDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { menuId } = useParams();
    const menu = findById(db.menus, menuId ?? null);
    const [adding, setAdding] = useState("");
    const [open, setOpen] = useState<string | null>(null);      // the one line being edited
    const recipesOnly = useRecipesOnly();

    if (menu === null) {
        return (
            <div className="page">
                <h1>{t("Menu not found")}</h1>
                <Link to="/menus">← {t("Menus")}</Link>
            </div>
        );
    }
    if (recipesOnly) return <FamilyMenuDetail menu={menu} />;

    const rows = menuRows(menu.id);
    const stats = menuStats(menu.id);
    const onMenu = new Set(rows.map((r) => r.recipe.id));
    // Anything sold can go on a menu (preps are ingredients, not menu items)
    const canAdd = db.recipes.filter((r) => r.type !== "Prep" && !onMenu.has(r.id)).sort((a, b) => a.name.localeCompare(b.name));

    function remove() {
        if (!confirm(t("Delete the {name} menu? The recipes stay.", { name: menu!.name }))) return;
        deleteMenu(menu!.id);
        navigate("/menus");
    }

    return (
        <div className="page menu-page">
            <div className="family-top">
                <Link to="/menus" className="back">← {t("Menus")}</Link>
                <span className="button-row">
                    <Link className="icon-button plain" to={"/menus/" + menu.id + "/specs"} aria-label={t("Print the specs")} title={t("Print the specs")}>
                        <Icon d={PRINT_ICON} />
                    </Link>
                    <button className="icon-button plain delete-icon" aria-label={t("Delete menu")} title={t("Delete menu")} onClick={remove}><Icon d={TRASH_ICON} /></button>
                </span>
            </div>
            <div>
                {menu.archived && <p className="tag archived-tag">{t("Archived · staff can't see it")}</p>}
                <EditableTitle value={menu.name} label={t("Menu name")} onSave={(name) => updateMenu(menu.id, { name })} />
                <TextInput className="menu-note-input" value={menu.description} placeholder={t("+ Add a note: where or when it's served")}
                    ariaLabel={t("Menu note")} onSave={(description) => updateMenu(menu.id, { description })} />
            </div>

            {!menu.archived && <StaffSwitch on={menu.staffCanSee !== false} onChange={(staffCanSee) => updateMenu(menu.id, { staffCanSee })} />}

            {/* The numbers that matter, in one row */}
            <div className="menu-stats">
                <span><strong>{rows.length}</strong> {t(rows.length === 1 ? "item" : "items")}</span>
                <span><strong>{stats.averageCostRatio === null ? "—" : formatPercent(stats.averageCostRatio)}</strong> {t("avg cost")}</span>
                <span><strong>{stats.averageProfit === null ? "—" : formatMoney(stats.averageProfit)}</strong> {t("avg profit")}</span>
            </div>
            {stats.unpriced > 0 && (
                <p className="muted small">{t(stats.unpriced === 1 ? "The averages leave out {n} item with a price missing." : "The averages leave out {n} items with a price missing.", { n: stats.unpriced })} {t(AT_LEAST_NOTE)}</p>
            )}

            {/* One line per drink: name, price, cost %; the pencil moves it or takes it off */}
            <ul className="card menu-lines">
                {rows.length === 0 && <li className="menu-line-empty muted">{t("Nothing yet. Add a recipe below.")}</li>}
                {rows.map(({ item, recipe, summary }, i) => {
                    const over = summary?.ingredientRatio != null && summary.ingredientRatio > summary.targetCost + 0.05;
                    const isOpen = open === item.id;
                    return (
                        <li key={item.id} className={"menu-line" + (isOpen ? " open" : "")}>
                            <div className="menu-line-row">
                                <Link to={"/recipes/" + recipe.id} className="menu-line-name">
                                    {recipe.photo
                                        ? <img className="menu-line-thumb" src={recipe.photo} alt="" loading="lazy" />
                                        : <span className="menu-line-thumb" style={{ background: TYPE_TINTS[recipe.type] }} aria-hidden="true">{recipe.name.charAt(0)}</span>}
                                    <strong>{recipe.name}</strong>
                                </Link>
                                <span className="menu-line-nums">
                                    {recipe.menuPrice === null ? <span className="muted">{t("no price")}</span> : formatMoney(recipe.menuPrice)}
                                    {summary?.ingredientRatio != null && <span className={over ? "warn" : "muted"}> · {atLeast(summary.ingredientRatio, summary.complete, formatPercent)}</span>}
                                </span>
                                <button type="button" className="pencil" aria-label={t("Edit {name}", { name: recipe.name })} aria-expanded={isOpen}
                                    onClick={() => setOpen(isOpen ? null : item.id)}><PencilIcon /></button>
                            </div>
                            <Fold open={isOpen}>
                                <div className="line-editor menu-line-editor">
                                    <span className="muted small line-editor-wide">
                                        {t("Costs {amount}", { amount: summary === null ? "—" : atLeast(summary.totalCost, summary.complete) })}
                                        {summary !== null && !summary.complete ? " · " + t("No price yet for {what}", { what: summary.missing.join(", ") }) : ""}
                                        {summary?.profit != null && summary.complete ? " · " + t("{amount} profit each", { amount: formatMoney(summary.profit) }) : ""}
                                        {over ? " · " + t("over the {percent} target", { percent: formatPercent(summary!.targetCost) }) : ""}
                                    </span>
                                    <div className="line-editor-actions line-editor-wide">
                                        <span className="button-row">
                                            <button type="button" className="secondary icon-button" aria-label={t("Move up")} disabled={i === 0} onClick={() => smoothly(() => moveItem(item.id, -1))}>↑</button>
                                            <button type="button" className="secondary icon-button" aria-label={t("Move down")} disabled={i === rows.length - 1} onClick={() => smoothly(() => moveItem(item.id, 1))}>↓</button>
                                        </span>
                                        <button type="button" className="link-button danger-link" onClick={() => smoothly(() => { removeFromMenu(item.id); setOpen(null); })}>{t("Take off the menu")}</button>
                                        <button type="button" onClick={() => setOpen(null)}>{t("Done")}</button>
                                    </div>
                                </div>
                            </Fold>
                        </li>
                    );
                })}
                <li className="add-line menu-add">
                    <select value={adding} aria-label={t("Add a recipe")} onChange={(e) => setAdding(e.target.value)}>
                        <option value="">{t("+ Add a recipe…")}</option>
                        {canAdd.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <button className="secondary" disabled={adding === ""} onClick={() => smoothly(() => { addToMenu(menu.id, adding); setAdding(""); })}>{t("Add")}</button>
                </li>
            </ul>

            <div className="menu-bottom-actions">
                {/* Archive: off the menus list, and staff can't see it (its recipes stay) */}
                <button className="link-button family-delete" onClick={() => { smoothly(() => updateMenu(menu.id, { archived: !menu.archived })); toast(menu.archived ? t("Back on the list") : t("Archived {what}", { what: menu.name }), { sub: menu.archived ? undefined : t("Staff can't see it. Its recipes stay as they are.") }); }}>
                    <Icon d="M3 4h18v4H3z M5 8v12h14V8 M10 12h4" size={16} /> {menu.archived ? t("Bring it back") : t("Archive menu")}
                </button>
            </div>
        </div>
    );
}


function Icon({ d, size = 20 }: { d: string; size?: number }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
