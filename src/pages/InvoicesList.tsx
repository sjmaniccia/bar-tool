// ===== InvoicesList.tsx =====
// Invoices from vendors. Approving one records its prices, so recipe costs follow real invoices.
// Approved ones export as bills for QuickBooks or Xero (components/AccountingExport.tsx).

import { ProInline } from "../components/Pro";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { createInvoice, invoiceTotal } from "../data/purchasing";
import { findById, formatDate, formatMoney } from "../data/utils";
import Status from "../components/Status";
import AccountingExport from "../components/AccountingExport";
import VendorPick, { onlyVendor } from "../components/VendorPick";
import { ArtDelivery } from "../components/HeaderArt";
import { t } from "../language";
import Phrase from "../components/Phrase";

export default function InvoicesList() {
    const db = useDb();
    const navigate = useNavigate();
    const [picking, setPicking] = useState(false);     // "Who's it from?" open under the header
    const [exporting, setExporting] = useState(false);
    const invoices = [...db.invoices].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
    const waiting = invoices.filter((i) => i.status !== "approved");

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtDelivery />
                <div>
                    <h1>{t("Invoices")}</h1>
                    <p className="muted">{t("Check deliveries against the invoice, then approve to update your prices.")}</p>
                </div>
                {/* Scanning is the main way in; typing one in asks who it's from first */}
                <div className="button-row">
                    <Link className="button" to="/invoices/scan">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3" /></svg>
                        {" "}{t("Scan invoice")}
                    </Link>
                    <button className="secondary" onClick={() => {
                        const only = onlyVendor(db.vendors);
                        if (only) navigate("/invoices/" + createInvoice(only));
                        else setPicking(!picking);
                    }}>{t("Type one in")}</button>
                </div>
            </div>
            {picking && <VendorPick question={t("Who's the invoice from?")} onPick={(id) => navigate("/invoices/" + createInvoice(id))} onCancel={() => setPicking(false)} />}

            <div className="stat-row">
                <div className="stat">
                    <span className="stat-label">{t("Waiting for approval")}</span>
                    <span className="stat-value">{waiting.length}</span>
                    <span className="stat-ratio">{formatMoney(waiting.reduce((sum, i) => sum + invoiceTotal(i.id), 0))}</span>
                </div>
                <div className="stat">
                    <span className="stat-label">{t("Approved")}</span>
                    <span className="stat-value">{invoices.length - waiting.length}</span>
                    {invoices.length > waiting.length && (
                        <button className="link-button small" onClick={() => setExporting(true)}>{t("Export for accounting →")}</button>
                    )}
                </div>
            </div>
            {exporting && <ProInline feature="accounting"><AccountingExport onClose={() => setExporting(false)} /></ProInline>}

            <section className="card table-card">
                {invoices.length === 0 ? (
                    <p className="card-pad muted"><Phrase text="No invoices yet. Receive an [order], or start one here." links={["/orders"]} /></p>
                ) : (
                    <table className="table stack">
                        <thead><tr><th>{t("Vendor")}</th><th>{t("Invoice #")}</th><th>{t("Date")}</th><th>{t("Status")}</th><th className="num">{t("Total")}</th></tr></thead>
                        <tbody>
                            {invoices.map((invoice) => (
                                <tr key={invoice.id} className="clickable" onClick={() => navigate("/invoices/" + invoice.id)}>
                                    <td><Link to={"/invoices/" + invoice.id} onClick={(e) => e.stopPropagation()}>{findById(db.vendors, invoice.vendorId)?.companyName ?? "?"}</Link></td>
                                    <td data-label={t("Invoice #")}>{invoice.number || <span className="muted">—</span>}</td>
                                    <td>{formatDate(invoice.invoiceDate)}</td>
                                    <td><Status status={invoice.status} /></td>
                                    <td data-label={t("Total")} className="num">{formatMoney(invoiceTotal(invoice.id))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}
