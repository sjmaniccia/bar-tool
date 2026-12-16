// ===== OrderDetail.tsx =====
// One order to one vendor.
//     draft     add lines, change quantities
//     sent      email or text it to the rep (the order text is written for you)
//     received  starts an invoice with the same lines, to check against the delivery

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useDb } from "../data/storage";
import { deleteOrder, invoiceTotal, orderPriced, orderTotal, receiveOrder, setOrderQuantity, setOrderStatus, updateOrder } from "../data/purchasing";
import { matchOrder, notTheseOrders, ordersToAskAbout } from "../data/deliveries";
import { buyName, shownBuy, unitsFromVendor } from "../data/library";
import { formatOf, formatName, productOf } from "../data/costing";
import { currentPrice } from "../data/prices";
import { atLeast, findById, formatDate, formatMoney } from "../data/utils";
import type { PurchaseUnit } from "../data/types";
import AmountInput from "../components/AmountInput";
import TextInput from "../components/TextInput";
import Status from "../components/Status";
import { toast } from "../feedback";
import { useSession } from "../cloud/session";
import { canRun } from "../cloud/roles";
import { t } from "../language";
import { shownLabel } from "../data/inventory";

// "Island White Rum 1000 ml bottle": in English, for the order the rep reads
function itemName(unit: PurchaseUnit): string {
    const format = formatOf(unit);
    return (productOf(unit)?.name ?? "?") + (format ? " " + formatName(format) : "");
}

// "Island White Rum · 1000 ml bottle": as it's shown, in the person's language
function shownItem(unit: PurchaseUnit): string {
    const format = formatOf(unit);
    return format ? shownLabel(format) : productOf(unit)?.name ?? "?";
}

