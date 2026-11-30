// ===== RecipeDetail.tsx =====
// One recipe, laid out as:
//     header: picture (add/change), name, and Edit details / Duplicate / Print / Delete
//     yield and labor | training details | cost breakdown
//     costing summary (menu price, ingredient, labor, total, profit, suggested)
//     ingredients table (edit in place, add at the bottom)
// A "Just recipes" place: picture, name, serves, the ingredient lines (pencil to edit),
// notes and directions. No costs, yield/labor or training.

import { containsLine, recipeAllergens } from "../data/allergens";
import type { Recipe, RecipeLine } from "../data/types";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { findById, formatFraction, formatMoney } from "../data/utils";
import { linesFor, summarize, type RecipeSummary } from "../data/costing";
import { deleteRecipe, duplicateRecipe, linesUsingRecipe, makeMyVersion, updateRecipe } from "../data/actions";
import EditDetails from "../components/recipe/EditDetails";
import CostingSummary from "../components/recipe/CostingSummary";
import CostBreakdown from "../components/recipe/CostBreakdown";
import IngredientsTable from "../components/recipe/IngredientsTable";
import AmountInput from "../components/AmountInput";
import RecipePhoto from "../components/recipe/RecipePhoto";
import RecipeLines from "../components/recipe/RecipeLines";
import RecipeTitle from "../components/recipe/RecipeTitle";
import PencilIcon from "../components/PencilIcon";
import { usePersonalBook, useRecipesOnly } from "../data/place";
import { useMyName, useRecipeRights } from "../cloud/names";
import { nameOf } from "../cloud/team";
import { useSession } from "../cloud/session";
import { toast } from "../feedback";
import SpecCard, { PrintButton } from "../components/SpecCard";
import { staffCanSee } from "../data/visibility";
import SendToPlaces, { SEND_ICON, useOtherPlaces } from "../components/SendToPlaces";

