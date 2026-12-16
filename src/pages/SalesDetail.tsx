// ===== SalesDetail.tsx =====
// One imported sales report: match each POS item to a recipe.
// A match is remembered by name, so next week's import matches itself.
// Refunds get one line at the bottom, only when there are some.
// Register add-ons (doubles, upgrades) get their own card under it, to answer once each.
// "Ignore" is for things that aren't drinks or dishes (gift cards, merch, service fees).

import { Link, useNavigate, useParams } from "react-router";
import { useDb } from "../data/storage";
import { deleteSalesImport, isIgnored, isRefundOnly, linkPosItem, needsMatch, netSales } from "../data/variance";
import { findById, formatDate, formatMoney } from "../data/utils";
import { t } from "../language";
import Phrase from "../components/Phrase";
import AddOnsCard from "../components/AddOnsCard";

export default function SalesDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { importId } = useParams();
    const report = findById(db.salesImports, importId ?? null);

    if (report === null) {
        return (
            <div className="page">
                <h1>{t("Sales report not found")}</h1>
                <Link to="/sales">← {t("Sales")}</Link>
            </div>
        );
    }

    // Unmatched first, then by most sold
    const all = db.salesLines.filter((l) => l.importId === report.id);
    const lines = all
        .filter((l) => !isRefundOnly(l))
        .sort((a, b) => Number(a.recipeId !== null || isIgnored(a)) - Number(b.recipeId !== null || isIgnored(b)) || b.quantity - a.quantity);
    const unmatched = lines.filter(needsMatch).length;
    const recipes = db.recipes.filter((r) => r.type !== "Prep").sort((a, b) => a.name.localeCompare(b.name));
    const counted = all.filter((l) => !isIgnored(l));
    const total = counted.reduce((s, l) => s + netSales(l), 0);
    const refunds = counted.filter((l) => (l.refunded ?? 0) > 0).sort((a, b) => b.refunded! - a.refunded!);
    const refunded = refunds.reduce((s, l) => s + l.refunded!, 0);

    return (
        <div className="page">
            <Link to="/sales" className="back">← {t("Sales")}</Link>
            <div className="page-header">
                <div>
                    <h1>{report.name}</h1>
                    <div className="tags">
                        <span className="tag">{t("{from} to {to}", { from: formatDate(report.startDate), to: formatDate(report.endDate) })}</span>
                        <span className="tag house">{formatMoney(total)}</span>
                        {unmatched > 0 && <span className="tag warn-tag">{t("{n} to match", { n: unmatched })}</span>}
                    </div>
                </div>
                <div className="button-row">
                    <Link className="button" to="/reports">{t("See variance")}</Link>
                    <button className="danger" onClick={() => { if (confirm(t("Delete this sales report?"))) { deleteSalesImport(report.id); navigate("/sales"); } }}>{t("Delete")}</button>
                </div>
            </div>

            {unmatched > 0 && (
                <section className="card warn-box">
                    {t(unmatched === 1 ? "1 item doesn't match a recipe yet. Until it does, what it used shows up as missing on the variance report." : "{n} items don't match a recipe yet. Until they do, what they used shows up as missing on the variance report.", { n: unmatched })}
                </section>
            )}

            <section className="card table-card">
                <div className="table-scroll">
                    <table className="table stack">
                        <thead><tr><th>{t("POS item")}</th><th className="num">{t("Sold")}</th><th className="num">{t("Sales")}</th><th>{t("Recipe")}</th></tr></thead>
                        <tbody>
                            {lines.map((line) => {
                                const ignored = isIgnored(line);
                                const value = ignored ? "ignore" : line.recipeId ?? "";
                                return (
                                    <tr key={line.id} className={value === "" ? "needs-match" : ""}>
                                        <td><strong>{line.itemName}</strong></td>
                                        <td data-label={t("Sold")} className="num">{line.quantity}</td>
                                        <td data-label={t("Sales")} className={"num" + (ignored ? " muted" : "")}>{formatMoney(line.revenue)}</td>
                                        <td>
                                            <select value={value} aria-label={t("Recipe for {name}", { name: line.itemName })} onChange={(e) => linkPosItem(line.itemName, e.target.value)}>
                                                <option value="">{t("Not matched…")}</option>
                                                <option value="ignore">{t("Ignore (not a drink or dish)")}</option>
                                                {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                                            </select>
                                        </td>
                                    </tr>
                                );
                            })}
                            {refunded > 0 && (
                                <tr>
                                    <td colSpan={2}><strong>{t("Refunds")}</strong><div className="muted small">{refunds.map((l) => l.itemName + " " + formatMoney(l.refunded!)).join(", ")}</div></td>
                                    <td className="num">{formatMoney(-refunded)}</td>
                                    <td></td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
            <AddOnsCard lines={all.filter((l) => !isIgnored(l))} />
            {refunded > 0 && <p className="muted small">{t("Refunds come off sales, but the drinks still count as poured.")}</p>}
            <p className="muted small"><Phrase text="No recipe for an item yet? [Create it], then match it here." links={["/recipes"]} /></p>
        </div>
    );
}
