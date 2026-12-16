// ===== WasteLog.tsx =====
// Log what's used without being sold: a dropped bottle, a comped round, a returned drink.
// Logged waste is subtracted on the variance report, so it doesn't look like theft,
// and the reasons show where the money goes. The paper sheet can be scanned instead (ScanWaste.tsx).
//
// LOGGING is built for the middle of a shift, one hand, a few seconds:
//     1. type a few letters  ->  the best 8 matches (drinks and dishes, then bottles), the typed part
//        in bold; before typing, what gets logged most here is one tap away (data/wasteSearch.ts)
//     2. how many (- 1 +), and why (one tap: Spill, Comp, Sent back...)
//     3. "Log it"  ->  a toast says what was logged, and it's ready for the next one
// The date is today unless they change it; a note is there if they want one.

import { useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router";
import { cloudEnabled } from "../cloud/client";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { addWaste, deleteWaste, wasteTotal, wasteValue } from "../data/variance";
import { shownLabel } from "../data/inventory";
import { atLeast, findById, formatAmount, formatDate, formatMoney, parseAmount } from "../data/utils";
import { businessDay } from "../data/tonight";
import { matchParts, searchItems, usualItems, wasteItems, type WasteItem } from "../data/wasteSearch";
import { toast } from "../feedback";
import type { WasteReason } from "../data/types";
import { ArtSpill } from "../components/HeaderArt";
import { t } from "../language";

const REASONS: { value: WasteReason; label: string }[] = [
    { value: "spill", label: "Spill" },
    { value: "comp", label: "Comp" },
    { value: "returned", label: "Sent back" },
    { value: "breakage", label: "Broken" },
    { value: "expired", label: "Expired" },
    { value: "other", label: "Other" }
];

const reasonText = (reason: WasteReason) => t(REASONS.find((r) => r.value === reason)?.label ?? "Other");

export default function WasteLog() {
    const db = useDb();
    const staff = useSession().place?.role === "staff";
    // Staff see the last week (what they and the shift logged); managers see everything
    const weekAgo = new Date(Date.now() - 7 * 864e5).toLocaleDateString("en-CA");
    const entries = [...db.wasteEntries].filter((e) => !staff || e.date >= weekAgo).sort((a, b) => b.date.localeCompare(a.date));

    // Totals by reason for the last 30 days
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const recent = entries.filter((e) => e.date >= since);
    const byReason = new Map(REASONS.map((r) => [r.value, recent.filter((e) => e.reason === r.value)] as const)
        .filter(([, list]) => list.length > 0)
        .map(([reason, list]) => [reason, wasteTotal(list)] as const));

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtSpill />
                <div>
                    <h1>{t("Waste log")}</h1>
                    <p className="muted">{staff
                        ? t("Spilled, dropped or comped something? Log it here. Only a manager can change an entry once it's in.")
                        : t("Spills, comps and breakage. Logged waste is taken out of the variance, so it isn't counted as missing.")}</p>
                </div>
                {cloudEnabled && !staff && (
                    <Link className="button secondary" to="/waste/scan">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                        {" "}{t("Scan the paper log")}
                    </Link>
                )}
            </div>

            <QuickLog staff={staff} />

            {!staff && byReason.size > 0 && (
                <div className="stat-row">
                    {REASONS.filter((r) => byReason.has(r.value)).map((r) => (
                        <div key={r.value} className="stat">
                            <span className="stat-label">{t(r.label)}</span>
                            <span className="stat-value">{atLeast(byReason.get(r.value)!.value, byReason.get(r.value)!.unpriced === 0)}</span>
                            <span className="stat-ratio">{t("last 30 days")}</span>
                        </div>
                    ))}
                </div>
            )}

            <section className="card table-card">
                <h2>{staff ? t("Logged lately") : t("Entries")}</h2>
                {entries.length === 0 ? <p className="card-pad muted">{t("Nothing logged yet.")}</p> : (
                    // One line each, readable on a phone: "2 × Gimlet", then why and when; managers also see
                    // the cost and can take an entry out (staff-waste.sql)
                    <ul className="waste-entries">
                        {entries.map((entry) => {
                            const value = wasteValue(entry);
                            const format = findById(db.formats, entry.formatId);
                            const recipe = findById(db.recipes, entry.recipeId);
                            return (
                                <li key={entry.id} className="waste-entry">
                                    <span className="waste-entry-text">
                                        <strong>{formatAmount(entry.quantity)} × {recipe ? recipe.name : format ? shownLabel(format) : "?"}</strong>
                                        <span className="muted small">
                                            {reasonText(entry.reason)} · {formatDate(entry.date)}{entry.note && " · " + entry.note}
                                        </span>
                                    </span>
                                    {!staff && <span className="waste-entry-cost">{value === null ? t("no price") : formatMoney(value)}</span>}
                                    {!staff && <button className="danger icon-button" aria-label={t("Delete entry")} onClick={() => deleteWaste(entry.id)}>✕</button>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
}


// ===== Logging one thing =====

function QuickLog({ staff }: { staff: boolean }) {
    const db = useDb();
    // Worked out fresh each time: the data changes in place as other phones sync (and it's quick)
    const items = wasteItems(db, staff);
    const usual = usualItems(db, items, businessDay());
    const [typed, setTyped] = useState("");
    const [active, setActive] = useState(0);
    // Picked already when it came from Call it ("spilled tito's")
    const handed = (useLocation().state as { pick?: WasteItem } | null)?.pick ?? null;
    const [picked, setPicked] = useState<WasteItem | null>(handed);
    const [amount, setAmount] = useState("1");
    const [reason, setReason] = useState<WasteReason | null>(null);
    const [note, setNote] = useState<string | null>(null);         // null: "+ Add a note" not opened
    const [date, setDate] = useState<string | null>(null);         // null: today
    const [error, setError] = useState("");
    const search = useRef<HTMLInputElement>(null);
    const results = searchItems(items, typed);

    function pick(item: WasteItem) {
        setPicked(item);
        setTyped("");
        setActive(0);
        setError("");
    }

    function reset() {
        setPicked(null);
        setAmount("1");
        setReason(null);
        setNote(null);
        setDate(null);
        setError("");
        setTimeout(() => search.current?.focus(), 0);
    }

    // Up and down to move through the matches, Enter to pick, Escape to clear
    function keys(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === "ArrowDown") { event.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
        else if (event.key === "Enter" && results[active]) { event.preventDefault(); pick(results[active]); }
        else if (event.key === "Escape") setTyped("");
    }

    // - and + by whole ones (never below 1); typing allows halves, like 1/2 or 0.5
    function step(by: number) {
        const now = parseAmount(amount);
        setAmount(String(Math.max(1, (isNaN(now) ? 1 : Math.round(now)) + by)));
    }

    // CHECK the amount is above 0 and there's a reason, then log it and get ready for the next
    function log() {
        if (!picked) return;
        const quantity = parseAmount(amount);
        if (isNaN(quantity) || quantity <= 0) return setError(t("Enter how many, like 1 or 1/2."));
        if (!reason) return setError(t("Pick why it was wasted."));
        addWaste({
            date: date ?? businessDay(), kind: picked.kind,
            recipeId: picked.kind === "recipe" ? picked.id : null,
            formatId: picked.kind === "product" ? picked.id : null,
            quantity, reason, note: (note ?? "").trim()
        });
        toast(t("Logged"), { sub: formatAmount(quantity) + " × " + picked.name + " · " + reasonText(reason), sound: "tick" });
        reset();
    }

    if (picked) {
        return (
            <section className="card waste-log-card">
                <div className="waste-picked">
                    <span className="waste-picked-name">
                        <strong>{picked.name}</strong>
                        <span className="muted small">{picked.sub}</span>
                    </span>
                    <button className="link-button small" onClick={reset}>{t("Change")}</button>
                </div>

                <div className="waste-field">
                    <span className="waste-label">{t("How many")}</span>
                    <div className="stepper">
                        <button type="button" aria-label={t("One less")} onClick={() => step(-1)} disabled={parseAmount(amount) <= 1}>−</button>
                        <input value={amount} inputMode="decimal" aria-label={t("How many")} onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.target.select()} />
                        <button type="button" aria-label={t("One more")} onClick={() => step(1)}>+</button>
                    </div>
                </div>

                <div className="waste-field">
                    <span className="waste-label" id="waste-why">{t("Why")}</span>
                    <div className="reason-chips" role="radiogroup" aria-labelledby="waste-why">
                        {REASONS.map((r) => (
                            <button key={r.value} type="button" role="radio" aria-checked={reason === r.value}
                                className={"reason-chip" + (reason === r.value ? " on" : "")} onClick={() => { setReason(r.value); setError(""); }}>
                                {t(r.label)}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="waste-extras">
                    {note === null
                        ? <button type="button" className="link-button small" onClick={() => setNote("")}>+ {t("Add a note")}</button>
                        : <input className="waste-note" autoFocus value={note} placeholder={t("Birthday table, dropped on restock…")} aria-label={t("Note")} onChange={(e) => setNote(e.target.value)} />}
                    {date === null
                        ? <span className="muted small">{t("Today")} · <button type="button" className="link-button small" onClick={() => setDate(businessDay())}>{t("Change")}</button></span>
                        : <input type="date" value={date} max={businessDay()} aria-label={t("Date")} onChange={(e) => setDate(e.target.value || businessDay())} />}
                </div>

                {error && <p className="error small" role="alert">{error}</p>}
                <button className="waste-log-it" onClick={log} disabled={!reason}>
                    {reason ? t("Log {what}", { what: (amount.trim() || "1") + " × " + picked.name }) : t("Pick why, then log it")}
                </button>
            </section>
        );
    }

    return (
        <section className="card waste-log-card">
            <label className="waste-label" htmlFor="waste-search">{t("What was wasted?")}</label>
            <div className="waste-search">
                <svg className="waste-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                <input id="waste-search" ref={search} type="search" value={typed} autoComplete="off" autoCorrect="off" spellCheck={false}
                    placeholder={t("Type a drink, dish or bottle")} role="combobox" aria-expanded={results.length > 0}
                    aria-controls="waste-results" aria-activedescendant={results[active] ? "waste-result-" + active : undefined}
                    onChange={(e) => { setTyped(e.target.value); setActive(0); }} onKeyDown={keys} />
            </div>

            {typed.trim() !== "" && (results.length > 0 ? (
                <ul className="waste-results" id="waste-results" role="listbox">
                    {results.map((item, i) => (
                        <li key={item.kind + item.id} id={"waste-result-" + i} role="option" aria-selected={i === active}
                            className={"waste-result" + (i === active ? " active" : "")}
                            onMouseDown={(e) => e.preventDefault()} onClick={() => pick(item)} onMouseEnter={() => setActive(i)}>
                            <span className="waste-result-name">
                                {matchParts(item.name, typed).map((part, n) => part.hit ? <strong key={n}>{part.text}</strong> : <span key={n}>{part.text}</span>)}
                            </span>
                            <span className="waste-result-kind">{item.sub}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="muted small waste-none">
                    {t(staff ? "Nothing called “{what}” here. Check the spelling, or ask a manager to add it." : "Nothing called “{what}” here. Check the spelling, or add it under Recipes or Products.", { what: typed.trim() })}
                </p>
            ))}

            {typed.trim() === "" && usual.length > 0 && (
                <div className="waste-usual">
                    <span className="muted small">{t("Logged most here")}</span>
                    <div className="waste-usual-chips">
                        {usual.map((item) => <button key={item.kind + item.id} type="button" className="usual-chip" onClick={() => pick(item)}>{item.name}</button>)}
                    </div>
                </div>
            )}
        </section>
    );
}