export default function RecipeDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { recipeId } = useParams();                       // from the address: #/recipes/<recipeId>
    const [searchParams, setSearchParams] = useSearchParams();
    const editing = searchParams.get("edit") === "1";       // #/recipes/<id>?edit=1 opens the form
    const recipesOnly = useRecipesOnly();
    const staff = useSession().bar?.role === "staff";
    const otherPlaces = useOtherPlaces();
    const [sending, setSending] = useState(false);

    const recipe = findById(db.recipes, recipeId ?? null);
    if (recipe === null || (staff && !staffCanSee(recipe))) {
        return (
            <div className="page">
                <h1>Recipe not found</h1>
                <Link to="/recipes">← All Recipes</Link>
            </div>
        );
    }

    // Staff: the spec card, nothing else (no costs, no editing, no printing: it's the bar's recipe)
    if (staff) {
        return (
            <div className="page spec-book">
                <div className="family-top no-print">
                    <Link to="/recipes" className="back">← Recipes</Link>
                    <CookButton recipeId={recipe.id} />
                </div>
                <SpecCard recipe={recipe} />
                <HouseNote />
            </div>
        );
    }

    // The costs. A loop should be impossible, but show a message instead of crashing if one sneaks in.
    let summary: RecipeSummary | null = null;
    try {
        summary = summarize(recipe);
    } catch {
        summary = null;
    }
    const lines = linesFor(recipe.id);
    const makes = findById(db.ingredients, recipe.producesIngredientId);
    const usedBy = db.recipes.filter((r) => linesFor(r.id).some((l) => l.subRecipeId === recipe.id || l.ingredientId === recipe.producesIngredientId && recipe.producesIngredientId !== null));

    function setEditing(on: boolean) {
        setSearchParams(on ? { edit: "1" } : {});
    }

    function duplicate() {
        const copyId = duplicateRecipe(recipe!.id);
        if (copyId) navigate("/recipes/" + copyId);
    }

    // Delete
    //     IF another recipe uses this one, say so and stop
    //     ELSE ask, delete, and go back to the list
    function remove() {
        if (linesUsingRecipe(recipe!.id) > 0) {
            alert("Another recipe uses " + recipe!.name + ". Remove it there first.");
            return;
        }
        // IF other recipes get an ingredient from this one, warn that they'll switch sources
        const warning = usedBy.length > 0 && makes
            ? "\n\n" + usedBy.map((r) => r.name).join(", ") + " will switch to another source for " + makes.name + "."
            : "";
        if (confirm("Delete " + recipe!.name + "?" + warning) && deleteRecipe(recipe!.id)) {
            navigate("/recipes");
        }
    }

    if (recipesOnly) {
        return <FamilyRecipe recipe={recipe} lines={lines} remove={remove} />;
    }

    return (
        <div className="page recipe-page">
            <Link to="/recipes" className="back no-print">← Recipes</Link>

            <div className="page-header">
                <div className="recipe-title">
                    <RecipePhoto recipe={recipe} />
                    <div>
                    <RecipeTitle recipe={recipe} />
                    <div className="tags">
                        <span className="tag">{recipe.type}</span>
                        {makes && <span className="tag house">makes {makes.name}</span>}
                        {usedBy.length > 0 && <span className="tag">used in {usedBy.map((r) => r.name).join(", ")}</span>}
                    </div>
                    <AllergenLine recipeId={recipe.id} />
                    </div>
                </div>
                {/* Edit details in words (it's the main one); the rest as icons */}
                <div className="button-row recipe-actions no-print">
                    <button className="secondary" onClick={() => setEditing(true)}>Edit details</button>
                    <CookButton recipeId={recipe.id} />
                    <button className="icon-circle" aria-label="Duplicate" title="Duplicate" onClick={duplicate}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 8h12v12H8z M4 16V4h12" /></svg>
                    </button>
                    <PrintButton />
                    {otherPlaces.length > 0 && (
                        <button className="icon-circle" aria-label="Send to another place" title="Send to another place" onClick={() => setSending(true)}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SEND_ICON} /></svg>
                        </button>
                    )}
                    <button className="icon-circle danger-icon" aria-label="Delete" title="Delete" onClick={remove}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6" /></svg>
                    </button>
                </div>
            </div>

            <WhoSees recipe={recipe} />
            {sending && <SendToPlaces recipeId={recipe.id} recipeName={recipe.name} onClose={() => setSending(false)} />}

            {editing && <EditDetails recipe={recipe} onDone={() => setEditing(false)} />}

            {/* Warnings first, so nothing below is misread */}
            {summary === null && (
                <section className="card warn-box">This recipe uses itself somewhere, so it can't be costed. Check its sub-recipes.</section>
            )}
            {summary !== null && summary.missing.length > 0 && (
                <section className="card warn-box">
                    No price yet for <strong>{summary.missing.join(", ")}</strong>. Costs below leave {summary.missing.length === 1 ? "it" : "them"} out
                    until a product is added on <Link to="/products">Products</Link>.
                </section>
            )}

            {/* The build comes first: it's what people open a recipe to see */}
            <IngredientsTable recipe={recipe} lines={lines} />

            {summary !== null && (
                <>
                    <CostingSummary recipe={recipe} summary={summary} />

                    <div className="card-grid">
                        {/* Training details for staff */}
                        <section className="card">
                            <h2>Training</h2>
                            <div className="field"><span className="field-label">Glass</span><span className="field-value">{recipe.glass || "—"}</span></div>
                            <div className="field"><span className="field-label">Garnish</span><span className="field-value">{recipe.garnish || "—"}</span></div>
                            {recipe.description && <p>{recipe.description}</p>}
                            {recipe.directions ? <p className="directions">{recipe.directions}</p>
                                : <p className="muted small">No directions yet. Add them with Edit details.</p>}
                        </section>

                        <CostBreakdown lines={lines} />

                        {/* Yield and labor: labor = wage × minutes, per batch */}
                        <section className="card">
                            <h2>Yield &amp; labor</h2>
                            <div className="field">
                                <span className="field-label">Makes</span>
                                <span className="field-value">{formatFraction(recipe.yieldAmount)} {recipe.yieldUnit}</span>
                            </div>
                            <label className="field">
                                <span className="field-label">Labor wage ($/hr)</span>
                                <AmountInput value={recipe.laborWage} money allowBlank placeholder="20.00"
                                    onSave={(v) => updateRecipe(recipe.id, { laborWage: v })} />
                            </label>
                            <label className="field">
                                <span className="field-label">Labor time (minutes per batch)</span>
                                <AmountInput value={recipe.laborMinutes} allowBlank placeholder="1"
                                    onSave={(v) => updateRecipe(recipe.id, { laborMinutes: v })} />
                            </label>
                            <p className="muted small">
                                Labor per batch {formatMoney(summary.batchLaborCost)}, including in-house preps.
                            </p>
                        </section>
                    </div>
                </>
            )}
        </div>
    );
}


