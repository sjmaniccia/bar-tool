// ===== AddOnsCard.tsx =====
// The register's add-ons on a sales report ("Double", "Make it Tito's"), and what each one does.
// Answered once per name, it counts on every drink and every report after (data/addOns.ts).
// Unanswered ones are marked, like unmatched items. The most used are on top.

import { addOnsSeen, answerAddOn, isAnswered, type AddOnAnswer, type AddOnSeen } from "../data/addOns";
import { unitLabel } from "../data/lineText";
import { useDb } from "../data/storage";
import type { AddOn, SalesLine } from "../data/types";
import { t } from "../language";
import AmountInput from "./AmountInput";

const UNITS = ["fl oz", "ml", "each"];      // a pour, or a count (a can of Red Bull)

export default function AddOnsCard({ lines }: { lines: SalesLine[] }) {
    const seen = addOnsSeen(lines);
    if (seen.length === 0) return null;
    const open = seen.filter((s) => !isAnswered(s.answer)).length;

    return (
        <section className="card">
            <h2>{t("Add-ons")}</h2>
            <p className="muted small">
                {t("Doubles, upgrades and extras from the register. Answer each one once and it counts on every drink, so a double doesn't look like missing liquor.")}
            </p>
            {open > 0 && <p><span className="tag warn-tag">{t(open === 1 ? "1 to answer" : "{n} to answer", { n: open })}</span></p>}
            <ul className="plain-list add-ons">
                {seen.map((s) => <AddOnRow key={s.name.toLowerCase()} seen={s} />)}
            </ul>
        </section>
    );
}

function AddOnRow({ seen }: { seen: AddOnSeen }) {
    const db = useDb();
    const answer = seen.answer;
    const ingredients = [...db.ingredients].sort((a, b) => a.name.localeCompare(b.name));
    const drinks = seen.drinks.slice(0, 3).join(", ") + (seen.drinks.length > 3 ? "…" : "");

    // Change part of the answer, keeping the rest
    function save(change: Partial<AddOnAnswer>) {
        const base: AddOnAnswer = answer ?? { action: "ignore", ingredientId: null, amount: null, unit: "fl oz" };
        answerAddOn(seen.name, { action: base.action, ingredientId: base.ingredientId, amount: base.amount, unit: base.unit || "fl oz", ...change });
    }

    // A new kind of answer starts fresh: what it was swapped to isn't what it adds
    function pick(action: string) {
        if (action === "") answerAddOn(seen.name, null);
        else save({ action: action as AddOn["action"], ingredientId: null, amount: null });
    }

    const ingredientPick = (label: string) => (
        <select value={answer?.ingredientId ?? ""} aria-label={label} onChange={(e) => save({ ingredientId: e.target.value || null })}>
            <option value="">{label}</option>
            {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
    );
    const amountPick = (blank: string | undefined) => (
        <span className="add-on-amount">
            <AmountInput value={answer?.amount ?? null} allowBlank={blank !== undefined} placeholder={blank} className="qty-input"
                ariaLabel={t("Amount")} onSave={(amount) => save({ amount: amount !== null && amount > 0 ? amount : null })} />
            <select value={answer?.unit || "fl oz"} aria-label={t("Unit")} onChange={(e) => save({ unit: e.target.value })}>
                {UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
            </select>
        </span>
    );

    return (
        <li className={isAnswered(answer) ? "" : "needs-match"}>
            <div className="add-on-name">
                <strong>{seen.name}</strong>
                <div className="muted small">{t("{n} on {drinks}", { n: seen.count, drinks })}</div>
            </div>
            <div className="button-row">
                <select value={answer?.action ?? ""} aria-label={t("What {name} does", { name: seen.name })} onChange={(e) => pick(e.target.value)}>
                    <option value="">{t("Not answered…")}</option>
                    <option value="more">{t("More of the drink's liquor")}</option>
                    <option value="swap">{t("Swaps the liquor")}</option>
                    <option value="adds">{t("Adds something")}</option>
                    <option value="ignore">{t("Nothing we count")}</option>
                </select>
                {answer?.action === "more" && amountPick(t("Same pour"))}
                {answer?.action === "swap" && ingredientPick(t("Swaps to…"))}
                {answer?.action === "adds" && <>{amountPick(undefined)}{ingredientPick(t("Adds…"))}</>}
            </div>
        </li>
    );
}
