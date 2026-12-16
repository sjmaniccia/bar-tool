// ===== DraftCard.tsx =====
// One recipe that was just read (from a photo or typed in), to check before it's saved.
// Used by pages/ScanRecipes.tsx and pages/TypeRecipe.tsx.
//     someone checking in Spanish reads the cook's own words; the boxes a pencil opens hold
//     the English that will be saved, with what was written under it

import { Link } from "react-router";
import { useDb } from "../../data/storage";
import { draftLineName, draftWords, type IngredientHow, type RecipeDraft, type RecipeDraftLine } from "../../data/recipeScan";
import { countWordSaved, countWordShown, lineText, measureText, unitLabel } from "../../data/lineText";
import { shownDirections } from "../../data/measure";
import { measures } from "../../measures";
import { findById, formatFraction, formatMoney } from "../../data/utils";
import { PURCHASE_UNITS, YIELD_UNITS } from "../../data/units";
import type { Ingredient, RecipeType } from "../../data/types";
import AmountInput from "../AmountInput";
import PencilIcon from "../PencilIcon";
import { t } from "../../language";
import { Fold } from "../Presence";

const NEW = "__new";
const TYPES: RecipeType[] = ["Cocktail", "Dish", "Beer", "Prep"];

const HOW_TAG: Partial<Record<IngredientHow, { text: string; className: string; title: string }>> = {
    suggested: { text: "check", className: "tag", title: "A close match. Make sure it's the right ingredient." },
    new: { text: "new", className: "tag", title: "Not in Agave yet. It'll be added when you save." }
};

// A line added by hand when the scan missed one
export function blankLine(): RecipeDraftLine {
    return {
        scanned: { amount: null, unit: "", countWord: "", unitGuessed: false, name: "", note: "" },
        amount: null, unit: "", countWord: "", note: "", checkCount: false,
        ingredientId: null, newName: "", how: "new"
    };
}

interface DraftCardProps {
    draft: RecipeDraft;
    recipesOnly: boolean;
    ingredientOptions: Ingredient[];
    onChange: (change: Partial<RecipeDraft>) => void;
    onLine: (index: number, change: Partial<RecipeDraftLine>) => void;
    onRemoveLine: (index: number) => void;
    onAddLine: () => void;
}

