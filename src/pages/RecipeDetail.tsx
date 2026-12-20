// ===== RecipeDetail.tsx =====
// One recipe, simple first, details a tap away (a beginner sees a short page):
//     header: picture, name, Edit details, the "Staff can see it" / "Managers only" switch,
//             and ⋯ (full screen, print, duplicate, send, archive, delete)
//     THE RECIPE   ingredients, then directions, then the details (glass, garnish, the story)
//     FOLDED       Ingredients and products (the full editor)    "3 ingredients ›"
//     COST STRIP   cost · pour cost · price
//     FOLDED       Costs and pricing (summary and breakdown)       "$1.69 · 8.9% ›"
//                  Yield and labor                                 "1 serving · 1 min ›"
// Changes wait for the Save bar at the bottom (components/recipe/SaveBar.tsx). Nobody else sees them before that.
//     A new recipe with nothing in it opens straight to its ingredients.
// A "Just recipes" place: picture, name, serves, the ingredient lines (pencil to edit),
// notes and directions. No costs, yield/labor or training.

import PageTop, { MoreButton } from "../components/PageTop";
import { usePlan } from "../cloud/plan";
import { ProMark } from "../components/Pro";
import type { Recipe, RecipeLine } from "../data/types";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { atLeast, findById, formatFraction, formatMoney } from "../data/utils";
import { linesFor, summarize, type RecipeSummary } from "../data/costing";
import { deleteRecipe, duplicateRecipe, linesUsingRecipe, makeMyVersion, updateRecipe, updateRecipeNow } from "../data/actions";
import SaveBar from "../components/recipe/SaveBar";
import { dropTyping, okToLeave, onItsWay, useUnsavedForm } from "../components/recipe/unsaved";
import StaffSwitch from "../components/StaffSwitch";
import EditDetails from "../components/recipe/EditDetails";
import CostingSummary from "../components/recipe/CostingSummary";
import CostBreakdown from "../components/recipe/CostBreakdown";
import IngredientsTable from "../components/recipe/IngredientsTable";
import AmountInput from "../components/AmountInput";
import RecipePhoto from "../components/recipe/RecipePhoto";
import RecipeLines, { LineWords } from "../components/recipe/RecipeLines";
import RecipeGrid, { GridSwitch, stepText } from "../components/recipe/RecipeGrid";
import GridMaker from "../components/recipe/GridMaker";
import RecipeTitle from "../components/recipe/RecipeTitle";
import PencilIcon from "../components/PencilIcon";
import { usePersonalBook, useRecipesOnly } from "../data/place";
import { useMyName, useRecipeRights } from "../cloud/names";
import { nameOf } from "../cloud/team";
import { useSession } from "../cloud/session";
import { toast } from "../feedback";
import SpecCard from "../components/SpecCard";
import { servingSize } from "../data/servings";
import { staffCanSee } from "../data/visibility";
import SendToPlaces, { useOtherPlaces } from "../components/SendToPlaces";
import { noteOpened } from "../data/opened";
import { t } from "../language";
import { cookWords } from "../data/cookWords";
import { shownDirections } from "../data/measure";
import { recipeGrid } from "../data/grid";
import { useRecipeStyle } from "../recipeStyle";
import { saveRecipeWords } from "../cloud/readWords";
import { measureText, unitText } from "../data/lineText";
import Presence, { Fold } from "../components/Presence";

