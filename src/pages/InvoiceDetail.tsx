// ===== InvoiceDetail.tsx =====
// One invoice, checked line by line against the delivery.
//     Type each line's quantity and price as printed on the paper invoice.
//     A price that differs from what you had is flagged (up in red, down in green).
//     Charges are money that isn't a product: delivery, deposits, a subscription, a credit.
//     Free lines, credits, and prices older than the one you have say so: approving leaves your price alone.
//     Arrived = the day it was delivered, which decides which side of a count it's on (data/deliveries.ts).
//     Reconciled = checked against what showed up. Approve = record the new prices and lock it.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useDb } from "../data/storage";
import {
    addInvoiceCharge, addInvoiceLine, approveInvoice, deleteInvoice, invoiceChargesTotal, invoiceProductsTotal,
    invoiceTotal, linePrice, newPrices, removeInvoiceCharge, removeInvoiceLine, setInvoiceStatus, updateInvoice, updateInvoiceCharge,
    updateInvoiceLine
} from "../data/purchasing";
import { isSupply, shownBuy, unitsFromVendor } from "../data/library";
import { formatOf, productOf } from "../data/costing";
import { shownLabel } from "../data/inventory";
import { arrivalDay, setArrived } from "../data/deliveries";
import { possibleDoubles } from "../data/doubles";
import { packOf } from "../data/packSizes";
import { currentPrice } from "../data/prices";
import { atLeast, findById, formatDate, formatMoney, formatPercent } from "../data/utils";
import type { PurchaseUnit } from "../data/types";
import AmountInput from "../components/AmountInput";
import TextInput from "../components/TextInput";
import Status from "../components/Status";
import DeliveryQuestions from "../components/DeliveryQuestions";
import { costChanges, snapshotCosts, type CostChange } from "../data/alerts";
import { celebrate, toast } from "../feedback";
import { t } from "../language";

// "Island White Rum · botella de 1000 ml": as it's shown, in the person's language
function itemName(unit: PurchaseUnit): string {
    const format = formatOf(unit);
    return format ? shownLabel(format) : productOf(unit)?.name ?? "?";
}

