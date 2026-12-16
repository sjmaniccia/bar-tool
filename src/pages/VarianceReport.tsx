// ===== VarianceReport.tsx =====
// SOLD vs USED between two finished counts: the report that finds lost money.
//     Top:    pour cost (actual), ideal pour cost, $ missing, $ wasted
//     Middle: how the cost of goods adds up (opening + delivered - closing = used)
//     Table:  every product, biggest $ loss first; red = more than 5% missing
// Needs: two finished counts, and a sales report whose last day falls between them.

import { useState } from "react";
import { Link } from "react-router";
import { db as currentDb, useDb } from "../data/storage";
import { closedCounts, varianceReport, type VarianceReport as Report } from "../data/variance";
import { formatLabel, shownLabel, unitWord } from "../data/inventory";
import { download, toCsv } from "../data/csv";
import { atLeast, findById, formatAmount, formatDate, formatMoney, formatPercent } from "../data/utils";
import { ArtNumbers } from "../components/HeaderArt";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { countText } from "../data/lineText";

// A product is flagged when more than 5% of what was used is unaccounted for (and it's worth more than $5)
const FLAG_SHARE = 0.05;
const FLAG_DOLLARS = 5;

export default function VarianceReport() {
    const db = useDb();
    const counts = closedCounts();
    const [openingId, setOpeningId] = useState(counts.at(-2)?.id ?? "");
    const [closingId, setClosingId] = useState(counts.at(-1)?.id ?? "");

    if (counts.length < 2) {
        return (
            <div className="page">
                <div className="page-header with-art">
                    <ArtNumbers /><h1>{t("Variance")}</h1></div>
                <section className="card">
                    <h2>{t("Two finished counts needed")}</h2>
                    <p><Phrase text="Variance compares what you sold with what you used between two counts. Finish a [stock count], then another one at the end of the week, and import the week's [sales]." links={["/inventory", "/sales"]} /></p>
                </section>
            </div>
        );
    }

    const report = varianceReport(openingId, closingId);
    const label = (id: string) => {
        const c = findById(db.stockCounts, id);
        return c ? formatDate(c.countedAt) + " · " + c.name : "";
    };

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1>{t("Variance")}</h1>
                    <p className="muted">{t("What you sold vs what you used. A missing bottle shows up here as dollars.")}</p>
                </div>
                {report && <button className="secondary" onClick={() => exportCsv(report)}>{t("Export CSV")}</button>}
            </div>

            <div className="toolbar">
                <label className="inline-label">{t("From count")}
                    <select value={openingId} onChange={(e) => setOpeningId(e.target.value)}>
                        {counts.map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}
                    </select>
                </label>
                <label className="inline-label">{t("To count")}
                    <select value={closingId} onChange={(e) => setClosingId(e.target.value)}>
                        {counts.map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}
                    </select>
                </label>
            </div>

            {report === null ? (
                <section className="card warn-box">{t("Pick a \"to\" count that's later than the \"from\" count.")}</section>
            ) : (
                <ReportBody report={report} />
            )}
        </div>
    );
}


