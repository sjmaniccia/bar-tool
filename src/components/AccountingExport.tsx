// ===== AccountingExport.tsx =====
// "Export for accounting" on Invoices: pick QuickBooks or Xero and a month, check the accounts,
// download the file. Exported invoices are marked so they aren't sent twice (data/accounting.ts).

import { useState } from "react";
import Sheet from "./Sheet";
import { download } from "../data/csv";
import { formatMoney } from "../data/utils";
import { useSession } from "../cloud/session";
import { accountFor, accountingCsv, billLines, defaultAccount, invoicesToExport, kindsOn, loadSettings, markExported, saveSettings, type Books, type ExportSettings } from "../data/accounting";
import { toast } from "../feedback";

// Last month, as YYYY-MM-DD start and end
function lastMonth(): { from: string; to: string } {
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth(), 0);
    const day = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    return { from: day(first), to: day(last) };
}

export default function AccountingExport({ onClose }: { onClose: () => void }) {
    const placeId = useSession().place?.id ?? "local";
    const [books, setBooks] = useState<Books>(() => (localStorage.getItem("agave.books") as Books | null) ?? "quickbooks");
    const [range, setRange] = useState(lastMonth);
    const [onlyNew, setOnlyNew] = useState(true);
    const [settings, setSettings] = useState<ExportSettings>(() => loadSettings(placeId, books));
    const [showAccounts, setShowAccounts] = useState(false);

    const invoices = invoicesToExport(range.from, range.to, onlyNew);
    const lines = billLines(invoices, books, settings);
    const total = lines.reduce((sum, l) => sum + l.amount, 0);
    const kinds = kindsOn(invoices);

    function pickBooks(next: Books) {
        setBooks(next);
        setSettings(loadSettings(placeId, next));
        try { localStorage.setItem("agave.books", next); } catch { /* not remembered */ }
    }
    function change(next: ExportSettings) {
        setSettings(next);
        saveSettings(placeId, books, next);
    }

    function go() {
        download("bills-" + (books === "quickbooks" ? "quickbooks" : "xero") + "-" + range.from + "-to-" + range.to + ".csv", accountingCsv(lines, books, settings));
        markExported(invoices);
        toast("Bills downloaded", { sub: invoices.length + (invoices.length === 1 ? " invoice" : " invoices") + " marked as exported", sound: "tick" });
        onClose();
    }

    return (
        <Sheet title="Export for accounting" onClose={onClose}>
            <div className="export-form">
                <div className="segmented" role="group" aria-label="Accounting program">
                    <button className={books === "quickbooks" ? "on" : ""} onClick={() => pickBooks("quickbooks")}>QuickBooks</button>
                    <button className={books === "xero" ? "on" : ""} onClick={() => pickBooks("xero")}>Xero</button>
                </div>

                <div className="export-dates">
                    <label className="form-field"><span>From</span>
                        <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
                    </label>
                    <label className="form-field"><span>To</span>
                        <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
                    </label>
                </div>
                <label className="check-line">
                    <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
                    Skip invoices already exported
                </label>

                <p className="export-summary">
                    {invoices.length === 0 ? <span className="muted">No approved invoices in those dates.</span>
                        : <><strong>{invoices.length} {invoices.length === 1 ? "invoice" : "invoices"}</strong> · {formatMoney(total)}</>}
                </p>

                {kinds.length > 0 && (
                    <div className="export-accounts">
                        <button className="link-button small" onClick={() => setShowAccounts(!showAccounts)}>
                            {showAccounts ? "Hide accounts" : "Accounts: " + [...new Set([...kinds.map((k) => accountFor(k, books, settings)), settings.charges || defaultAccount(books)])].join(", ")}
                        </button>
                        {showAccounts && (
                            <>
                                <p className="muted small">{books === "quickbooks"
                                    ? "Type each account's name exactly as it is in QuickBooks."
                                    : "Type each account's code from your Xero chart of accounts (310 is Cost of Goods Sold)."}</p>
                                {[...kinds, "Delivery, deposits, credits"].map((kind) => {
                                    const charges = kind === "Delivery, deposits, credits";
                                    return (
                                        <label key={kind} className="export-account">
                                            <span>{kind}</span>
                                            <input value={charges ? settings.charges : settings.accounts[kind] ?? ""} placeholder={defaultAccount(books)}
                                                onChange={(e) => change(charges ? { ...settings, charges: e.target.value } : { ...settings, accounts: { ...settings.accounts, [kind]: e.target.value } })} />
                                        </label>
                                    );
                                })}
                                {books === "xero" && (
                                    <label className="export-account"><span>Tax type</span>
                                        <input value={settings.taxType} placeholder="Tax Exempt" onChange={(e) => change({ ...settings, taxType: e.target.value })} />
                                    </label>
                                )}
                            </>
                        )}
                    </div>
                )}

                <button disabled={invoices.length === 0} onClick={go}>Download file</button>
                <p className="muted small">
                    {books === "quickbooks"
                        ? "In QuickBooks Online: Settings ⚙ → Import data → Bills, then pick this file."
                        : "In Xero: Purchases → Bills → the arrow next to New bill → Import from CSV."}
                    {" "}Best done on a computer.
                </p>
            </div>
        </Sheet>
    );
}