export default function InvoiceDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { invoiceId } = useParams();
    const invoice = findById(db.invoices, invoiceId ?? null);
    const [adding, setAdding] = useState("");
    // What approving changed (shown once, right after approval)
    const [impact, setImpact] = useState<CostChange[] | null>(null);

    if (invoice === null) {
        return (
            <div className="page">
                <h1>{t("Invoice not found")}</h1>
                <Link to="/invoices">← {t("Invoices")}</Link>
            </div>
        );
    }

    const vendor = findById(db.vendors, invoice.vendorId);
    const lines = db.invoiceLines.filter((l) => l.invoiceId === invoice.id);
    const charges = db.invoiceCharges.filter((c) => c.invoiceId === invoice.id);
    const locked = invoice.status === "approved";
    const order = findById(db.orders, invoice.orderId);
    // What approving would do: prices that get recorded, and lines with a price older than the one you have
    const changes = locked ? 0 : newPrices(invoice.id).size;
    const older = locked ? 0 : lines.filter((l) => linePrice(l) === "old").length;

    // It may be another invoice again: answer that first, so a copy can't change prices or reach the books
    const unsure = !locked && possibleDoubles(invoice).length > 0;

    const arrived = (
        <label className="form-field"><span>{t("Arrived")}</span>
            <TextInput type="date" value={arrivalDay(invoice)} required onSave={(day) => setArrived(invoice.id, day)} /></label>
    );

    function approve() {
        const message = changes === 0 ? t("Approve this invoice? No prices will change.")
            : t(changes === 1 ? "Approve this invoice? 1 price will be updated, and recipe costs will follow." : "Approve this invoice? {n} prices will be updated, and recipe costs will follow.", { n: changes });
        const kept = older === 0 ? "" : " " + t(older === 1 ? "You have a newer price for 1 item, so that one stays." : "You have a newer price for {n} items, so those stay.", { n: older });
        if (!confirm(message + kept)) return;
        // Take a snapshot of recipe costs, approve, then show what moved
        const before = snapshotCosts();
        const changed = approveInvoice(invoice!.id);
        const impact = costChanges(before);
        setImpact(impact);
        celebrate("small");
        toast(t("Invoice approved"), { sub: changed === 0 ? t("No prices changed.")
            : impact.length === 0 ? t(changed === 1 ? "1 price updated." : "{n} prices updated.", { n: changed })
            : t(changed === 1 ? "1 price updated" : "{n} prices updated", { n: changed }) + ", " + t(impact.length === 1 ? "1 recipe cost moved." : "{n} recipe costs moved.", { n: impact.length }) });
    }

    function remove() {
        if (!confirm(t("Delete this invoice? Prices already recorded stay."))) return;
        deleteInvoice(invoice!.id);
        navigate("/invoices");
    }

    return (
        <div className="page">
            <Link to="/invoices" className="back">← {t("Invoices")}</Link>
            <div className="page-header">
                <div>
                    <h1>{vendor?.companyName ?? t("Invoice")}{invoice.number && " #" + invoice.number}</h1>
                    <div className="tags">
                        <Status status={invoice.status} />
                        <span className="tag">{formatDate(invoice.invoiceDate)}</span>
                        <span className="tag house">{formatMoney(invoiceTotal(invoice.id))}</span>
                        {order && <Link to={"/orders/" + order.id} className="tag">{t("from order of {day}", { day: formatDate(order.createdAt) })}</Link>}
                    </div>
                </div>
                <div className="button-row">
                    {invoice.status === "unreconciled" && <button className="secondary" onClick={() => setInvoiceStatus(invoice.id, "reconciled")}>{t("Mark reconciled")}</button>}
                    {invoice.status === "reconciled" && <button className="secondary" onClick={() => setInvoiceStatus(invoice.id, "unreconciled")}>{t("Mark unreconciled")}</button>}
                    {!locked && <button onClick={approve} disabled={unsure || (lines.length === 0 && charges.length === 0)} title={unsure ? t("Answer the question below first") : undefined}>{t("Approve")}</button>}
                    <button className="danger" onClick={remove}>{t("Delete")}</button>
                </div>
            </div>

            <DeliveryQuestions invoice={invoice} />

            {locked ? (
                <section className="card">
                    <p>{t("Approved. Any new prices on it are in your recipe costs.")}</p>
                    {impact !== null && impact.length > 0 && (
                        <>
                            <h3>{t("Recipe costs that moved")}</h3>
                            <ul className="plain-list">
                                {impact.map((c) => (
                                    <li key={c.recipe.id}>
                                        <Link to={"/recipes/" + c.recipe.id}>{c.recipe.name}</Link>
                                        <span className={c.after > c.before ? "warn" : "good"}>{atLeast(c.before, c.complete)} → {atLeast(c.after, c.complete)}</span>
                                        {c.ratio !== null && <span className="muted">{t("{percent} of price", { percent: atLeast(c.ratio, c.complete, formatPercent) })}</span>}
                                        {c.overTarget && <span className="tag warn-tag">{t("over target")}</span>}
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                    {impact !== null && impact.length === 0 && <p className="muted small">{t("No recipe costs changed.")}</p>}
                    {/* Still editable once approved: it only moves which count the bottles belong to */}
                    <div className="form-grid">{arrived}</div>
                </section>
            ) : (
                <section className="card">
                    <div className="form-grid">
                        <label className="form-field"><span>{t("Invoice number")}</span>
                            <TextInput value={invoice.number} placeholder={t("From the paper invoice")} onSave={(number) => updateInvoice(invoice.id, { number })} /></label>
                        <label className="form-field"><span>{t("Invoice date")}</span>
                            <TextInput type="date" value={invoice.invoiceDate} required onSave={(invoiceDate) => updateInvoice(invoice.id, { invoiceDate })} /></label>
                        {arrived}
                        <label className="form-field span-2"><span>{t("Note")}</span>
                            <TextInput value={invoice.note} placeholder={t("Shorts, breakage, credits owed…")} onSave={(note) => updateInvoice(invoice.id, { note })} /></label>
                    </div>
                </section>
            )}

            <section className="card table-card">
                <h2>{t("Lines")}</h2>
                {lines.length === 0 ? <p className="card-pad muted">{t("No lines yet.")}</p> : (
                    <div className="table-scroll">
                        <table className="table stack">
                            <thead>
                                <tr><th>{t("Item")}</th><th>{t("Qty")}</th><th>{t("Unit price")}</th><th className="num">{t("Was")}</th><th className="num">{t("Total")}</th>{!locked && <th></th>}</tr>
                            </thead>
                            <tbody>
                                {lines.map((line) => {
                                    const unit = findById(db.purchaseUnits, line.purchaseUnitId);
                                    if (unit === null) return null;
                                    const pack = packOf(line);   // how many were in one (an approved line keeps its own)
                                    const was = currentPrice(unit.id) * pack / unit.unitAmount;
                                    const diff = was > 0 ? (line.unitPrice - was) / was : 0;
                                    const price = locked ? "same" : linePrice(line);
                                    return (
                                        <tr key={line.id}>
                                            <td>
                                                {itemName(unit)}
                                                {isSupply(productOf(unit)) && <span className="tag supply-tag" title={t("Counted and ordered, never in recipes or pour cost")}>{t("supply")}</span>}
                                                <div className="muted small">{shownBuy({ ...unit, unitAmount: pack })}</div>
                                            </td>
                                            <td data-label={t("Qty")}>{locked ? line.quantity : <AmountInput value={line.quantity} className="qty-input" ariaLabel={t("Quantity")}
                                                onSave={(v) => v !== null && updateInvoiceLine(line.id, { quantity: v })} />}</td>
                                            <td data-label={t("Unit price")}>{locked ? formatMoney(line.unitPrice) : <AmountInput value={line.unitPrice} money className="qty-input wide" ariaLabel={t("Unit price")}
                                                onSave={(v) => v !== null && updateInvoiceLine(line.id, { unitPrice: v })} />}</td>
                                            <td data-label={t("Was")} className="num">
                                                {was > 0 ? formatMoney(was) : "—"}
                                                {price === "new" && was > 0 && (
                                                    <div className={"small " + (diff > 0 ? "warn" : "good")}>{diff > 0 ? "▲ " : "▼ "}{formatPercent(Math.abs(diff))}</div>
                                                )}
                                                {price === "old" && <div className="small muted">{t("newer, so it stays")}</div>}
                                                {price === "free" && was > 0 && <div className="small muted">{t("stays the same")}</div>}
                                            </td>
                                            <td data-label={t("Total")} className="num">{formatMoney(line.quantity * line.unitPrice)}</td>
                                            {!locked && <td data-remove="" className="num"><button className="danger icon-button" aria-label={t("Remove")} onClick={() => removeInvoiceLine(line.id)}>✕</button></td>}
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr><td colSpan={4}><strong>{t("Products")}</strong></td><td className="num"><strong>{formatMoney(invoiceProductsTotal(invoice.id))}</strong></td>{!locked && <td></td>}</tr>
                            </tfoot>
                        </table>
                    </div>
                )}
                {!locked && (
                    <div className="add-line card-pad">
                        <select value={adding} aria-label={t("Add line")} onChange={(e) => setAdding(e.target.value)}>
                            <option value="">{t("Add something {vendor} sells…", { vendor: vendor?.companyName ?? "" })}</option>
                            {unitsFromVendor(invoice.vendorId).map((u) => <option key={u.id} value={u.id}>{itemName(u)} · {shownBuy(u)}</option>)}
                        </select>
                        <button className="secondary" disabled={adding === ""} onClick={() => { addInvoiceLine(invoice.id, adding); setAdding(""); }}>{t("Add")}</button>
                    </div>
                )}
            </section>

            <section className="card table-card">
                <h2>{t("Charges")}</h2>
                <p className="card-pad muted small charges-hint">
                    {t("Money that isn't a product: delivery, fuel, deposits, a subscription, a split-case fee. A credit or refund is a negative amount, like -12.00.")}
                </p>
                {charges.length > 0 && (
                    <div className="table-scroll">
                        <table className="table">
                            <thead>
                                <tr><th>{t("What for")}</th><th className="num">{t("Amount")}</th>{!locked && <th></th>}</tr>
                            </thead>
                            <tbody>
                                {charges.map((charge) => (
                                    <tr key={charge.id}>
                                        <td>{locked ? charge.description || t("Extra charge") : <TextInput value={charge.description} placeholder={t("Delivery fee, keg deposit…")}
                                            ariaLabel={t("What the charge is for")} onSave={(description) => updateInvoiceCharge(charge.id, { description })} />}</td>
                                        <td className="num">{locked ? formatMoney(charge.amount) : <AmountInput value={charge.amount} money allowNegative className="qty-input wide"
                                            ariaLabel={t("Charge amount")} onSave={(v) => v !== null && updateInvoiceCharge(charge.id, { amount: v })} />}</td>
                                        {!locked && <td className="num"><button className="danger icon-button" aria-label={t("Remove charge")} onClick={() => removeInvoiceCharge(charge.id)}>✕</button></td>}
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr><td><strong>{t("Charges")}</strong></td><td className="num"><strong>{formatMoney(invoiceChargesTotal(invoice.id))}</strong></td>{!locked && <td></td>}</tr>
                            </tfoot>
                        </table>
                    </div>
                )}
                {!locked && (
                    <div className="add-line card-pad">
                        <button className="secondary" onClick={() => addInvoiceCharge(invoice.id)}>+ {t("Add a charge")}</button>
                    </div>
                )}
            </section>

            <section className="stat-row">
                <div className="stat">
                    <span className="stat-label">{t("Invoice total")}</span>
                    <span className="stat-value">{formatMoney(invoiceTotal(invoice.id))}</span>
                    <span className="stat-ratio">{t("{products} products + {charges} charges", { products: formatMoney(invoiceProductsTotal(invoice.id)), charges: formatMoney(invoiceChargesTotal(invoice.id)) })}</span>
                </div>
            </section>
        </div>
    );
}