export default function RecipeDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { recipeId } = useParams();                       // from the address: #/recipes/<recipeId>
    const [searchParams, setSearchParams] = useSearchParams();
    const editing = searchParams.get("edit") === "1";       // #/recipes/<id>?edit=1 opens the form
    const recipesOnly = useRecipesOnly();
    const session = useSession();
    const staff = session.place?.role === "staff";
    const otherPlaces = useOtherPlaces();
    const [sending, setSending] = useState(false);
    const [round, setRound] = useState(0);                  // goes up at Discard, so every box starts over
    const plan = usePlan();

    const recipe = findById(db.recipes, recipeId ?? null);
    // Count the visit for Home's "Opened most"
    const placeId = session.place?.id ?? "local";
    useEffect(() => { if (recipeId) noteOpened(placeId, recipeId); }, [placeId, recipeId]);
    if (recipe === null || (staff && !staffCanSee(recipe))) {
        return (
            <div className="page">
                <h1>{t("Recipe not found")}</h1>
                <Link to="/recipes">← {t("All recipes")}</Link>
            </div>
        );
    }

    // Staff: the spec card, nothing else (no costs, no editing, no printing: it's the bar's recipe)
    if (staff) {
        return (
            <div className="page spec-book">
                <div className="family-top no-print">
                    <Link to="/recipes" className="back">← {t("All recipes")}</Link>
                    <CookButton recipeId={recipe.id} />
                </div>
                <SpecCard recipe={recipe} canGrid recipeFirst />
                <HouseNote />
            </div>
        );
    }

    // The costs. IF it uses itself (two offline phones can do that), a message shows instead.
    const costed = summarize(recipe);
    const summary: RecipeSummary | null = costed.loops ? null : costed;
    const lines = linesFor(recipe.id);
    const makes = findById(db.ingredients, recipe.producesIngredientId);
    const usedBy = db.recipes.filter((r) => linesFor(r.id).some((l) => l.subRecipeId === recipe.id || l.ingredientId === recipe.producesIngredientId && recipe.producesIngredientId !== null));

    function setEditing(on: boolean) {
        setSearchParams(on ? { edit: "1" } : {});
    }

    // Copying or sending uses the saved recipe, so unsaved changes are asked about first
    async function afterSaving(go: () => void) {
        if (await okToLeave()) go();
    }

    function duplicate() {
        const copyId = duplicateRecipe(recipe!.id);
        if (copyId) navigate("/recipes/" + copyId);
    }

    // Off the recipe list, and staff can't see it
    function archive() {
        updateRecipeNow(recipe!.id, { archived: true });
        toast(t("Archived {name}", { name: recipe!.name }), { sub: t("Staff can't see it. Bring it back from Archived on the recipe list.") });
    }

    // Delete
    //     IF another recipe uses this one, say so and stop
    //     ELSE ask, delete, and go back to the list
    function remove() {
        if (linesUsingRecipe(recipe!.id) > 0) {
            alert(t("Another recipe uses {name}. Remove it there first.", { name: recipe!.name }));
            return;
        }
        // IF other recipes get an ingredient from this one, warn that they'll switch sources
        const warning = usedBy.length > 0 && makes
            ? "\n\n" + t("{recipes} will switch to another source for {name}.", { recipes: usedBy.map((r) => r.name).join(", "), name: makes.name })
            : "";
        if (confirm(t("Delete {name}?", { name: recipe!.name }) + warning) && deleteRecipe(recipe!.id)) {
            dropTyping();       // nothing left to save
            navigate("/recipes");
        }
    }

    if (recipesOnly) {
        return <FamilyRecipe recipe={recipe} lines={lines} remove={remove} />;
    }

    const shortPercent = (ratio: number) => Math.round(ratio * 1000) / 10 + "%";   // 0.2 -> "20%"
    // Ingredient cost, so it matches the pour cost beside it (labor is under Costs and pricing)
    const costLabel = summary === null ? t("Can't cost") : summary.ingredientCost === 0 && !summary.complete ? t("missing prices") : atLeast(summary.ingredientCost, summary.complete)
        + (summary.ingredientRatio !== null ? " · " + atLeast(summary.ingredientRatio, summary.complete, shortPercent) : "");
    const empty = lines.length === 0;
    const oneServing = servingSize(recipe);      // "16 fl oz", when it makes a volume or weight

    return (
        <div className="page recipe-page">
            <Link to="/recipes" className="back no-print">← {t("All recipes")}</Link>

            <PageTop back={null}
                title={
                    <div className="recipe-title">
                        <RecipePhoto recipe={recipe} />
                        <div>
                            <RecipeTitle recipe={recipe} />
                            <div className="tags">
                                <span className="tag">{t(recipe.type)}</span>
                                {makes && <span className="tag house">{t("makes {name}", { name: makes.name })}</span>}
                                {usedBy.length > 0 && <span className="tag">{t("used in {names}", { names: usedBy.map((r) => r.name).join(", ") })}</span>}
                            </div>
                        </div>
                    </div>
                }
                main={<>
                    <button className="secondary" onClick={() => setEditing(true)}>{t("Edit details")}</button>
                    {!recipe.archived && <WhoSees recipe={recipe} />}
                </>}
                more={
                    <>
                        <Link className="button" to={"/recipes/" + recipe.id + "/cook"}>{t("Full screen, for making it")}</Link>
                        <button className="secondary" onClick={() => window.print()}>{t("Print")}</button>
                        <button className="secondary" onClick={() => void afterSaving(duplicate)}>{t("Duplicate")}</button>
                        {/* Between locations it's Agave Pro. From My recipes it's free: those are theirs to bring anywhere */}
                        {otherPlaces.length > 0 && (plan.isPro || session.place?.personal
                            ? <button className="secondary" onClick={() => void afterSaving(() => setSending(true))}>{t("Send to another location")}</button>
                            : session.place?.role === "owner" && <button className="secondary" onClick={() => navigate("/upgrade?from=places")}>{t("Send to another location")} <ProMark /></button>)}
                        {!recipe.archived && <button className="secondary" onClick={archive}>{t("Archive")}</button>}
                        <button className="danger" onClick={remove}>{t("Delete")}</button>
                    </>
                } />

            {recipe.archived && <WhoSees recipe={recipe} />}
            <Presence>{sending && <SendToPlaces recipeId={recipe.id} recipeName={recipe.name} onClose={() => setSending(false)} />}</Presence>

            {editing && <EditDetails key={round} recipe={recipe} onDone={() => setEditing(false)} />}

            {summary === null && (
                <section className="card warn-box">{t("This recipe uses itself somewhere, so it can't be costed. Check its sub-recipes.")}</section>
            )}

            {/* The recipe itself comes first, the way staff see it; preps link to their own recipe */}
            {!empty && <SpecCard recipe={recipe} hideName linkPreps canGrid recipeFirst />}
            {!empty && <GridMaker recipe={recipe} />}

            {/* Changing the ingredients, right under them (remembers if you leave it open) */}
            <Disclosure id="ingredients" title={t("Ingredients and products")} value={empty ? t("Add some") : t(lines.length === 1 ? "1 ingredient" : "{n} ingredients", { n: lines.length })} defaultOpen={empty}>
                <IngredientsTable key={round} recipe={recipe} lines={lines} />
            </Disclosure>

            {/* Then the three numbers that matter. With no prices at all there's nothing to show yet, so just the note */}
            {summary !== null && !empty && (summary.ingredientCost > 0 || summary.complete) && (
                <div className="cost-strip">
                    <div><span className="field-label">{t("Cost")}</span><strong>{atLeast(summary.ingredientCost, summary.complete)}</strong></div>
                    <div><span className="field-label">{t("Pour cost")}</span><strong>{summary.ingredientRatio !== null ? atLeast(summary.ingredientRatio, summary.complete, shortPercent) : "—"}</strong></div>
                    <div><span className="field-label">{t("Price")}</span><strong>{recipe.menuPrice !== null ? formatMoney(recipe.menuPrice) : "—"}</strong></div>
                </div>
            )}
            {/* A missing price is a next step, not a mistake: said quietly, with somewhere to go */}
            {summary !== null && summary.missing.length > 0 && (
                <p className="muted small missing-note no-print">
                    {t(summary.ingredientCost > 0 ? "No price yet for {what}, so this costs at least what's shown." : "No price yet for {what}.", { what: summary.missing.join(", ") })}{" "}
                    <Link to="/ingredients">{t("Add prices")}</Link>
                </p>
            )}

            {/* Everything else, folded: tap to open (each remembers if you leave it open) */}
            {summary !== null && !empty && (
                <Disclosure id="costs" title={t("Costs and pricing")} value={costLabel}>
                    <CostingSummary recipe={recipe} summary={summary} />
                    <CostBreakdown lines={lines} />
                </Disclosure>
            )}
            {summary !== null && (
                <Disclosure id="yield" title={t("Yield and labor")} value={formatFraction(recipe.yieldAmount) + " " + unitText(recipe.yieldUnit, recipe.yieldAmount) + (recipe.laborMinutes ? " · " + t("{n} min", { n: recipe.laborMinutes }) : "")}>
                    {/* Labor = wage × minutes, per batch */}
                    <section className="card">
                        <div className="field">
                            <span className="field-label">{t("Makes")}</span>
                            <span className="field-value">{formatFraction(recipe.yieldAmount)} {unitText(recipe.yieldUnit, recipe.yieldAmount)}</span>
                        </div>
                        {recipe.type !== "Prep" && recipe.yieldUnit !== "serving" && (
                            <div className="field">
                                <span className="field-label">{t("One serving is")}</span>
                                <span className="field-value">{oneServing ? measureText(oneServing.amount, oneServing.unit)
                                    : <button type="button" className="link-button" onClick={() => setEditing(true)}>{t("Add it")}</button>}</span>
                            </div>
                        )}
                        <label className="field">
                            <span className="field-label">{t("Labor wage ($/hr)")}</span>
                            <AmountInput value={recipe.laborWage} money allowBlank placeholder="20.00"
                                onSave={(v) => updateRecipe(recipe.id, { laborWage: v })} />
                        </label>
                        <label className="field">
                            <span className="field-label">{t("Labor time (minutes per batch)")}</span>
                            <AmountInput value={recipe.laborMinutes} allowBlank placeholder="1"
                                onSave={(v) => updateRecipe(recipe.id, { laborMinutes: v })} />
                        </label>
                        <p className="muted small">
                            {t("Labor per batch {cost}, including in-house preps.", { cost: formatMoney(summary.batchLaborCost) })}
                        </p>
                    </section>
                </Disclosure>
            )}
            <SaveBar recipe={recipe} onSaved={() => { if (editing) setEditing(false); }} onDiscard={() => { setRound(round + 1); if (editing) setEditing(false); }} />
        </div>
    );
}


