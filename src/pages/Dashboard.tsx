// ===== Dashboard.tsx =====
// Numbers: the four that matter (pour cost, missing, sales, on the shelf), then what needs doing,
// then what vendors changed in the last 30 days and what it did to drink costs.
//     Needs attention   items below par, invoices waiting, counts left open, recipes missing prices

import { Link } from "react-router";
import { useDb, replaceAll } from "../data/storage";
import { useSession } from "../cloud/session";
import { sampleData } from "../data/sampleData";
import { shelfValue, countTotals, latestClosedCount } from "../data/inventory";
import { invoiceTotal, suggestions } from "../data/purchasing";
import { missingPrices } from "../data/costing";
import { atLeast, findById, formatAmount, formatMoney, formatPercent } from "../data/utils";
import { closedCounts, varianceReport } from "../data/variance";
import { latestShortages, priceChanges, recipesOverTarget } from "../data/alerts";
import { today } from "../data/utils";
import PriceChanges from "../components/PriceChanges";
import { shownLabel, unitWord } from "../data/inventory";
import { ArtNumbers } from "../components/HeaderArt";
import { dateStyle, t } from "../language";
import Phrase from "../components/Phrase";
import { countText } from "../data/lineText";

export default function Dashboard() {
    const demo = useSession().mode === "local";
    const db = useDb();   // redraws whenever data changes

    const latest = latestClosedCount();
    const belowPar = [...suggestions().values()].reduce((sum, list) => sum + list.length, 0);
    const waitingInvoices = db.invoices.filter((i) => i.status !== "approved");
    const openCounts = db.stockCounts.filter((c) => c.status === "open");
    const draftOrders = db.orders.filter((o) => o.status === "draft");
    const overTarget = recipesOverTarget();
    const shortages = latestShortages();
    const missing = db.recipes.filter((r) => {
        try {
            return missingPrices(r.id).length > 0;
        } catch {
            return false;
        }
    });

    // The last period: between the two most recent finished counts
    const closed = closedCounts();
    const report = closed.length >= 2 ? varianceReport(closed.at(-2)!.id, closed.at(-1)!.id) : null;
    const shelf = latest ? countTotals(latest.id) : null;
    const unpriced = Math.max(report?.unpriced.length ?? 0, shelf?.unpriced ?? 0);   // counted or used, with no price

    // Only the things that actually need doing show up
    const todo = [
        belowPar > 0 && { to: "/orders", text: t(belowPar === 1 ? "1 item is below par" : "{n} items are below par", { n: belowPar }), action: t("Order now") },
        draftOrders.length > 0 && { to: "/orders", text: t(draftOrders.length === 1 ? "1 draft order not sent" : "{n} draft orders not sent", { n: draftOrders.length }), action: t("Review") },
        waitingInvoices.length > 0 && {
            to: "/invoices",
            text: t(waitingInvoices.length === 1 ? "1 invoice waiting for approval ({money})" : "{n} invoices waiting for approval ({money})",
                { n: waitingInvoices.length, money: formatMoney(waitingInvoices.reduce((s, i) => s + invoiceTotal(i.id), 0)) }),
            action: t("Approve")
        },
        openCounts.length > 0 && { to: "/inventory/" + openCounts[0].id, text: t(openCounts.length === 1 ? "1 count is still open" : "{n} counts are still open", { n: openCounts.length }), action: t("Finish") },
        missing.length > 0 && { to: "/recipes", text: t(missing.length === 1 ? "1 recipe is missing prices" : "{n} recipes are missing prices", { n: missing.length }), action: t("Fix") },
        unpriced > 0 && {
            to: "/products",
            text: t(unpriced === 1 ? "1 product you count or use has no price, so costs look lower than they are" : "{n} products you count or use have no price, so costs look lower than they are", { n: unpriced }),
            action: t("Add")
        },
        overTarget.length > 0 && {
            to: "/recipes/" + overTarget[0].id,
            text: overTarget.length === 1 ? t("{name} is over target cost", { name: overTarget[0].name }) : t("{n} recipes are over target cost", { n: overTarget.length }),
            action: t("Review")
        },
        shortages.unmatched > 0 && {
            to: "/sales",
            text: t(shortages.unmatched === 1 ? "1 item from your POS isn't matched to a recipe yet" : "{n} items from your POS aren't matched to a recipe yet", { n: shortages.unmatched }),
            action: t("Match")
        },
        ...shortages.products.slice(0, 3).map((s) => {
            const format = findById(db.formats, s.formatId);
            const missing = Math.round(s.missing * 10) / 10;
            return {
                to: "/reports",
                text: t("{what}: {amount} short ({money}, {percent})", {
                    what: format ? shownLabel(format) : t("A product"),
                    amount: formatAmount(missing) + " " + countText(format ? unitWord(format) : "unit", missing),
                    money: formatMoney(s.dollars), percent: formatPercent(s.share)
                }),
                action: t("Investigate")
            };
        })
    ].filter((item) => item !== false);

    const hasSales = report !== null && report.salesReports > 0;
    const missingDollars = report === null ? 0
        : report.rows.reduce((sum, r) => sum + (r.unitCost !== null && r.variance > 0 ? r.variance * r.unitCost : 0), 0);
    const period = report ? shortDay(report.opening.countedAt) + " – " + shortDay(report.closing.countedAt) : "";

    // Four numbers that matter, each a door to the page behind it
    const tiles = [
        {
            label: t("Pour cost"), to: "/reports",
            value: hasSales && report!.pourCost !== null ? atLeast(report!.pourCost, report!.unpriced.length === 0, formatPercent) : "—",
            note: hasSales && report!.idealPourCost !== null ? t("should be {percent}", { percent: atLeast(report!.idealPourCost, report!.unpriced.length === 0, formatPercent) }) : t("needs 2 counts + sales"),
            bad: hasSales && report!.pourCost !== null && report!.idealPourCost !== null && report!.pourCost - report!.idealPourCost > 0.02
        },
        {
            label: t("Missing"), to: "/reports",
            value: hasSales ? formatMoney(missingDollars) : "—",
            note: hasSales ? period : t("poured but not rung in"),
            bad: hasSales && missingDollars > 0
        },
        {
            label: t("Sales"), to: "/sales",
            value: hasSales ? formatMoney(report!.sales) : "—",
            note: hasSales ? period : t("import or connect your POS"),
            bad: false
        },
        {
            label: t("On the shelf"), to: "/inventory",
            value: shelf ? shelfValue(shelf) : "—",
            note: latest ? t("counted {day}", { day: shortDay(latest.countedAt) }) : t("no finished count yet"),
            bad: false
        }
    ];
    const starting = db.recipes.length === 0 || db.products.length === 0;

    // Replace everything with the sample bar (only in the demo: a real location would lose its recipes)
    //     IF there's already data, ask first
    function loadSample() {
        const hasData = db.recipes.length + db.products.length > 0;
        if (hasData && !confirm(t("This replaces all your current data with sample data. Continue?"))) {
            return;
        }
        replaceAll(sampleData());
    }

    return (
        <div className="page menu-page tile-page">
            <div className="page-header with-art">
                <ArtNumbers />
                <h1>{t("Numbers")}</h1>
            </div>

            <div className="number-tiles">
                {tiles.map((tile) => (
                    <Link key={tile.label} to={tile.to} className={"number-tile" + (tile.bad ? " bad" : "")}>
                        <span className="muted small">{tile.label}</span>
                        <strong>{tile.value}</strong>
                        <span className="muted small">{tile.note}</span>
                    </Link>
                ))}
            </div>

            {todo.length > 0 && (
                <>
                    <h2 className="section-label">{t("Needs attention")}</h2>
                    <ul className="card menu-lines">
                        {todo.map((item) => (
                            <li key={item.text} className="menu-line">
                                <Link to={item.to} className="menu-line-row menu-list-row todo-row">
                                    <span className="todo-dot" aria-hidden="true" />
                                    <span className="menu-list-name todo-text">{item.text}</span>
                                    <span className="todo-action">{item.action}</span>
                                    <span className="chevron" aria-hidden="true">›</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <PriceChanges changes={priceChanges(today())} />

            {/* What's in Agave, small, at the bottom */}
            <div className="what-chips">
                <Link to="/recipes" className="chip">{t(db.recipes.length === 1 ? "{n} recipe" : "{n} recipes", { n: db.recipes.length })}</Link>
                <Link to="/menus" className="chip">{t(db.menus.length === 1 ? "{n} menu" : "{n} menus", { n: db.menus.length })}</Link>
                <Link to="/products" className="chip">{t(db.products.length === 1 ? "{n} product" : "{n} products", { n: db.products.length })}</Link>
                <Link to="/vendors" className="chip">{t(db.vendors.length === 1 ? "{n} vendor" : "{n} vendors", { n: db.vendors.length })}</Link>
            </div>

            {/* Getting started only until there are recipes and products */}
            {starting && (
                <section className="card">
                    <h2>{t("Getting started")}</h2>
                    <ol className="steps">
                        <li><Phrase text="Add your [vendors] and [products], with what you pay." links={["/vendors", "/products"]} /></li>
                        <li><Phrase text="Write [recipes]. Ingredients can be added before any products exist." links={["/recipes"]} /></li>
                        <li><Phrase text="Pick house choices and compare sources on [Ingredients]." links={["/ingredients"]} /></li>
                        <li><Phrase text="Set pars on products, then do a [stock count] to get order suggestions." links={["/inventory"]} /></li>
                        <li><Phrase text="Approve [invoices] as deliveries arrive, and your costs stay current." links={["/invoices"]} /></li>
                    </ol>
                    {demo && <button className="secondary" onClick={loadSample}>{t("Load sample data")}</button>}
                </section>
            )}
        </div>
    );
}

// "Nov 15"
function shortDay(day: string): string {
    return new Date(day.slice(0, 10) + "T12:00:00").toLocaleDateString(dateStyle(), { month: "short", day: "numeric" });
}
