// ===== RecipePhoto.tsx =====
// The recipe's picture at the top of its page, with Add / Change / Remove.
// Pictures from scanned recipe pages show up here on their own; this is for adding
// or replacing one by hand (take a photo of the finished drink or dish, or choose one).
// readOnly: just the picture (someone else's recipe in a Just recipes place).
// A copy ("Make my version", Duplicate) shares its picture, so a picture is only
// deleted from storage once no other recipe uses it.

import { useState } from "react";
import { useSession } from "../../cloud/session";
import { changeRecipePhoto, dropIfUnused, shrinkForRecipe } from "../../cloud/photos";
import { updateRecipe } from "../../data/actions";
import { toast } from "../../feedback";
import type { Recipe } from "../../data/types";
import { t } from "../../language";
import { plainError } from "../../cloud/plainErrors";

export default function RecipePhoto({ recipe, readOnly = false }: { recipe: Recipe; readOnly?: boolean }) {
    const session = useSession();
    const [busy, setBusy] = useState(false);
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;

    async function choose(file: File | undefined) {
        if (!file) return;
        if (!file.type.startsWith("image/")) return toast(t("That isn't a picture"), { tone: "warn" });
        setBusy(true);
        try {
            const problem = await changeRecipePhoto(placeId, recipe.id, await shrinkForRecipe(file));
            if (problem) toast(t("Couldn't keep the picture"), { sub: plainError(problem.error), tone: "warn" });
            else toast(t("Picture added"), { sound: "tick" });
        } catch {
            toast(t("Couldn't read that picture"), { tone: "warn" });
        }
        setBusy(false);
    }

    function remove() {
        if (!confirm(t("Remove this picture?"))) return;
        const old = recipe.photo;
        updateRecipe(recipe.id, { photo: "" });
        dropIfUnused(old, recipe.id);
    }

    const CAMERA = <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>;
    const TRASH = <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3"></path></svg>;

    if (readOnly) {
        return recipe.photo ? <div className="recipe-photo"><img src={recipe.photo} alt={t("Picture of {name}", { name: recipe.name })} /></div> : null;
    }
    if (!recipe.photo) {
        return (
            // The whole box is the button: just a camera
            <label className={"recipe-photo empty no-print" + (busy ? " busy" : "")} aria-label={t("Add a picture")} title={t("Add a picture")}>
                <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
                {busy ? <span className="small">{t("Saving…")}</span>
                    : <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>}
            </label>
        );
    }
    return (
        <div className="recipe-photo">
            <img src={recipe.photo} alt={t("Picture of {name}", { name: recipe.name })} />
            {/* Two small round buttons on the picture's corner: a new picture, or none */}
            <div className="recipe-photo-actions no-print">
                <label className={"photo-icon" + (busy ? " busy" : "")} aria-label={t("Change the picture")} title={t("Change the picture")}>
                    <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
                    {busy ? "…" : CAMERA}
                </label>
                <button className="photo-icon" aria-label={t("Remove the picture")} title={t("Remove the picture")} onClick={remove}>{TRASH}</button>
            </div>
        </div>
    );
}