export default function OrderDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { orderId } = useParams();
    const order = findById(db.orders, orderId ?? null);
    // Sending goes through the GM or an owner (gm.sql); a manager builds the draft for them
    const session = useSession();
    const sends = session.mode !== "ready" || canRun(session.place);
    const [adding, setAdding] = useState("");

    if (order === null) {
        return (
            <div className="page">
                <h1>{t("Order not found")}</h1>
                <Link to="/orders">← {t("Orders")}</Link>
            </div>
        );
    }

    const vendor = findById(db.vendors, order.vendorId);
    const lines = db.orderLines.filter((l) => l.orderId === order.id);
    const draft = order.status === "draft";
    const onOrder = new Set(lines.map((l) => l.purchaseUnitId));
    const canAdd = unitsFromVendor(order.vendorId).filter((u) => !onOrder.has(u.id));
    const invoices = db.invoices.filter((i) => i.orderId === order.id);
    // An invoice already scanned or typed in that could be this order's (receiving would make a second one)
    const maybe = db.invoices.filter((i) => ordersToAskAbout(i).some((o) => o.id === order.id));

    // The order written out for the rep, always in English (like everything a vendor reads)
    const text = [
        "Order for " + (vendor?.companyName ?? "") + " (" + formatDate(order.createdAt, "en-US") + "):",
        ...lines.map((l) => {
            const unit = findById(db.purchaseUnits, l.purchaseUnitId);
            return unit ? "- " + l.quantity + " × " + buyName(unit) + " " + itemName(unit) + (unit.sku ? " (SKU " + unit.sku + ")" : "") : "";
        }),
        order.note ? "\nNote: " + order.note : "",
        "\nThank you!"
    ].join("\n");

    function add() {
        if (adding === "") return;
        setOrderQuantity(order!.id, adding, 1);
        setAdding("");
    }

    // A scanned invoice might be this delivery's: say which before anything is made
    //     Yes -> that's the invoice, no second one.   No -> remember that, and receive as usual
    function useInvoice(invoiceId: string) {
        matchOrder(invoiceId, order!.id);
        toast(t("Order marked received"), { sound: "tick" });
        navigate("/invoices/" + invoiceId);
    }

    function receiveAnother() {
        for (const invoice of maybe) notTheseOrders(invoice.id, [order!.id]);
        receive();
    }

    function receive() {
        const invoiceId = receiveOrder(order!.id);
        if (invoiceId) navigate("/invoices/" + invoiceId);
    }

    function remove() {
        if (!confirm(t("Delete this order?"))) return;
        deleteOrder(order!.id);
        navigate("/orders");
    }

    return (
        <div className="page">
            <Link to="/orders" className="back">← {t("Orders")}</Link>
            <div className="page-header">
                <div>
                    <h1>{vendor?.companyName ?? t("Order")}</h1>
                    <div className="tags">
                        <Status status={order.status} />
                        <span className="tag">{formatDate(order.createdAt)}</span>
                        <span className="tag house">{atLeast(orderTotal(order.id), orderPriced(order.id))}</span>
                    </div>
                </div>
                <div className="button-row">
                    {draft && sends && <button onClick={() => { setOrderStatus(order.id, "sent"); toast(t("Order marked sent"), { sound: "whoosh", action: { label: t("Undo"), run: () => setOrderStatus(order.id, "draft") } }); }} disabled={lines.length === 0}>{t("Mark sent")}</button>}
                    {order.status === "sent" && maybe.length === 0 && <button onClick={receive}>{t("Receive delivery")}</button>}
                    {order.status === "sent" && <button className="secondary" onClick={() => setOrderStatus(order.id, "draft")}>{t("Back to draft")}</button>}
                    <button className="danger" onClick={remove}>{t("Delete")}</button>
                </div>
            </div>

            {maybe.length > 0 && (
                <section className="card">
                    <h2>{t(maybe.length === 1 ? "Did this order come with this invoice?" : "Did this order come with one of these invoices?")}</h2>
                    <ul className="plain-list">
                        {maybe.map((i) => (
                            <li key={i.id}>
                                <Link to={"/invoices/" + i.id}>{i.number ? "#" + i.number + ", " : ""}{formatDate(i.invoiceDate)}, {formatMoney(invoiceTotal(i.id))}</Link>
                                <button onClick={() => useInvoice(i.id)}>{t("Yes, that's it")}</button>
                            </li>
                        ))}
                    </ul>
                    <p className="muted small">{t("Yes marks this order received with that invoice, so the bottles aren't counted twice.")}</p>
                    <button className="secondary" onClick={receiveAnother}>{t("No, receive it separately")}</button>
                </section>
            )}

            {invoices.length > 0 && (
                <section className="card">
                    {t("Received. Invoice:")} {invoices.map((i) => <Link key={i.id} to={"/invoices/" + i.id}>{i.number ? "#" + i.number : formatDate(i.invoiceDate)}</Link>)}
                </section>
            )}

            <section className="card table-card">
                <h2>{t("Items")}</h2>
                {lines.length === 0 ? <p className="card-pad muted">{t("Nothing on this order yet.")}</p> : (
                    <div className="table-scroll">
                        <table className="table stack">
                            <thead><tr><th>{t("Item")}</th><th>{t("Buy as")}</th><th>{t("Qty")}</th><th className="num">{t("Price")}</th><th className="num">{t("Total")}</th>{draft && <th></th>}</tr></thead>
                            <tbody>
                                {lines.map((line) => {
                                    const unit = findById(db.purchaseUnits, line.purchaseUnitId);
                                    if (unit === null) return null;
                                    const price = currentPrice(unit.id);
                                    return (
                                        <tr key={line.id}>
                                            <td>{shownItem(unit)}{unit.sku && <div className="muted small">SKU {unit.sku}</div>}</td>
                                            <td>{shownBuy(unit)}</td>
                                            <td data-label={t("Qty")}>{draft
                                                ? <AmountInput value={line.quantity} className="qty-input" ariaLabel={t("Quantity")}
                                                    onSave={(v) => setOrderQuantity(order.id, unit.id, v ?? 0)} />
                                                : line.quantity}</td>
                                            <td data-label={t("Price")} className="num">{price > 0 ? formatMoney(price) : "—"}</td>
                                            <td data-label={t("Total")} className="num">{price > 0 ? formatMoney(price * line.quantity) : t("no price yet")}</td>
                                            {draft && <td data-remove="" className="num"><button className="danger icon-button" aria-label={t("Remove")}
                                                onClick={() => setOrderQuantity(order.id, unit.id, 0)}>✕</button></td>}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                {draft && (
                    <div className="add-line card-pad">
                        <select value={adding} aria-label={t("Add item")} onChange={(e) => setAdding(e.target.value)}>
                            <option value="">{t("Add something {vendor} sells…", { vendor: vendor?.companyName ?? "" })}</option>
                            {canAdd.map((u) => <option key={u.id} value={u.id}>{shownItem(u)} · {shownBuy(u)}</option>)}
                        </select>
                        <button className="secondary" onClick={add} disabled={adding === ""}>{t("Add")}</button>
                    </div>
                )}
            </section>

            <div className="card-grid">
                <section className="card">
                    <h2>{t("Note")}</h2>
                    <TextInput multiline value={order.note} placeholder={t("Delivery instructions, substitutions…")} onSave={(note) => updateOrder(order.id, { note })} />
                </section>
                <section className="card">
                    <h2>{t("Send to the rep")}</h2>
                    {!sends && draft && (
                        <p className="muted small order-gm-note">{t("The GM or an owner sends orders. This draft is waiting for them in Orders, so add what you need and leave it here.")}</p>
                    )}
                    <pre className="order-text">{text}</pre>
                    {sends && <div className="button-row">
                        <button className="secondary" onClick={() => navigator.clipboard?.writeText(text)}>{t("Copy")}</button>
                        {vendor?.repEmail && <a className="button secondary-link" href={"mailto:" + vendor.repEmail + "?subject=" + encodeURIComponent("Order") + "&body=" + encodeURIComponent(text)}>{vendor.repName ? t("Email {name}", { name: vendor.repName }) : t("Email the rep")}</a>}
                        {vendor?.repPhone && <a className="button secondary-link" href={"sms:" + vendor.repPhone + "?&body=" + encodeURIComponent(text)}>{vendor.repName ? t("Text {name}", { name: vendor.repName }) : t("Text the rep")}</a>}
                    </div>}
                </section>
            </div>
        </div>
    );
}
