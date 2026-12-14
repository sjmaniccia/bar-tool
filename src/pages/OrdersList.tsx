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
import { latestClosedCount, unitWord } from "../data/inventory";
import { buyName } from "../data/library";
import { formatOf, productOf } from "../data/costing";
import { atLeast, findById, formatAmount, formatDate } from "../data/utils";
import Status from "../components/Status";
import VendorPick, { onlyVendor } from "../components/VendorPick";
import { ArtGap } from "../components/HeaderArt";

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
        alert(made === 1 ? "1 draft order made." : made + " draft orders made.");
    }

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtGap />
                <div>
                    <h1>Orders</h1>
                    <p className="muted">Build orders from your pars, send them, then receive them into an invoice.</p>
                </div>
                <button onClick={newOrder}>+ New order</button>
            </div>
            {picking && <VendorPick question="Who's the order for?" onPick={(id) => navigate("/orders/" + createOrder(id))} onCancel={() => setPicking(false)} />}

            {toCheck.length > 0 && (
                <section className="card">
                    <h2>{toCheck.length === 1 ? "A delivery to check" : toCheck.length + " deliveries to check"}</h2>
                    <p className="muted small">A quick question about {toCheck.length === 1 ? "this one" : "each"}, so what's below par is right.</p>
                    <ul className="plain-list">
                        {toCheck.map((i) => <li key={i.id}><Link to={"/invoices/" + i.id}>{findById(db.vendors, i.vendorId)?.companyName ?? "Invoice"}{i.number && " #" + i.number}</Link><span className="muted small">{formatDate(arrivalDay(i))}</span></li>)}
                    </ul>
                </section>
            )}

            <section className="card">
                <div className="card-header">
                    <h2>Below par</h2>
                    {suggested.size > 0 && <button onClick={createSuggested}>Create suggested orders</button>}
                </div>
                {latest === null ? (
                    <p className="muted">Finish a <Link to="/inventory">stock count</Link> and set pars on your products to get suggestions.</p>
                ) : suggested.size === 0 ? (
                    <p className="muted">Everything is at or above par as of the {formatDate(latest.countedAt)} count.</p>
                ) : (
                    <>
                        <p className="muted small">From the {formatDate(latest.countedAt)} count. Quantities round up to whole purchase units.</p>
                        <div className="card-grid">
                            {[...suggested].map(([vId, list]) => (
                                <div key={vId} className="sub-card">
                                    <h3>{findById(db.vendors, vId)?.companyName ?? "?"}</h3>
                                    <ul className="plain-list">
                                        {list.map((s) => {
                                            const format = formatOf(s.unit);
                                            return (
                                                <li key={s.unit.id}>
                                                    <strong>{s.quantity} × {buyName(s.unit)}</strong> {productOf(s.unit)?.name}
                                                    <div className="muted small">
                                                        have {formatAmount(s.onHand)}{s.incoming > 0 && ", " + formatAmount(s.incoming) + " coming"}, par {formatAmount(s.par)} {format ? unitWord(format) + "s" : ""}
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
                <h2>All orders</h2>
                {orders.length === 0 ? <p className="card-pad muted">No orders yet.</p> : (
                    <table className="table">
                        <thead><tr><th>Vendor</th><th>Date</th><th>Status</th><th className="num">Lines</th><th className="num">Total</th></tr></thead>
                        <tbody>
                            {orders.map((order) => (
                                <tr key={order.id} className="clickable" onClick={() => navigate("/orders/" + order.id)}>
                                    <td><Link to={"/orders/" + order.id} onClick={(e) => e.stopPropagation()}>{findById(db.vendors, order.vendorId)?.companyName ?? "?"}</Link></td>
                                    <td>{formatDate(order.createdAt)}</td>
                                    <td><Status status={order.status} /></td>
                                    <td className="num">{db.orderLines.filter((l) => l.orderId === order.id).length}</td>
                                    <td className="num">{atLeast(orderTotal(order.id), orderPriced(order.id))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}
