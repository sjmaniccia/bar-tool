// ===== SalesList.tsx =====
// Upload a sales report from the POS (a CSV "product mix" or "item sales" export).
//     1. Pick the file -> the columns are guessed from their headers
//     2. Check the guesses and the dates it covers
//     3. Import -> items that match a recipe by name are matched; the rest you match once
// Every POS can export this. Toast and Square can also be connected directly (ToastCard, SquareCard),
// so sales come in by themselves.

import { useState } from "react";
import { useSession } from "../cloud/session";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { findColumn, parseCsv, parseMoney } from "../data/csv";
import { addOnsSeen, isAnswered } from "../data/addOns";
import { deleteSalesImport, importSales, isIgnored, isRefundOnly, needsMatch, netSales, type ParsedSale } from "../data/variance";
import { formatDate, formatMoney, today } from "../data/utils";
import SquareCard from "../components/SquareCard";
import ToastCard from "../components/ToastCard";
import { ArtSales } from "../components/HeaderArt";
import { t } from "../language";
import Phrase from "../components/Phrase";

interface Draft {
    fileName: string;
    headers: string[];
    rows: string[][];
    item: number;
    quantity: number;
    revenue: number;
    startDate: string;
    endDate: string;
}

export default function SalesList() {
    const db = useDb();
    const placeId = useSession().place?.id ?? "";
    const navigate = useNavigate();
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState("");

    // WHEN a file is picked: read it, take the first row as headers, guess the columns
    async function pick(file: File | undefined) {
        setError("");
        if (!file) return;
        const rows = parseCsv(await file.text());
        if (rows.length < 2) return setError(t("That file has no rows to import."));
        const headers = rows[0];
        setDraft({
            fileName: file.name,
            headers,
            rows: rows.slice(1),
            item: Math.max(0, findColumn(headers, ["item", "menu item", "item name", "name", "product"])),
            quantity: findColumn(headers, ["quantity", "qty", "sold", "count", "items sold"]),
            revenue: findColumn(headers, ["net sales", "sales", "revenue", "amount", "total", "gross sales"]),
            startDate: today(),
            endDate: today()
        });
    }

    // The rows as sales, skipping totals and rows with no quantity
    function parsed(d: Draft): ParsedSale[] {
        return d.rows
            .map((row) => ({
                itemName: (row[d.item] ?? "").trim(),
                quantity: d.quantity === -1 ? NaN : parseMoney(row[d.quantity] ?? ""),
                revenue: d.revenue === -1 ? 0 : parseMoney(row[d.revenue] ?? "") || 0
            }))
            .filter((s) => s.itemName !== "" && !/^(total|grand total|subtotal)$/i.test(s.itemName) && !isNaN(s.quantity));
    }

    function save() {
        if (draft === null) return;
        if (draft.quantity === -1) return setError(t("Pick the column with how many were sold."));
        if (draft.endDate < draft.startDate) return setError(t("The last day can't be before the first day."));
        const sales = parsed(draft);
        if (sales.length === 0) return setError(t("No rows had an item name and a quantity."));
        const id = importSales(draft.fileName, draft.startDate, draft.endDate, sales);
        setDraft(null);
        navigate("/sales/" + id);
    }

    const imports = [...db.salesImports].sort((a, b) => b.endDate.localeCompare(a.endDate));

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtSales />
                <div>
                    <h1>{t("Sales")}</h1>
                    <p className="muted"><Phrase text={t("Import what your POS sold. It's what turns counts into \"sold vs used\" on the [Variance] report.")} links={["/reports"]} /></p>
                </div>
            </div>

            {/* A fresh card for each location, so one never shows another's connection */}
            <ToastCard key={"toast-" + placeId} />
            <SquareCard key={"square-" + placeId} />

            <section className="card">
                <h2>{t("Import a sales report")}</h2>
                <p className="muted small">
                    {t("In your POS, export item sales (Toast: Product Mix; Square: Item Sales) as a CSV for the days between two counts.")}
                </p>
                <input type="file" accept=".csv,text/csv" aria-label={t("Sales CSV file")} onChange={(e) => pick(e.target.files?.[0])} />
                {error && <p className="error">{error}</p>}

                {draft && (
                    <div className="import-draft">
                        <div className="form-grid four">
                            <ColumnPick label={t("Item name")} headers={draft.headers} value={draft.item} onChange={(item) => setDraft({ ...draft, item })} />
                            <ColumnPick label={t("Quantity sold")} headers={draft.headers} value={draft.quantity} onChange={(quantity) => setDraft({ ...draft, quantity })} />
                            <ColumnPick label={t("Sales $ (optional)")} headers={draft.headers} value={draft.revenue} optional onChange={(revenue) => setDraft({ ...draft, revenue })} />
                            <div />
                            <label className="form-field"><span>{t("First day")}</span>
                                <input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></label>
                            <label className="form-field"><span>{t("Last day")}</span>
                                <input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} /></label>
                        </div>
                        <p className="muted small">{t("Preview: first rows as they'll be imported")}</p>
                        <table className="table compact">
                            <thead><tr><th>{t("Item")}</th><th className="num">{t("Sold")}</th><th className="num">{t("Sales")}</th></tr></thead>
                            <tbody>
                                {parsed(draft).slice(0, 5).map((s, i) => (
                                    <tr key={i}><td>{s.itemName}</td><td className="num">{s.quantity}</td><td className="num">{formatMoney(s.revenue)}</td></tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="button-row">
                            <button onClick={save}>{t("Import {n} rows", { n: parsed(draft).length })}</button>
                            <button className="secondary" onClick={() => setDraft(null)}>{t("Cancel")}</button>
                        </div>
                    </div>
                )}
            </section>

            <section className="card table-card">
                <h2>{t("Imported reports")}</h2>
                {imports.length === 0 ? <p className="card-pad muted">{t("Nothing imported yet.")}</p> : (
                    <table className="table stack">
                        <thead><tr><th>{t("Report")}</th><th>{t("Days")}</th><th className="num">{t("Items")}</th><th className="num">{t("Sales")}</th><th className="num">{t("To match")}</th><th></th></tr></thead>
                        <tbody>
                            {imports.map((imp) => {
                                const lines = db.salesLines.filter((l) => l.importId === imp.id);
                                // Items to match, and register add-ons to answer
                                const unmatched = lines.filter(needsMatch).length + addOnsSeen(lines.filter((l) => !isIgnored(l))).filter((a) => !isAnswered(a.answer)).length;
                                return (
                                    <tr key={imp.id} className="clickable" onClick={() => navigate("/sales/" + imp.id)}>
                                        <td><Link to={"/sales/" + imp.id} onClick={(e) => e.stopPropagation()}>{imp.name}</Link></td>
                                        <td>{t("{from} to {to}", { from: formatDate(imp.startDate), to: formatDate(imp.endDate) })}</td>
                                        <td data-label={t("Items")} className="num">{lines.filter((l) => !isRefundOnly(l)).length}</td>
                                        <td data-label={t("Sales")} className="num">{formatMoney(lines.filter((l) => !isIgnored(l)).reduce((s, l) => s + netSales(l), 0))}</td>
                                        <td data-label={t("To match")} className={"num" + (unmatched > 0 ? " warn" : "")}>{unmatched}</td>
                                        <td data-remove="" className="num"><button className="danger icon-button" aria-label={t("Delete import")}
                                            onClick={(e) => { e.stopPropagation(); if (confirm(t("Delete this sales report?"))) deleteSalesImport(imp.id); }}>✕</button></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}

// A dropdown of the file's column headers
function ColumnPick({ label, headers, value, optional = false, onChange }: { label: string; headers: string[]; value: number; optional?: boolean; onChange: (i: number) => void }) {
    return (
        <label className="form-field">
            <span>{label}</span>
            <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
                {optional && <option value={-1}>{t("None")}</option>}
                {!optional && value === -1 && <option value={-1}>{t("Pick a column…")}</option>}
                {headers.map((h, i) => <option key={i} value={i}>{h || t("Column {n}", { n: i + 1 })}</option>)}
            </select>
        </label>
    );
}