// The recipe as it'll read: picture, name, serves, lines, directions
//     a pencil on the header opens the recipe's details; a pencil on a line opens that line
//     only one thing is open at a time (open: -1 = details, 0.. = a line, null = nothing)
export function DraftCard({ draft: d, recipesOnly, ingredientOptions, onChange, onLine, onRemoveLine, onAddLine }: DraftCardProps) {
    const db = useDb();
    const detailsOpen = d.open === -1;
    const sub = [
        !d.typed && t("Page {n}", { n: d.page }),
        !recipesOnly && t(d.type),
        d.yieldUnit === "serving" && d.yieldAmount > 1 && t("Serves {n}", { n: formatFraction(d.yieldAmount) }),
        d.type === "Prep" && t("Makes {amount}", { amount: measureText(d.yieldAmount, d.yieldUnit) }),
        !recipesOnly && d.menuPrice !== null && formatMoney(d.menuPrice),
        !recipesOnly && draftWords(d, d.glass),
        !recipesOnly && d.garnish && t("Garnish") + ": " + draftWords(d, d.garnish)
    ].filter(Boolean).join(" · ");

    return (
        <section className={"card recipe-scan" + (d.include ? "" : " left-out")}>
            <div className="recipe-scan-head">
                {!d.typed && <input type="checkbox" checked={d.include} onChange={(e) => onChange({ include: e.target.checked })} aria-label={t("Save {name}", { name: d.name })} />}
                {d.photo
                    ? <img className="recipe-scan-thumb" src={d.photo} alt={t("Picture of {name}", { name: d.name })} />
                    : !d.typed && <span className="recipe-scan-thumb empty" aria-hidden="true" />}
                <div className="recipe-scan-title">
                    <strong>{d.name}</strong>
                    <span className="muted small">{sub}</span>
                </div>
                <button type="button" className="pencil" aria-label={t("Edit {name}", { name: d.name })} aria-expanded={detailsOpen}
                    onClick={() => onChange({ open: detailsOpen ? null : -1 })}><PencilIcon /></button>
            </div>

            {d.duplicateOf && (
                <p className="warn small recipe-scan-dup">
                    {t("You already have this one:")} <Link to={"/recipes/" + d.duplicateOf}>{findById(db.recipes, d.duplicateOf)?.name}</Link>.{" "}
                    {d.include ? t("This one will be saved with a different name.") : t("Tick it to save this one too.")}
                </p>
            )}

            <Fold open={detailsOpen}>
                <div className="line-editor">
                    <label><span className="small muted">{t("Name")}</span>
                        <input value={d.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
                    {!recipesOnly && (
                        <label><span className="small muted">{t("Type")}</span>
                            <select value={d.type} onChange={(e) => onChange({ type: e.target.value as RecipeType })}>
                                {TYPES.map((type) => <option key={type} value={type}>{t(type)}</option>)}
                            </select></label>
                    )}
                    {d.type === "Prep" ? (
                        <label><span className="small muted">{t("Batch makes")}</span>
                            <span className="recipe-scan-yield">
                                <AmountInput value={d.yieldAmount} className="qty-input" ariaLabel={t("Batch size")} onSave={(v) => v !== null && onChange({ yieldAmount: v })} />
                                <select value={d.yieldUnit} aria-label={t("Batch unit")} onChange={(e) => onChange({ yieldUnit: e.target.value })}>
                                    {YIELD_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                                </select>
                            </span></label>
                    ) : (
                        <label><span className="small muted">{t("Serves")}</span>
                            <AmountInput value={d.yieldAmount} className="qty-input" ariaLabel={t("Serves")} onSave={(v) => v !== null && v > 0 && onChange({ yieldAmount: v, yieldUnit: "serving" })} /></label>
                    )}
                    {!recipesOnly && (
                        <>
                            <label><span className="small muted">{t("Glass")}</span>
                                <input value={d.glass} onChange={(e) => onChange({ glass: e.target.value })} /></label>
                            <label><span className="small muted">{t("Garnish")}</span>
                                <input value={d.garnish} onChange={(e) => onChange({ garnish: e.target.value })} /></label>
                            <label><span className="small muted">{t("Menu price")}</span>
                                <AmountInput value={d.menuPrice} money allowBlank placeholder="—" ariaLabel={t("Menu price")} onSave={(menuPrice) => onChange({ menuPrice })} /></label>
                        </>
                    )}
                    <label className="line-editor-wide"><span className="small muted">{t("Directions")}</span>
                        <textarea rows={4} value={d.directions} onChange={(e) => onChange({ directions: e.target.value })} /></label>
                    <div className="line-editor-actions line-editor-wide">
                        {d.photo && <button type="button" className="link-button" onClick={() => onChange({ photo: "", photoBlob: null })}>{t("Don't keep the picture")}</button>}
                        <button type="button" onClick={() => onChange({ open: null })}>{t("Done")}</button>
                    </div>
                </div>
            </Fold>

            <ul className="recipe-scan-lines">
                {d.lines.map((line, i) => (
                    <DraftLine key={i} draft={d} line={line} open={d.open === i} recipesOnly={recipesOnly} ingredientOptions={ingredientOptions}
                        onToggle={() => onChange({ open: d.open === i ? null : i })}
                        onChange={(change) => onLine(i, change)}
                        onRemove={() => onRemoveLine(i)} />
                ))}
            </ul>
            <button type="button" className="link-button small recipe-scan-add" onClick={onAddLine}>+ {t("Add a line")}</button>

            {d.directions && <p className="recipe-scan-directions">{shownDirections(draftWords(d, d.directions))}</p>}
        </section>
    );
}

interface DraftLineProps {
    draft: RecipeDraft;
    line: RecipeDraftLine;
    open: boolean;
    recipesOnly: boolean;
    ingredientOptions: Ingredient[];
    onToggle: () => void;
    onChange: (change: Partial<RecipeDraftLine>) => void;
    onRemove: () => void;
}

// One ingredient line: reads as written ("2 onions, chopped"), a pencil opens it
//     unit? -> opens the line; Done (or changing the amount or unit) clears the question
function DraftLine({ draft, line, open, recipesOnly, ingredientOptions, onToggle, onChange, onRemove }: DraftLineProps) {
    const name = draftLineName(line);
    const tag = recipesOnly ? undefined : HOW_TAG[line.how];
    const counted = line.unit === "each";
    return (
        <li className={"recipe-scan-line" + (open ? " open" : "")}>
            <div className="recipe-scan-line-row">
                <span className="recipe-scan-line-text">{lineText({ ...line, note: draftWords(draft, line.note) }, draftWords(draft, name) || t("(no name)"))}</span>
                {line.typedAmount && measures() === "us" && !open && <span className="muted small">{t("from {amount}", { amount: line.typedAmount })}</span>}
                {line.checkCount && !open && (
                    <button type="button" className="tag warn-tag count-check" title={t("No unit was written. Tap to pick one, or keep it as a count.")}
                        onClick={onToggle}>{t("unit?")}</button>
                )}
                {tag && <span className={tag.className} title={t(tag.title)}>{t(tag.text)}</span>}
                <button type="button" className="pencil" aria-label={t("Edit {name}", { name: draftWords(draft, name) || t("(no name)") })} aria-expanded={open} onClick={onToggle}><PencilIcon /></button>
            </div>
            <Fold open={open}>
                <div className="line-editor">
                    <label><span className="small muted">{t("Amount")}</span>
                        <AmountInput value={line.amount} allowBlank placeholder="—" className="qty-input" ariaLabel={t("Amount")}
                            onSave={(amount) => onChange({ amount, unit: amount === null ? "" : line.unit || "each", checkCount: false })} /></label>
                    <label><span className="small muted">{t("Unit")}</span>
                        <select value={line.unit} aria-label={t("Unit")} onChange={(e) => onChange({ unit: e.target.value, checkCount: false })}>
                            <option value="">—</option>
                            {PURCHASE_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                        </select></label>
                    {counted && (
                        <label><span className="small muted">{t("Of what (optional)")}</span>
                            <input defaultValue={countWordShown(line.countWord)} placeholder={t("clove, can, stick")} onChange={(e) => onChange({ countWord: countWordSaved(e.target.value), checkCount: false })} /></label>
                    )}
                    {recipesOnly ? (
                        <label className="line-editor-wide"><span className="small muted">{t("Ingredient")}</span>
                            <input value={line.newName} onChange={(e) => onChange({ newName: e.target.value, ingredientId: null, how: "new" })} /></label>
                    ) : (
                        <label className="line-editor-wide"><span className="small muted">{t("Ingredient")}</span>
                            <select aria-label={t("Ingredient")} value={line.ingredientId ?? NEW}
                                onChange={(e) => onChange(e.target.value === NEW
                                    ? { ingredientId: null, how: "new" }
                                    : { ingredientId: e.target.value, how: "picked" })}>
                                <option value={NEW}>{t("New: {name}", { name: line.newName || "…" })}</option>
                                {ingredientOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                            </select>
                            {line.ingredientId === null && (
                                <input value={line.newName} aria-label={t("New ingredient name")} placeholder={t("Name")}
                                    onChange={(e) => onChange({ newName: e.target.value })} />
                            )}
                            {(line.scanned.written || line.scanned.name.toLowerCase() !== name.toLowerCase()) && line.scanned.name && <span className="muted small">{t("written: {name}", { name: line.scanned.written || line.scanned.name })}</span>}
                        </label>
                    )}
                    <label className="line-editor-wide"><span className="small muted">{t("Note")}</span>
                        <input value={line.note} placeholder={t("chopped, to taste")} onChange={(e) => onChange({ note: e.target.value })} /></label>
                    <div className="line-editor-actions line-editor-wide">
                        <button type="button" className="link-button danger-link" onClick={onRemove}>{t("Remove line")}</button>
                        <button type="button" onClick={() => { onChange({ checkCount: false }); onToggle(); }}>{t("Done")}</button>
                    </div>
                </div>
            </Fold>
        </li>
    );
}
