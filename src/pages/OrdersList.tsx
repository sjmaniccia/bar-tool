// ===== OrdersList.tsx =====
// Orders to vendors, plus what's below par right now.
//     Deliveries with a question waiting are listed first: the suggestions depend on the answers.
//     "Create suggested orders" makes one draft per vendor from the latest finished count.

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { createOrder, createSuggestedOrders, orderPriced, orderTotal, suggestions } from "../data/purchasing";
import { arrivalDay } from "../data/deliveries";
import { invoicesToCheck } from "../data/doubles";
import { latestClosedCount, shownLabel, unitWord } from "../data/inventory";
import { shownBuy } from "../data/library";
import { formatOf, productOf } from "../data/costing";
import { atLeast, findById, formatAmount, formatDate } from "../data/utils";
import Status from "../components/Status";
import VendorPick, { onlyVendor } from "../components/VendorPick";
import { ArtGap } from "../components/HeaderArt";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { countText } from "../data/lineText";

export default function OrdersList() {
    const db = useDb();
    const navigate = useNavigate();
    const [picking, setPicking] = useState(false);     // "Which vendor?" open under the header
    const orders = [...db.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const suggested = suggestions();
    const latest = latestClosedCount();
    const toCheck = invoicesToCheck();

    // New order: straight on with one vendor, otherwise ask which
    function newOrder() {
        const only = onlyVendor(db.vendors);
        if (only) navigate("/orders/" + createOrder(only));
        else setPicking(!picking);
    }

    function createSuggested() {
        const made = createSuggestedOrders();
        alert(t(made === 1 ? "1 draft order made." : "{n} draft orders made.", { n: made }));
    }

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtGap />
                <div>
                    <h1>{t("Orders")}</h1>
                    <p className="muted">{t("Build orders from your pars, send them, then receive them into an invoice.")}</p>
                </div>
                <button onClick={newOrder}>+ {t("New order")}</button>
            </div>
            {picking && <VendorPick question={t("Who's the order for?")} onPick={(id) => navigate("/orders/" + createOrder(id))} onCancel={() => setPicking(false)} />}

            {toCheck.length > 0 && (
                <section className="card">
                    <h2>{t(toCheck.length === 1 ? "A delivery to check" : "{n} deliveries to check", { n: toCheck.length })}</h2>
                    <p className="muted small">{t(toCheck.length === 1 ? "A quick question about this one, so what's below par is right." : "A quick question about each, so what's below par is right.")}</p>
                    <ul className="plain-list">
                        {toCheck.map((i) => <li key={i.id}><Link to={"/invoices/" + i.id}>{findById(db.vendors, i.vendorId)?.companyName ?? t("Invoice")}{i.number && " #" + i.number}</Link><span className="muted small">{formatDate(arrivalDay(i))}</span></li>)}
                    </ul>
                </section>
            )}

            <section className="card">
                <div className="card-header">
                    <h2>{t("Below par")}</h2>
                    {suggested.size > 0 && <button onClick={createSuggested}>{t("Create suggested orders")}</button>}
                </div>
                {latest === null ? (
                    <p className="muted"><Phrase text="Finish a [stock count] and set pars on your products to get suggestions." links={["/inventory"]} /></p>
                ) : suggested.size === 0 ? (
                    <p className="muted">{t("Everything is at or above par as of the {day} count.", { day: formatDate(latest.countedAt) })}</p>
                ) : (
                    <>
                        <p className="muted small">{t("From the {day} count. Quantities round up to whole purchase units.", { day: formatDate(latest.countedAt) })}</p>
                        <div className="card-grid">
                            {[...suggested].map(([vId, list]) => (
                                <div key={vId} className="sub-card">
                                    <h3>{findById(db.vendors, vId)?.companyName ?? "?"}</h3>
                                    <ul className="plain-list">
                                        {list.map((s) => {
                                            const format = formatOf(s.unit);
                                            return (
                                                <li key={s.unit.id}>
                                                    <strong>{s.quantity} × {shownBuy(s.unit)}</strong> {format ? shownLabel(format) : productOf(s.unit)?.name}
                                                    <div className="muted small">
                                                        {t("have {n}", { n: formatAmount(s.onHand) })}{s.incoming > 0 && ", " + t("{n} coming", { n: formatAmount(s.incoming) })}, {t("par {n}", { n: formatAmount(s.par) })} {format ? countText(unitWord(format), 2) : ""}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </section>

            <section className="card table-card">
                <h2>{t("All orders")}</h2>
                {orders.length === 0 ? <p className="card-pad muted">{t("No orders yet.")}</p> : (
                    <table className="table stack">
                        <thead><tr><th>{t("Vendor")}</th><th>{t("Date")}</th><th>{t("Status")}</th><th className="num">{t("Lines")}</th><th className="num">{t("Total")}</th></tr></thead>
                        <tbody>
                            {orders.map((order) => (
                                <tr key={order.id} className="clickable" onClick={() => navigate("/orders/" + order.id)}>
                                    <td><Link to={"/orders/" + order.id} onClick={(e) => e.stopPropagation()}>{findById(db.vendors, order.vendorId)?.companyName ?? "?"}</Link></td>
                                    <td>{formatDate(order.createdAt)}</td>
                                    <td><Status status={order.status} /></td>
                                    <td data-label={t("Lines")} className="num">{db.orderLines.filter((l) => l.orderId === order.id).length}</td>
                                    <td data-label={t("Total")} className="num">{atLeast(orderTotal(order.id), orderPriced(order.id))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}
