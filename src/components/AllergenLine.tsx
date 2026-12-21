// ===== AllergenLine.tsx =====
// "Contains egg, milk" on a recipe, and what nobody is sure of yet, so a missing
// warning never reads as an all clear (data/allergens.ts). Managers get a link to check them.

import { Link } from "react-router";
import { useSession } from "../cloud/session";
import { containsLine, uncheckedLine, type RecipeAllergens } from "../data/allergens";
import { t } from "../language";

export default function AllergenLine({ allergens }: { allergens: RecipeAllergens }) {
    const unsure = uncheckedLine(allergens);
    const staff = useSession().place?.role === "staff";
    return (
        <>
            {allergens.list.length > 0 && <p className="allergen-line">{containsLine(allergens.list)}</p>}
            {unsure && (
                <p className="allergen-line unsure small">
                    {unsure}
                    {!staff && !allergens.hidden && <> <Link to="/ingredients/allergens" className="no-print">{t("Check them")}</Link></>}
                </p>
            )}
        </>
    );
}