// ===== Just recipes =====
// Reads like a recipe card, and every part is edited where it sits:
//     picture (camera)  name (the title)  "Serves 8" (tap it)        🖨 (print, top right)
//     Ingredients  ✎ per line
//     Directions   ✎
//     Notes        ✎ (where it's from, tips)
//     🗑 Delete recipe (at the very bottom)
// Someone else's recipe: the same page with nothing to edit; at the bottom,
// "Make my version" (a copy that's mine).
interface FamilyProps {
    recipe: Recipe;
    lines: RecipeLine[];
    remove: () => void;
}

const PRINT_ICON = "M7 9V4h10v5 M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2 M7 14h10v6H7z";
const TRASH_ICON = "M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3";

function Icon({ d, size = 20 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d} />
        </svg>
    );
}

function FamilyRecipe({ recipe, lines, remove }: FamilyProps) {
    const navigate = useNavigate();
    const session = useSession();
    const { canEdit, addedBy } = useRecipeRights(recipe);
    const personal = usePersonalBook();     // My recipes: every recipe is yours, no "Added by"
    const myName = useMyName() || nameOf({ name: "", email: session.email });

    function myVersion() {
        const id = makeMyVersion(recipe.id, myName);
        if (id) {
            toast("Your version is ready", { sub: "Change it however you like.", sound: "tick" });
            navigate("/recipes/" + id);
        }
    }

    return (
        <div className="page recipe-page family-recipe">
            <div className="family-top no-print">
                <Link to="/recipes" className="back">← All recipes</Link>
                <span className="button-row">
                    <Link to={"/recipes/" + recipe.id + "/cook"} className="icon-button plain" aria-label="Full screen" title="Full screen, for cooking"><Icon d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5" /></Link>
                    <button className="icon-button plain" aria-label="Print" title="Print" onClick={() => window.print()}><Icon d={PRINT_ICON} /></button>
                </span>
            </div>
            {/* With a picture: the picture big and centered, the name under it */}
            <div className={"recipe-title" + (recipe.photo ? " with-picture" : "")}>
                <RecipePhoto recipe={recipe} readOnly={!canEdit} />
                <div>
                    <RecipeTitle recipe={recipe} readOnly={!canEdit} />
                    <p className="muted family-sub">
                        <Serves recipe={recipe} canEdit={canEdit} />
                        {addedBy && !personal && <span>Added by {addedBy}</span>}
                    </p>
                </div>
            </div>

            <RecipeLines recipe={recipe} lines={lines} readOnly={!canEdit} />
            <EditableCard title="Directions" value={recipe.directions} canEdit={canEdit} rows={8}
                empty="+ Add directions" placeholder="Heat the oven to 350. Melt the butter…"
                onSave={(directions) => updateRecipe(recipe.id, { directions })} className="directions" />
            {(recipe.description || canEdit) && (
                <EditableCard title="Notes" value={recipe.description} canEdit={canEdit} rows={3}
                    empty="+ Add a note: where it's from, tips" placeholder="Grandma's, from the church cookbook. Double it for Thanksgiving."
                    onSave={(description) => updateRecipe(recipe.id, { description })} />
            )}

            {canEdit ? (
                <button className="link-button danger-link family-delete no-print" onClick={remove}>
                    <Icon d={TRASH_ICON} size={16} /> Delete recipe
                </button>
            ) : (
                <div className="recipe-bottom-actions no-print">
                    <p className="muted small">
                        {addedBy ? "This is " + addedBy + "'s recipe" : "Someone else added this recipe"}, so you can't change it.
                        Want it your way? Make your own version.
                    </p>
                    <div className="button-row">
                        <button onClick={myVersion}>Make my version</button>
                    </div>
                </div>
            )}
        </div>
    );
}

// "Serves 8": tap to change it (a number box), Enter or tap away to save
function Serves({ recipe, canEdit }: { recipe: Recipe; canEdit: boolean }) {
    const [editing, setEditing] = useState(false);
    const shown = recipe.yieldUnit === "serving" && recipe.yieldAmount > 1 ? "Serves " + formatFraction(recipe.yieldAmount) : "";
    if (!canEdit) return shown ? <span>{shown}</span> : null;
    if (editing) {
        return (
            <span className="serves-edit">Serves{" "}
                <AmountInput value={recipe.yieldUnit === "serving" ? recipe.yieldAmount : null} allowBlank className="qty-input" ariaLabel="Serves" autoFocus
                    onSave={(v) => { if (v !== null && v > 0) updateRecipe(recipe.id, { yieldAmount: v, yieldUnit: "serving" }); setEditing(false); }} />
            </span>
        );
    }
    return (
        <button className="link-button serves-button" onClick={() => setEditing(true)}>
            {shown || "+ How many it serves"}
        </button>
    );
}

