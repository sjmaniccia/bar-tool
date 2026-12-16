// ===== SpecBook.tsx =====
// A printable spec sheet for one menu: every recipe with its build, glass,
// garnish and method, the way staff learn them. No costs on it, so it can
// go behind the bar. Each recipe starts on its own half page when printed.

import { Link, useParams } from "react-router";
import { useDb } from "../data/storage";
import { menuRows } from "../data/menus";
import { findById } from "../data/utils";
import SpecCard, { PrintButton } from "../components/SpecCard";
import { staffCanSee, staffCanSeeMenu } from "../data/visibility";
import { useSession } from "../cloud/session";
import { canEdit } from "../cloud/access";
import { t } from "../language";

export default function SpecBook() {
    const db = useDb();
    const { menuId } = useParams();
    const menu = findById(db.menus, menuId ?? null);
    const session = useSession();
    // Staff come here from Menus; managers from the menu
    const back = canEdit(session.place?.role ?? null) && menu ? { to: "/menus/" + menu.id, label: menu.name } : { to: "/menus", label: t("Menus") };

    if (menu === null || (session.place?.role === "staff" && !staffCanSeeMenu(menu))) {
        return (
            <div className="page">
                <h1>{t("Menu not found")}</h1>
                <Link to="/menus">← {t("Menus")}</Link>
            </div>
        );
    }

    const staff = session.place?.role === "staff";
    const rows = menuRows(menu.id);

    return (
        <div className="page spec-book">
            <Link to={back.to} className="back no-print">← {back.label}</Link>
            <div className="page-header">
                <div>
                    <h1>{menu.name}</h1>
                    <p className="muted">{t("Specs")} · {t(rows.length === 1 ? "{n} recipe" : "{n} recipes", { n: rows.length })}</p>
                </div>
                {!staff && <PrintButton />}
            </div>

            {rows.filter(({ recipe }) => !staff || staffCanSee(recipe)).map(({ recipe }) => <SpecCard key={recipe.id} recipe={recipe} />)}
        </div>
    );
}
