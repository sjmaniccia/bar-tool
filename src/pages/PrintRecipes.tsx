// ===== PrintRecipes.tsx =====
// Picked recipes, as spec cards, ready to print: /recipes/print?ids=a,b,c
//     Staff only get the ones shared with them.

import { Link, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { findById } from "../data/utils";
import { useSession } from "../cloud/session";
import { staffCanSee } from "../data/visibility";
import SpecCard, { PrintButton } from "../components/SpecCard";
import { t } from "../language";

export default function PrintRecipes() {
    const db = useDb();
    const [params] = useSearchParams();
    const staff = useSession().place?.role === "staff";
    const recipes = (params.get("ids") ?? "").split(",").map((id) => findById(db.recipes, id))
        .filter((r) => r !== null && (!staff || staffCanSee(r)));

    return (
        <div className="page spec-book">
            <Link to="/recipes" className="back no-print">← {t("Recipes")}</Link>
            <div className="page-header icon-header">
                <h1>{t(recipes.length === 1 ? "{n} recipe" : "{n} recipes", { n: recipes.length })}</h1>
                <div className="icon-bar"><PrintButton /></div>
            </div>
            {recipes.length === 0 ? <section className="card empty">{t("Nothing to print.")}</section>
                : recipes.map((recipe) => <SpecCard key={recipe!.id} recipe={recipe!} />)}
        </div>
    );
}
