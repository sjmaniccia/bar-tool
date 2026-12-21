// ===== accounting.ts =====
// Approved invoices as a file QuickBooks Online or Xero imports as bills, so nobody types them in twice.
//
//     ONE BILL per invoice, with one line per kind of product (Spirits, Beer, Wine, Food...)
//         plus one line per extra charge (delivery, deposit, credit)
//     Bookkeepers want liquor, beer, wine and food cost apart, so each kind picks its own account.
//
//     QuickBooks Online   Settings ⚙ → Import data → Bills
//         Bill no. · Supplier · Bill Date · Due Date · Account · Line Description · Line Amount
//     Xero                Purchases → Bills → New bill ▾ → Import from CSV
//         *ContactName · *InvoiceNumber · *InvoiceDate · *DueDate · Description · *Quantity · *UnitAmount · *AccountCode · *TaxType
//
// Dates are written MM/DD/YYYY (US). The due date is the invoice date: liquor is usually paid on delivery.
// FIXME: vendor payment terms (net 30), for a real due date.

import { db, commit } from "./storage";
import { toCsv } from "./csv";
import { findById, now } from "./utils";
import type { Database, Invoice } from "./types";

export type Books = "quickbooks" | "xero";

export interface ExportSettings {
    accounts: Record<string, string>;   // product kind -> account name (QuickBooks) or code (Xero)
    charges: string;                    // account for delivery fees, deposits, credits
    taxType: string;                    // Xero only
}

export const OTHER = "Other";

// What a bookkeeper would start with: everything to cost of goods sold
export function defaultSettings(books: Books): ExportSettings {
    return books === "quickbooks"
        ? { accounts: {}, charges: "Cost of Goods Sold", taxType: "" }
        : { accounts: {}, charges: "310", taxType: "Tax Exempt" };
}

export function defaultAccount(books: Books): string {
    return books === "quickbooks" ? "Cost of Goods Sold" : "310";
}

export function accountFor(kind: string, books: Books, settings: ExportSettings): string {
    return settings.accounts[kind]?.trim() || defaultAccount(books);
}

// The kind of product a line is: its product's family ("Spirits"), or Other
function kindOf(purchaseUnitId: string, data: Database): string {
    const unit = findById(data.purchaseUnits, purchaseUnitId);
    const format = unit ? findById(data.formats, unit.formatId) : null;
    const product = format ? findById(data.products, format.productId) : null;
    return product?.family.trim() || OTHER;
}

// Approved invoices dated inside the range (YYYY-MM-DD), oldest first
//     onlyNew: leave out ones already exported
export function invoicesToExport(from: string, to: string, onlyNew: boolean, data: Database = db): Invoice[] {
    return data.invoices
        .filter((i) => i.status === "approved" && i.invoiceDate.slice(0, 10) >= from && i.invoiceDate.slice(0, 10) <= to)
        .filter((i) => !onlyNew || !i.exportedAt)
        .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
}

// The kinds of product on these invoices (for picking accounts)
export function kindsOn(invoices: Invoice[], data: Database = db): string[] {
    const ids = new Set(invoices.map((i) => i.id));
    const kinds = new Set<string>();
    for (const line of data.invoiceLines) {
        if (ids.has(line.invoiceId)) kinds.add(kindOf(line.purchaseUnitId, data));
    }
    return [...kinds].sort((a, b) => (a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b)));
}

export interface BillLine {
    invoice: Invoice;
    supplier: string;
    number: string;
    date: string;           // MM/DD/YYYY
    account: string;
    description: string;
    amount: number;         // dollars, 2 places
}

// "2026-11-24" -> "11/24/2026"
export function usDate(day: string): string {
    const [y, m, d] = day.slice(0, 10).split("-");
    return m + "/" + d + "/" + y;
}

const round = (n: number) => Math.round(n * 100) / 100;

// Every bill line for these invoices
//     FOR each invoice: add up its lines by kind -> one line each; then each extra charge
//     An invoice with no number gets one made from its date, so the bill still imports
export function billLines(invoices: Invoice[], books: Books, settings: ExportSettings, data: Database = db): BillLine[] {
    const lines: BillLine[] = [];
    for (const invoice of invoices) {
        const supplier = findById(data.vendors, invoice.vendorId)?.companyName ?? "Unknown vendor";
        const number = invoice.number.trim() || "AGV-" + invoice.invoiceDate.slice(0, 10).replace(/-/g, "") + "-" + invoice.id.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase();
        const base = { invoice, supplier, number, date: usDate(invoice.invoiceDate) };
        const byKind = new Map<string, { amount: number; items: number }>();
        for (const line of data.invoiceLines) {
            if (line.invoiceId !== invoice.id) continue;
            const kind = kindOf(line.purchaseUnitId, data);
            const row = byKind.get(kind) ?? { amount: 0, items: 0 };
            row.amount += line.quantity * line.unitPrice;
            row.items += 1;
            byKind.set(kind, row);
        }
        for (const [kind, row] of byKind) {
            lines.push({ ...base, account: accountFor(kind, books, settings), description: kind + " (" + row.items + (row.items === 1 ? " item" : " items") + ")", amount: round(row.amount) });
        }
        for (const charge of data.invoiceCharges) {
            if (charge.invoiceId !== invoice.id) continue;
            lines.push({ ...base, account: settings.charges.trim() || defaultAccount(books), description: charge.description || "Charge", amount: round(charge.amount) });
        }
    }
    return lines;
}

// The file, in the layout each program's import expects
export function accountingCsv(lines: BillLine[], books: Books, settings: ExportSettings): string {
    if (books === "quickbooks") {
        return toCsv([
            ["Bill No.", "Supplier", "Bill Date", "Due Date", "Account", "Line Description", "Line Amount"],
            ...lines.map((l) => [l.number, l.supplier, l.date, l.date, l.account, l.description, l.amount.toFixed(2)])
        ]);
    }
    return toCsv([
        ["*ContactName", "*InvoiceNumber", "*InvoiceDate", "*DueDate", "Description", "*Quantity", "*UnitAmount", "*AccountCode", "*TaxType"],
        ...lines.map((l) => [l.supplier, l.number, l.date, l.date, l.description, 1, l.amount.toFixed(2), l.account, settings.taxType || "Tax Exempt"])
    ]);
}

// Remember they went out, so next month's export doesn't send them again
export function markExported(invoices: Invoice[]) {
    const when = now();
    for (const invoice of invoices) {
        const saved = findById(db.invoices, invoice.id);
        if (saved) saved.exportedAt = when;
    }
    commit();
}


// ===== Account choices, kept on this device per location =====

const KEY = "agave.accounting.";

export function loadSettings(placeId: string, books: Books): ExportSettings {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY + placeId + "." + books) ?? "null") as ExportSettings | null;
        if (saved) return { ...defaultSettings(books), ...saved };
    } catch {
        // storage blocked: start from the defaults
    }
    return defaultSettings(books);
}

export function saveSettings(placeId: string, books: Books, settings: ExportSettings) {
    try {
        localStorage.setItem(KEY + placeId + "." + books, JSON.stringify(settings));
    } catch {
        // storage blocked: the choices just won't be remembered
    }
}