// A card of text (directions, notes) with a pencil: tap it to edit in place, Done to save
function EditableCard({ title, value, canEdit, empty, placeholder, rows, onSave, className = "" }: {
    title: string; value: string; canEdit: boolean; empty: string; placeholder: string; rows: number;
    onSave: (value: string) => void; className?: string;
}) {
    const [text, setText] = useState<string | null>(null);     // null = not editing
    const editing = text !== null;
    function done() {
        if (text !== null && text.trim() !== value) onSave(text.trim());
        setText(null);
    }
    return (
        <section className="card editable-card">
            <div className="editable-head">
                <h2>{title}</h2>
                {canEdit && !editing && value && (
                    <button className="pencil no-print" aria-label={"Edit " + title.toLowerCase()} onClick={() => setText(value)}><PencilIcon /></button>
                )}
            </div>
            {editing ? (
                <div className="editable-body">
                    <textarea rows={rows} value={text} placeholder={placeholder} autoFocus aria-label={title} onChange={(e) => setText(e.target.value)} />
                    <div className="button-row">
                        <button onClick={done}>Done</button>
                        <button className="link-button" onClick={() => setText(null)}>Cancel</button>
                    </div>
                </div>
            ) : value ? (
                <p className={className}>{value}</p>
            ) : canEdit ? (
                <button className="link-button small no-print" onClick={() => setText("")}>{empty}</button>
            ) : null}
        </section>
    );
}


// Who sees this recipe: the staff switch, and archiving
//     ARCHIVED  a banner with "Bring it back"; off the list, staff can't see it
//     ELSE      "Staff can see it" switch, and an Archive link
function WhoSees({ recipe }: { recipe: Recipe }) {
    if (recipe.archived) {
        return (
            <section className="card archived-banner no-print">
                <span><strong>Archived.</strong> It's off your recipe list, and staff can't see it.</span>
                <button className="secondary" onClick={() => { updateRecipe(recipe.id, { archived: false }); toast("Back on the list", { sub: recipe.name }); }}>Bring it back</button>
            </section>
        );
    }
    const shared = recipe.staffCanSee !== false;
    return (
        <div className="who-sees no-print">
            <label className="switch-line">
                <input type="checkbox" role="switch" checked={shared} onChange={(e) => updateRecipe(recipe.id, { staffCanSee: e.target.checked })} />
                <span className="switch" aria-hidden="true" />
                <span>{shared ? "Staff can see it" : "Managers only"}</span>
            </label>
            <button className="link-button" onClick={() => { updateRecipe(recipe.id, { archived: true }); toast("Archived " + recipe.name, { sub: "Staff can't see it. Bring it back from Archived on the recipe list." }); }}>
                Archive
            </button>
        </div>
    );
}


// Under a house recipe, for staff: whose it is, and why there's no print or copy
function HouseNote() {
    const name = useSession().bar?.name ?? "the bar";
    return (
        <p className="house-note muted small">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>
            {" "}House recipe of {name}. It stays with the bar, so it can't be copied or printed.
        </p>
    );
}


// "Contains egg, milk" under a recipe's name; guesses are marked so a manager confirms them
function AllergenLine({ recipeId }: { recipeId: string }) {
    useDb();
    const { list, guessed } = recipeAllergens(recipeId);
    if (list.length === 0) return null;
    return (
        <p className="allergen-line small">
            {containsLine(list)}
            {guessed.length > 0 && <span className="muted"> ({guessed.map((g) => g.toLowerCase()).join(", ")} guessed from ingredient names: confirm on the ingredient)</span>}
        </p>
    );
}


// Opens the recipe full screen, for making it (pages/CookView.tsx)
export function CookButton({ recipeId }: { recipeId: string }) {
    return (
        <Link to={"/recipes/" + recipeId + "/cook"} className="icon-circle no-print" aria-label="Full screen" title="Full screen, for making it">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5" /></svg>
        </Link>
    );
}
