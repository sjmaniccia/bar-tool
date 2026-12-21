// ===== AllergenLine.tsx =====
// "Contains egg, milk" on a recipe, and what nobody is sure of yet, so a missing
// warning never reads as an all clear (data/allergens.ts).

import { containsLine, uncheckedLine, type RecipeAllergens } from "../data/allergens";

export default function AllergenLine({ allergens }: { allergens: RecipeAllergens }) {
    const unsure = uncheckedLine(allergens);
    return (
        <>
            {allergens.list.length > 0 && <p className="allergen-line">{containsLine(allergens.list)}</p>}
            {unsure && <p className="allergen-line unsure small">{unsure}</p>}
        </>
    );
}