// A folded section: its title and a short value on one row; tap to open.
//     Remembered on this device per section, so someone who wants costs open keeps them open
//     (beginners see a short page; people who know what they want aren't slowed down)
function Disclosure({ id, title, value, defaultOpen = false, children }: { id: string; title: string; value?: string; defaultOpen?: boolean; children: ReactNode }) {
    const key = "agave.recipe.open." + id;
    const [open, setOpen] = useState(() => {
        try {
            const saved = localStorage.getItem(key);
            return saved === null ? defaultOpen : saved === "1";
        } catch {
            return defaultOpen;
        }
    });
    function toggle() {
        const next = !open;
        setOpen(next);
        try { localStorage.setItem(key, next ? "1" : "0"); } catch { /* private mode: just this visit */ }
    }
    return (
        <section className={"disclosure no-print" + (open ? " open" : "")}>
            <button type="button" className="disclosure-head" aria-expanded={open} onClick={toggle}>
                <span className="disclosure-title">{title}</span>
                {value && <span className="disclosure-value">{value}</span>}
                <span className="disclosure-chevron" aria-hidden="true">›</span>
            </button>
            <Fold open={open}><div className="disclosure-body">{children}</div></Fold>
        </section>
    );
}


// ===== Just recipes =====
// Reads like a recipe card, and every part is edited where it sits:
//     picture (camera)  name (the title)  "Serves 8" (tap it)        ⛶ 🖨 🗑 (full screen, print, delete: top right)
//     Ingredients  ✎ per line
//     Directions   ✎
//     Notes        ✎ (where it's from, tips)
// Someone else's recipe: the same page with nothing to edit; at the bottom,
// "Make my version" (a copy that's mine).
interface FamilyProps {
    recipe: Recipe;
    lines: RecipeLine[];
    remove: () => void;
}

