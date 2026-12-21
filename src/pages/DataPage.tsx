// ===== DataPage.tsx =====
// Backup, restore, exports and the products spreadsheet import, all in one place.
//     Backup     download everything as one file (signed in, it's also kept on the server; this copy is theirs)
//     Restore    pick a backup -> see what's in it -> replace everything
//     Exports    CSVs for the accountant or a spreadsheet
//     Import     a products sheet -> preview -> add or update the library

import PageTop from "../components/PageTop";
import { useState } from "react";
import { Link } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { download, parseCsv } from "../data/csv";
import {
    backupFileName, backupJson, countCsv, importProductRows, productsCsv, readBackup, readProductRows, recipesCsv,
    othersTraining, restoreBackup, rowBuyText, templateCsv, type BackupPreview, type ImportResult, type ProductRow
} from "../data/backup";
import { formatDate, formatMoney, today } from "../data/utils";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { countText, unitText } from "../data/lineText";

export default function DataPage() {
    const db = useDb();
    const signedIn = useSession().mode === "ready";
    const [backup, setBackup] = useState<BackupPreview | null>(null);
    const [backupError, setBackupError] = useState("");
    const [restored, setRestored] = useState<"all" | "mostly" | null>(null);
    const [rows, setRows] = useState<ProductRow[] | null>(null);
    const [importError, setImportError] = useState("");
    const [imported, setImported] = useState<ImportResult | null>(null);

    const closed = db.stockCounts.filter((c) => c.status === "closed").sort((a, b) => b.countedAt.localeCompare(a.countedAt));
    const [countId, setCountId] = useState(closed[0]?.id ?? "");

    // WHEN a backup file is picked: read it and show what's inside (nothing changes yet)
    async function pickBackup(file: File | undefined) {
        setBackupError("");
        setRestored(null);
        if (!file) return;
        const result = readBackup(await file.text());
        if (typeof result === "string") setBackupError(result);
        else setBackup(result);
    }

    function restore() {
        if (backup === null) return;
        setRestored(othersTraining(backup) ? "mostly" : "all");
        restoreBackup(backup);
        setBackup(null);
    }

    // WHEN a products sheet is picked: read and check every row
    async function pickProducts(file: File | undefined) {
        setImportError("");
        setImported(null);
        if (!file) return;
        const result = readProductRows(parseCsv(await file.text()));
        if (typeof result === "string") setImportError(result);
        else setRows(result);
    }

    function runImport() {
        if (rows === null) return;
        setImported(importProductRows(rows));
        setRows(null);
    }

    const good = rows?.filter((r) => r.status !== "error").length ?? 0;
    const count = db.stockCounts.find((c) => c.id === countId) ?? null;

    return (
        <div className="page">
            <PageTop title={t("Data")} sub={t(signedIn
                ? "Your data is saved to your account. Keep a copy, take it to a spreadsheet, or bring a price list in."
                : "Your data lives in this browser. Back it up, take it to a spreadsheet, or bring a price list in.")} />

            <section className="card">
                <h2>{t("Backup")}</h2>
                <p className="muted small">{t("One file with everything: recipes, products, counts, invoices, sales. Keep a copy somewhere safe.")}</p>
                <div className="button-row">
                    <button onClick={() => download(backupFileName(), backupJson(), "application/json")}>{t("Download backup")}</button>
                </div>

                <h3>{t("Restore from a backup")}</h3>
                <p className="muted small">{t("This replaces everything here with what's in the file.")}</p>
                <input type="file" accept=".json,application/json" aria-label={t("Backup file")} onChange={(e) => pickBackup(e.target.files?.[0])} />
                {backupError && <p className="error">{backupError}</p>}
                {restored && <p className="success">{t(restored === "all" ? "Restored. Everything now matches the backup." : "Restored. Everyone else's training stayed as it was.")}</p>}
                {backup && (
                    <div className="import-draft">
                        <p>
                            {backup.savedAt ? t("Saved {day}.", { day: formatDate(backup.savedAt) }) + " " : ""}
                            {t("It has: {list}.", { list: backup.counts.map((c) => countLabel(c.label, c.count)).join(", ") })}
                        </p>
                        {othersTraining(backup) && <p className="muted small">{t("Everyone else's training stays as it is now. Only they can change it.")}</p>}
                        <div className="button-row">
                            <button className="danger" onClick={restore}>{t("Replace everything with this backup")}</button>
                            <button className="secondary" onClick={() => setBackup(null)}>{t("Cancel")}</button>
                        </div>
                    </div>
                )}
            </section>

            <section className="card">
                <h2>{t("Export to a spreadsheet")}</h2>
                <div className="export-list">
                    <div className="export-row">
                        <div>
                            <strong>{t("Inventory value")}</strong>
                            <p className="muted small">{t("Every product in a closed count with its cost and value, for month-end books.")}</p>
                        </div>
                        <div className="button-row">
                            {closed.length === 0 ? <span className="muted small"><Phrase text="Close a [count] first" links={["/inventory"]} /></span> : (
                                <>
                                    <select aria-label={t("Count to export")} value={countId} onChange={(e) => setCountId(e.target.value)}>
                                        {closed.map((c) => <option key={c.id} value={c.id}>{formatDate(c.countedAt) + (c.name ? " · " + c.name : "")}</option>)}
                                    </select>
                                    <button className="secondary" disabled={count === null}
                                        onClick={() => count && download("inventory-" + count.countedAt.slice(0, 10) + ".csv", countCsv(count.id))}>{t("Export")}</button>
                                </>
                            )}
                        </div>
                    </div>
                    <div className="export-row">
                        <div>
                            <strong>{t("Recipe costs")}</strong>
                            <p className="muted small">{t("Every recipe's cost, price, cost % and profit.")}</p>
                        </div>
                        <button className="secondary" onClick={() => download("recipe-costs-" + today() + ".csv", recipesCsv())}>{t("Export")}</button>
                    </div>
                    <div className="export-row">
                        <div>
                            <strong>{t("Price list")}</strong>
                            <p className="muted small">{t("Every product and how you buy it, in the same columns as the import below. Edit prices, then import it back.")}</p>
                        </div>
                        <button className="secondary" onClick={() => download("price-list-" + today() + ".csv", productsCsv())}>{t("Export")}</button>
                    </div>
                </div>
            </section>

            <section className="card">
                <h2>{t("Import products from a spreadsheet")}</h2>
                <p className="muted small">
                    {t("Fastest way to set up: paste your distributor's price list into the template. Rows that match a product and size you already have update its price instead of adding a copy.")}
                </p>
                <div className="button-row">
                    <button className="secondary" onClick={() => download("agave-products-template.csv", templateCsv())}>{t("Download template")}</button>
                    <input type="file" accept=".csv,text/csv" aria-label={t("Products CSV file")} onChange={(e) => pickProducts(e.target.files?.[0])} />
                </div>
                {importError && <p className="error">{importError}</p>}
                {imported && (
                    <p className="success">
                        {t("Done.")}{" "}
                        {[
                            t("New products: {n}", { n: imported.products }), t("New sizes: {n}", { n: imported.formats }),
                            t("New ways to buy: {n}", { n: imported.units }), t("Prices recorded: {n}", { n: imported.prices }),
                            ...(imported.vendors > 0 ? [t("New vendors: {n}", { n: imported.vendors })] : [])
                        ].join(" · ")}
                        {" "}<Link to="/products">{t("See products")}</Link>
                    </p>
                )}
                {rows && (
                    <div className="import-draft">
                        <div className="table-scroll"><table className="table compact">
                            <thead><tr><th>{t("Row")}</th><th>{t("Product")}</th><th>{t("Size")}</th><th className="hide-phone">{t("Buy as")}</th><th className="num">{t("Price")}</th><th>{t("Result")}</th></tr></thead>
                            <tbody>
                                {rows.map((r) => (
                                    <tr key={r.line} className={r.status === "error" ? "flagged" : ""}>
                                        <td className="muted">{r.line}</td>
                                        <td>{r.name || "—"}<div className="muted small">{t(r.family)}{r.category ? " · " + r.category : ""}</div>{r.note && r.status !== "error" && <div className="small">{r.note}</div>}</td>
                                        <td>{isNaN(r.size) ? "—" : r.size + " " + unitText(r.unit, r.size) + (r.packaging ? " " + countText(r.packaging, 1) : "")}</td>
                                        <td className="hide-phone">{rowBuyText(r)}</td>
                                        <td className="num">{r.price === null ? "—" : formatMoney(r.price)}</td>
                                        <td>
                                            {r.status === "error" && <span className="tag warn-tag">{r.problem}</span>}
                                            {r.status === "new" && <span className="status status-active">{t("New")}</span>}
                                            {r.status === "update" && <span className="status status-waiting">{t("Update")}</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table></div>
                        <div className="button-row">
                            <button disabled={good === 0} onClick={runImport}>{t("Import {n} rows", { n: good })}</button>
                            <button className="secondary" onClick={() => setRows(null)}>{t("Cancel")}</button>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}


// What a backup holds, one kind at a time: "12 recipes" ("12 recetas" in Spanish)
function countLabel(label: string, n: number): string {
    const one = n === 1;
    if (label === "recipes") return t(one ? "{n} recipe" : "{n} recipes", { n });
    if (label === "products") return t(one ? "{n} product" : "{n} products", { n });
    if (label === "vendors") return t(one ? "{n} vendor" : "{n} vendors", { n });
    if (label === "stock counts") return t(one ? "{n} stock count" : "{n} stock counts", { n });
    if (label === "invoices") return t(one ? "{n} invoice" : "{n} invoices", { n });
    if (label === "sales reports") return t(one ? "{n} sales report" : "{n} sales reports", { n });
    return n + " " + label;
}