function ReportBody({ report }: { report: Report }) {
    const db = useDb();
    const missing = report.varianceValue;

    return (
        <>
            {report.salesReports === 0 && (
                <section className="card warn-box">
                    <Phrase text={t("No sales report ends between these counts, so everything used shows as missing. [Import sales] for {from} to {to}.", { from: formatDate(report.opening.countedAt), to: formatDate(report.closing.countedAt) })} links={["/sales"]} />
                </section>
            )}
            {report.unmatchedSales > 0 && (
                <section className="card warn-box">
                    <Phrase text={t(report.unmatchedSales === 1 ? "1 POS item isn't matched to a recipe, so its usage counts as missing. [Match it]." : "{n} POS items aren't matched to a recipe, so their usage counts as missing. [Match them].", { n: report.unmatchedSales })} links={["/sales"]} />
                </section>
            )}
            {report.unansweredAddOns.length > 0 && (
                <section className="card warn-box">
                    <Phrase text={t(report.unansweredAddOns.length === 1 ? "1 register add-on isn't answered yet ({names}), so doubles and upgrades can look like missing liquor. [Answer it] on a sales report." : "{n} register add-ons aren't answered yet ({names}), so doubles and upgrades can look like missing liquor. [Answer them] on a sales report.", { n: report.unansweredAddOns.length, names: report.unansweredAddOns.slice(0, 4).join(", ") + (report.unansweredAddOns.length > 4 ? "…" : "") })} links={["/sales"]} />
                </section>
            )}

            {report.unpriced.length > 0 && (
                <section className="card warn-box">
                    {t(report.unpriced.length === 1 ? "The $ numbers leave out a product with no price yet, so pour cost is really higher:" : "The $ numbers leave out {n} products with no price yet, so pour cost is really higher:", { n: report.unpriced.length })}{" "}
                    {report.unpriced.slice(0, 5).map((id, i) => {
                        const format = findById(db.formats, id)!;
                        return <span key={id}>{i > 0 && ", "}<Link to={"/products/" + format.productId}>{shownLabel(format)}</Link></span>;
                    })}
                    {report.unpriced.length > 5 && " " + t("and {n} more", { n: report.unpriced.length - 5 })}.
                </section>
            )}

            <div className="stat-row">
                <div className="stat">
                    <span className="stat-label">{t("Pour cost")}</span>
                    <span className="stat-value">{report.pourCost === null ? "—" : atLeast(report.pourCost, report.unpriced.length === 0, formatPercent)}</span>
                    <span className="stat-ratio">{t("what was used ÷ sales")}</span>
                </div>
                <div className="stat">
                    <span className="stat-label">{t("Ideal pour cost")}</span>
                    <span className="stat-value">{report.idealPourCost === null ? "—" : atLeast(report.idealPourCost, report.unpriced.length === 0, formatPercent)}</span>
                    <span className="stat-ratio">{t("if every pour were perfect")}</span>
                </div>
                <div className={"stat" + (missing > FLAG_DOLLARS ? " warn" : "")}>
                    <span className="stat-label">{t(missing >= 0 ? "Missing" : "Extra")}</span>
                    <span className="stat-value">{formatMoney(Math.abs(missing))}</span>
                    <span className="stat-ratio">{report.usedValue > 0 ? t("{percent} of what was used", { percent: formatPercent(Math.abs(missing) / report.usedValue) }) : ""}</span>
                </div>
                <div className="stat">
                    <span className="stat-label">{t("Logged waste")}</span>
                    <span className="stat-value">{formatMoney(report.wasteValue)}</span>
                    <span className="stat-ratio"><Link to="/waste">{t("waste log")}</Link></span>
                </div>
                <div className="stat">
                    <span className="stat-label">{t("Sales")}</span>
                    <span className="stat-value">{formatMoney(report.sales)}</span>
                    <span className="stat-ratio">{t(report.salesReports === 1 ? "1 report" : "{n} reports", { n: report.salesReports })}{report.refunds > 0 && ", " + t("after {money} refunded", { money: formatMoney(report.refunds) })}</span>
                </div>
            </div>

            <section className="card">
                <h2>{t("How the cost adds up")}</h2>
                <table className="table compact flow-table">
                    <tbody>
                        <tr><td>{t("Opening stock ({day})", { day: formatDate(report.opening.countedAt) })}</td><td className="num">{formatMoney(report.openingValue)}</td></tr>
                        <tr><td>+ {t("Delivered (invoices in the period)")}</td><td className="num">{formatMoney(report.purchasesValue)}</td></tr>
                        <tr><td>− {t("Closing stock ({day})", { day: formatDate(report.closing.countedAt) })}</td><td className="num">{formatMoney(report.closingValue)}</td></tr>
                        <tr className="total"><td><strong>= {t("Used")}</strong></td><td className="num"><strong>{formatMoney(report.usedValue)}</strong></td></tr>
                        <tr><td>{t("Should have used (from sales)")}</td><td className="num">{formatMoney(report.theoreticalValue)}</td></tr>
                        <tr><td>{t("Logged waste")}</td><td className="num">{formatMoney(report.wasteValue)}</td></tr>
                        <tr className="total"><td><strong>{t("Unaccounted for")}</strong></td><td className={"num" + (missing > FLAG_DOLLARS ? " warn" : "")}><strong>{formatMoney(missing)}</strong></td></tr>
                    </tbody>
                </table>
                <p className="muted small">{t("Delivered uses invoice prices; stock and usage use current costs, so the two halves can differ slightly.")}</p>
                {report.suppliesValue > 0 && (
                    <p className="muted small">{t("Supplies (paper, cleaning, smallwares) bought in this period: {money}. They're left out of pour cost and variance.", { money: formatMoney(report.suppliesValue) })}</p>
                )}
            </section>

            <section className="card table-card">
                <h2>{t("By product")}</h2>
                <div className="table-scroll">
                    <table className="table stack">
                        <thead>
                            <tr>
                                <th>{t("Product")}</th>
                                <th className="num">{t("Used")}</th>
                                <th className="num hide-phone">{t("Should have")}</th>
                                <th className="num hide-phone">{t("Waste")}</th>
                                <th className="num">{t("Missing")}</th>
                                <th className="num">$</th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.rows.map((row) => {
                                const format = findById(db.formats, row.formatId)!;
                                const dollars = row.unitCost === null ? null : row.variance * row.unitCost;
                                const share = row.actual > 0 ? row.variance / row.actual : 0;
                                const flagged = dollars !== null && dollars > FLAG_DOLLARS && share > FLAG_SHARE;
                                return (
                                    <tr key={row.formatId} className={flagged ? "flagged" : ""}>
                                        <td><Link to={"/products/" + format.productId}>{shownLabel(format)}</Link>
                                            <div className="muted small hide-phone">{formatAmount(round(row.opening))} + {formatAmount(round(row.purchased))} − {formatAmount(round(row.closing))}</div></td>
                                        <td data-label={t("Used")} className="num">{formatAmount(round(row.actual))} <span className="muted small">{countText(unitWord(format), round(row.actual))}</span></td>
                                        <td className="num hide-phone">{formatAmount(round(row.theoretical))}</td>
                                        <td className="num hide-phone">{row.waste > 0 ? formatAmount(round(row.waste)) : "—"}</td>
                                        <td data-label={t("Missing")} className={"num" + (flagged ? " warn" : "")}>
                                            {formatAmount(round(row.variance))}
                                            {row.actual > 0 && <div className="small">{formatPercent(share)}</div>}
                                        </td>
                                        <td className={"num" + (flagged ? " warn" : "")}>{dollars === null ? <span className="muted">{t("no price")}</span> : formatMoney(dollars)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {report.shared && <p className="card-pad muted small">{t("When you stock more than one size or brand of the same thing, sales don't say which bottle was poured. \"Should have\" is shared between them by how much of each was used.")}</p>}
            </section>

            {report.splitReports.length > 0 && (
                <section className="card">
                    <h2>{t("Sales cross a count")}</h2>
                    <p className="muted small">{t("These sales reports start before the opening count, so some of their sales belong to the last period: {names}. Import sales a day at a time (or connect Square or Toast) and any count day works.", { names: report.splitReports.join(", ") })}</p>
                </section>
            )}

            {(report.problems.length > 0 || report.noLiquor.length > 0 || report.noServing.length > 0) && (
                <section className="card">
                    <h2>{t("Couldn't trace")}</h2>
                    {report.problems.length > 0 && <p className="muted small">{t("These recipe ingredients have no product or prep to follow, so their usage isn't counted: {names}.", { names: report.problems.join(", ") })}</p>}
                    {report.noServing.length > 0 && <p className="muted small">{t("Agave doesn't know how big one serving of these is, so what they used isn't counted: {names}. Open the recipe, then Edit details.", { names: report.noServing.join(", ") })}</p>}
                    {report.noLiquor.length > 0 && <p className="muted small">{t("These add-ons change the drink's liquor, but the drink has none, so they aren't counted: {names}.", { names: report.noLiquor.map((n) => t("{addOn} on {drink}", n)).join(", ") })}</p>}
                </section>
            )}
            <p className="muted small">{t("Missing = used − should have used − waste. Positive means product left without being rung in (overpouring, giveaways, theft, missed invoices); negative means more was rung in than poured.")}</p>
        </>
    );
}

// 2 decimals is plenty for bottles
function round(n: number): number {
    return Math.round(n * 100) / 100;
}

// Save the report as a spreadsheet
function exportCsv(report: Report) {
    const rows: (string | number | null)[][] = [["Product", "Opening", "Delivered", "Closing", "Used", "Should have used", "Waste", "Missing", "Unit cost", "Missing $"]];
    for (const r of report.rows) {
        const format = findById(currentDb.formats, r.formatId);
        rows.push([format ? formatLabel(format) : "?", round(r.opening), round(r.purchased), round(r.closing), round(r.actual), round(r.theoretical),
            round(r.waste), round(r.variance), r.unitCost === null ? null : round(r.unitCost), r.unitCost === null ? null : round(r.variance * r.unitCost)]);
    }
    download("variance-" + report.opening.countedAt + "-to-" + report.closing.countedAt + ".csv", toCsv(rows));
}