function FamilyRecipe({ recipe, lines, remove }: FamilyProps) {
    const navigate = useNavigate();
    const [round, setRound] = useState(0);      // goes up at Discard, so every box starts over
    const session = useSession();
    const { canEdit, addedBy } = useRecipeRights(recipe);
    const personal = usePersonalBook();     // My recipes: every recipe is yours, no "Added by"
    const myName = useMyName() || nameOf({ name: "", email: session.email });

    const db = useDb();
    const grid = recipeGrid(recipe, db);
    const asGrid = useRecipeStyle() === "grid" && grid !== null;

    function myVersion() {
        const id = makeMyVersion(recipe.id, myName);
        if (id) {
            toast(t("Your version is ready"), { sub: t("Change it however you like."), sound: "tick" });
            navigate("/recipes/" + id);
        }
    }

    return (
        <div className="page recipe-page family-recipe">
            <div className="family-top no-print">
                <Link to="/recipes" className="back">← {t("All recipes")}</Link>
                <MoreButton title={recipe.name}>
                    <Link className="button" to={"/recipes/" + recipe.id + "/cook"}>{t("Full screen, for making it")}</Link>
                    <button className="secondary" onClick={() => window.print()}>{t("Print")}</button>
                    {canEdit && <button className="danger" onClick={remove}>{t("Delete recipe")}</button>}
                </MoreButton>
            </div>
            {/* With a picture: the picture big and centered, the name under it */}
            <div className={"recipe-title" + (recipe.photo ? " with-picture" : "")}>
                <RecipePhoto recipe={recipe} readOnly={!canEdit} />
                <div>
                    <RecipeTitle recipe={recipe} readOnly={!canEdit} />
                    <p className="muted family-sub">
                        <Serves recipe={recipe} canEdit={canEdit} />
                        {addedBy && !personal && <span>{t("Added by {name}", { name: addedBy })}</span>}
                    </p>
                </div>
            </div>

            {/* In the grid there's nothing to edit: switch back to the list for the pencils. Printing is always the list */}
            <GridSwitch grid={grid} />
            {canEdit && <GridMaker recipe={recipe} />}
            {asGrid && (
                <section className="card no-print">
                    <RecipeGrid grid={grid} step={(s) => stepText(shownDirections(grid.steps[s]))}
                        ingredient={(id) => <LineWords recipe={recipe} line={lines.find((l) => l.id === id)!} />} />
                </section>
            )}
            <div className={asGrid ? "print-only" : "family-parts"}>
            <RecipeLines key={"lines" + round} recipe={recipe} lines={lines} readOnly={!canEdit} />
            <EditableCard key={"directions" + round} title={t("Directions")} value={cookWords(recipe, recipe.directions)} canEdit={canEdit} rows={8}
                empty={t("Add directions")} placeholder={t("Shake hard with ice. Double strain into a chilled coupe…")}
                onSave={(typed) => saveRecipeWords(recipe, "directions", typed)} className="directions" />
            </div>
            {(recipe.description || canEdit) && (
                <EditableCard key={"notes" + round} title={t("Notes")} value={cookWords(recipe, recipe.description)} canEdit={canEdit} rows={3}
                    empty={t("Add a note: where it's from, tips")} placeholder={t("Where it's from, what you'd tweak, who it's for.")}
                    onSave={(typed) => saveRecipeWords(recipe, "description", typed)} />
            )}

            {!canEdit && (
                <div className="recipe-bottom-actions no-print">
                    <p className="muted small">
                        {addedBy ? t("This is {name}'s recipe, so you can't change it.", { name: addedBy }) : t("Someone else added this recipe, so you can't change it.")}
                        {" "}{t("Want it your way? Make your own version.")}
                    </p>
                    <div className="button-row">
                        <button onClick={myVersion}>{t("Make my version")}</button>
                    </div>
                </div>
            )}
            {canEdit && <SaveBar recipe={recipe} onDiscard={() => setRound(round + 1)} />}
        </div>
    );
}

// "Serves 8": tap to change it (a number box), Enter or tap away to save
function Serves({ recipe, canEdit }: { recipe: Recipe; canEdit: boolean }) {
    const [editing, setEditing] = useState(false);
    const shown = recipe.yieldUnit === "serving" && recipe.yieldAmount > 1 ? t("Serves {n}", { n: formatFraction(recipe.yieldAmount) }) : "";
    if (!canEdit) return shown ? <span>{shown}</span> : null;
    if (editing) {
        return (
            <span className="serves-edit">{t("Serves")}{" "}
                <AmountInput value={recipe.yieldUnit === "serving" ? recipe.yieldAmount : null} allowBlank className="qty-input" ariaLabel={t("Serves")} autoFocus
                    onSave={(v) => { if (v !== null && v > 0) updateRecipe(recipe.id, { yieldAmount: v, yieldUnit: "serving" }); setEditing(false); }} />
            </span>
        );
    }
    return (
        <button className="link-button serves-button" onClick={() => setEditing(true)}>
            {shown || "+ " + t("How many it serves")}
        </button>
    );
}

// A card of text (directions, notes) with a pencil: tap it to edit in place, Done to save
function EditableCard({ title, value, canEdit, empty, placeholder, rows, onSave, className = "" }: {
    title: string; value: string; canEdit: boolean; empty: string; placeholder: string; rows: number;
    onSave: (value: string) => void | Promise<void>; className?: string;
}) {
    const [text, setText] = useState<string | null>(null);     // null = not editing
    const [saving, setSaving] = useState(false);               // being read from Spanish
    const editing = text !== null;
    useUnsavedForm(text !== null && text.trim() !== value, done);
    async function done(): Promise<boolean> {
        if (saving) return true;        // already on its way
        if (text !== null && text.trim() !== value) {
            setSaving(true);
            await onItsWay(Promise.resolve(onSave(text.trim())));
            setSaving(false);
        }
        setText(null);
        return true;
    }
    return (
        <section className="card editable-card">
            <div className="editable-head">
                <h2>{title}</h2>
                {canEdit && !editing && value && (
                    <button className="pencil no-print" aria-label={t("Edit {name}", { name: title })} onClick={() => setText(value)}><PencilIcon /></button>
                )}
            </div>
            {editing ? (
                <div className="editable-body">
                    <textarea rows={rows} value={text} placeholder={placeholder} autoFocus aria-label={title} onChange={(e) => setText(e.target.value)} />
                    <div className="button-row">
                        <button onClick={() => void done()} disabled={saving}>{saving ? t("Saving…") : t("Done")}</button>
                        <button className="link-button" disabled={saving} onClick={() => setText(null)}>{t("Cancel")}</button>
                    </div>
                </div>
            ) : value ? (
                <p className={className}>{shownDirections(value)}</p>
            ) : canEdit ? (
                <button className="link-button small no-print" onClick={() => setText("")}>+ {empty}</button>
            ) : null}
        </section>
    );
}


// Who sees this recipe, right under its name (archiving is in the ⋯ menu)
//     ARCHIVED  a banner with "Bring it back"; off the list, staff can't see it
//     ELSE      the "Staff can see it" / "Managers only" switch
function WhoSees({ recipe }: { recipe: Recipe }) {
    if (recipe.archived) {
        return (
            <section className="card archived-banner no-print">
                <span><strong>{t("Archived.")}</strong> {t("It's off your recipe list, and staff can't see it.")}</span>
                <button className="secondary" onClick={() => { updateRecipeNow(recipe.id, { archived: false }); toast(t("Back on the list"), { sub: recipe.name }); }}>{t("Bring it back")}</button>
            </section>
        );
    }
    return <StaffSwitch on={recipe.staffCanSee !== false} onChange={(staffCanSee) => updateRecipeNow(recipe.id, { staffCanSee })} />;
}


// Under a house recipe, for staff: whose it is, and why there's no print or copy
function HouseNote() {
    const name = useSession().place?.name ?? t("the bar");
    return (
        <p className="house-note muted small">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>
            {" "}{t("House recipe of {name}. It stays with the bar, so it can't be copied or printed.", { name })}
        </p>
    );
}




// Opens the recipe full screen, for making it (pages/CookView.tsx)
export function CookButton({ recipeId }: { recipeId: string }) {
    return (
        <Link to={"/recipes/" + recipeId + "/cook"} className="icon-circle no-print" aria-label={t("Full screen")} title={t("Full screen, for making it")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5" /></svg>
        </Link>
    );
}
