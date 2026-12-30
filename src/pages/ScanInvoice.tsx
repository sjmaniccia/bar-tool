// ===== ScanInvoice.tsx =====
// Snap the invoice, confirm the basics, check the lines, done.
//
//     1. PHOTOS    take or choose up to 4 photos (one per page)
//     2. READ      the server has Claude read them (10-30 seconds)
//     3. CONFIRM   vendor, invoice number, date and the money totals, against the paper.
//                  Getting the total right first is what lets step 4 catch a misread line.
//     4. ITEMS     each line is a product, a charge, or skipped:
//                      "remembered"  matched the same way last time
//                      "item code"   the vendor's code is on the product
//                      "check"       a guess from the name and size: look at it
//                      "pick one"    pick a product, add it as new, make it a charge, or skip it
//                  a line that isn't a product yet shows how it's packed (12 x 750 ml) and what one
//                  costs. IF that wasn't clear on the paper -> it's asked before "add all" takes it
//                  plus any charge that isn't a line (a subscription, a fee written in by hand),
//                  and products + charges + tax are checked against the confirmed total
//     5. CREATE    makes a normal draft invoice and opens it. Approving it there records
//                  the prices and shows which recipes changed cost.

import PageTop from "../components/PageTop";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { limitReached, MAX_PAGES, scanInvoice, scanUsage, shrinkPhoto, type ScanPage, type ScanUsage } from "../cloud/scan";
import { sendInvoiceCopy } from "../cloud/invoiceCopy";
import {
    addUnmatchedAsProducts, buildDraft, createInvoiceFromDraft, createProductFromLine, draftTotals, eachCosts, ensureVendor,
    lineAmount, packFor, rematch, setLineSupply, typePack, unitIsSupply, unitLabel, unmatchedLines, unsureLines, vendorDisplayName,
    type Draft, type DraftLine, type MatchHow
} from "../data/invoiceScan";
import { invoiceWithNumber } from "../data/doubles";
import { PURCHASE_UNITS } from "../data/units";
import { unitLabel as unitName } from "../data/lineText";
import { formatDate, formatMoney, makeId } from "../data/utils";
import AmountInput from "../components/AmountInput";
import TextInput from "../components/TextInput";
import PhotoPicker from "../components/PhotoPicker";
import { celebrate, toast } from "../feedback";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { plainError } from "../cloud/plainErrors";

const NEW_PRODUCT = "__new";
const CHARGE = "__charge";
const SKIP = "__skip";

// How a line was matched, as a little tag (a function, so it's in the person's language)
function howTag(how: MatchHow): { text: string; className: string; title: string } {
    if (how === "remembered") return { text: t("remembered"), className: "tag house", title: t("Matched the same way on an earlier invoice from this vendor") };
    if (how === "code") return { text: t("item code"), className: "tag house", title: t("The vendor's item code is saved on this product") };
    if (how === "suggested") return { text: t("check"), className: "tag", title: t("A guess from the name and size. Make sure it's right.") };
    if (how === "picked") return { text: t("matched"), className: "tag house", title: t("You picked this. Agave will remember it for this vendor.") };
    return { text: t("pick one"), className: "tag warn-tag", title: t("Pick the product, add it as new, make it a charge, or skip the line") };
}

type Step = "photos" | "confirm" | "items";

export default function ScanInvoice() {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const [step, setStep] = useState<Step>("photos");
    const [files, setFiles] = useState<File[]>([]);
    const [photos, setPhotos] = useState<ScanPage[]>([]);    // the shrunk pages, kept for the owners' copy
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [draft, setDraft] = useState<Draft | null>(null);
    const [warnings, setWarnings] = useState<string[]>([]);
    const [usage, setUsage] = useState<ScanUsage | null>(null);
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;

    // How many scans this place has left (shown before taking photos)
    useEffect(() => {
        if (!placeId) return;
        let current = true;
        void scanUsage(placeId).then((u) => { if (current) setUsage(u); });
        return () => { current = false; };
    }, [placeId]);

    // The photos again, to check the totals against on the confirm screen
    const pageUrls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
    useEffect(() => () => pageUrls.forEach((url) => URL.revokeObjectURL(url)), [pageUrls]);

    if (!placeId) {
        return (
            <div className="page">
                <h1>{t("Scan an invoice")}</h1>
                <section className="card card-pad-all">
                    <p>{t("Sign in to scan invoices. The photos are read on Agave's server, which the demo doesn't use.")}</p>
                    <p className="muted small"><Phrase text="You can still [enter an invoice by hand]." links={["/invoices"]} /></p>
                </section>
            </div>
        );
    }
    const atLimit = limitReached(usage);

    async function read() {
        setBusy(true);
        setError("");
        try {
            const pages = [];
            for (const file of files) pages.push(await shrinkPhoto(file));
            setPhotos(pages);
            const reply = await scanInvoice(placeId!, pages);
            if (reply.usage) setUsage(reply.usage);
            if (!reply.ok) {
                setError(reply.error);
            } else {
                const next = buildDraft(reply.invoice);
                setDraft(next);
                setWarnings(reply.warnings);
                setStep("confirm");
                const matched = next.lines.filter((l) => l.use !== "product" || l.purchaseUnitId).length;
                celebrate("small");
                toast(t("Invoice read"), { sub: t("{n} lines · {sorted} sorted on their own", { n: next.lines.length, sorted: matched }) });
            }
        } catch (e) {
            setError(t("Couldn't read that photo: {why}", { why: plainError(e instanceof Error ? e.message : String(e)) }));
        }
        setBusy(false);
    }

    function startOver() {
        setDraft(null);
        setWarnings([]);
        setError("");
        setStep("photos");
    }

    // ===== Step 1: photos =====
    if (step === "photos" || !draft) {
        return (
            <div className="page">
                <PageTop back={{ to: "/invoices", label: "Invoices" }} title={t("Scan an invoice")} sub={t("Take a photo of each page. Flat, in good light, with the whole page in the frame.")} />

                <section className="card scan-card">
                    <PhotoPicker files={files} onChange={setFiles} onReject={setError} max={MAX_PAGES} disabled={busy} />
                    {(error || atLimit) && <p className="error" role="alert">{error || atLimit}</p>}
                    <div className="button-row">
                        <button disabled={busy || files.length === 0 || atLimit !== null} onClick={read}>
                            {t(busy ? "Reading the invoice…" : "Read invoice")}
                        </button>
                        {busy && <span className="muted small">{t("Usually 10 to 30 seconds.")}</span>}
                        {!busy && usage && (
                            <span className="muted small scan-usage">
                                {t("{month} of {monthly} scans used this month · {today} of {daily} today", { month: usage.month, monthly: usage.monthlyLimit, today: usage.today, daily: usage.dailyLimit })}
                            </span>
                        )}
                    </div>
                </section>
                <p className="muted small">
                    {t("The photos go to Agave's server and to Anthropic, the company that makes Claude, to be read. Agave doesn't keep them. Nothing is saved until you press Create invoice. Then a copy, with the photos, may be emailed to the location's owners.")}
                </p>
            </div>
        );
    }

    const d = draft;
    const totals = draftTotals(d);
    // The same paper, already in? (said before saving, so a second copy isn't made by accident)
    const already = invoiceWithNumber(d.vendorId, d.number, d.date);

    // ===== Step 2: confirm vendor and totals =====
    if (step === "confirm") {
        const money = (value: number | null, change: (v: number | null) => void, label: string) => (
            <label>
                <span className="small muted">{label}</span>
                <AmountInput value={value} money allowBlank allowNegative placeholder="—" ariaLabel={label} onSave={change} />
            </label>
        );
        return (
            <div className="page">
                <div className="page-header">
                    <div>
                        <h1>{t("Confirm the invoice")}</h1>
                        <p className="muted">{t("Check these against the paper first. The total is what every line gets checked against next.")}</p>
                    </div>
                    <div className="button-row">
                        <button className="secondary" onClick={startOver}>{t("Start over")}</button>
                        <button onClick={() => setStep("items")}>{t("Next: the items →")}</button>
                    </div>
                </div>

                <div className="scan-confirm">
                    <section className="card scan-confirm-fields">
                        <label className="scan-wide">
                            <span className="small muted">{t("Vendor")}</span>
                            <select value={d.vendorId ?? ""} onChange={(e) => setDraft(rematch(d, e.target.value || null))}>
                                <option value="">{t("New vendor: {name}", { name: vendorDisplayName(d.vendorName) })}</option>
                                {db.vendors.map((v) => <option key={v.id} value={v.id}>{v.companyName}</option>)}
                            </select>
                            {d.vendorName && <span className="muted small">{t("Printed: {name}", { name: d.vendorName })}</span>}
                        </label>
                        <label>
                            <span className="small muted">{t("Invoice #")}</span>
                            <input value={d.number} onChange={(e) => setDraft({ ...d, number: e.target.value })} />
                        </label>
                        <label>
                            <span className="small muted">{t("Date")}</span>
                            <input type="date" value={d.date} onChange={(e) => setDraft({ ...d, date: e.target.value })} />
                        </label>
                        {money(d.subtotal, (subtotal) => setDraft({ ...d, subtotal }), t("Subtotal"))}
                        {money(d.tax, (tax) => setDraft({ ...d, tax }), t("Tax"))}
                        <label className="scan-wide scan-total">
                            <span className="small muted">{t("Invoice total (what you owe)")}</span>
                            <AmountInput value={d.total} money allowBlank allowNegative placeholder={t("Type the total")} ariaLabel={t("Invoice total")}
                                onSave={(total) => setDraft({ ...d, total })} />
                        </label>
                        <p className="scan-wide muted small">
                            {t(d.lines.length === 1 ? "Found 1 line." : "Found {n} lines.", { n: d.lines.length })}
                            {d.total === null && " " + t("Type the total from the invoice so Agave can check the lines add up.")}
                        </p>
                        {already && (
                            <p className="scan-wide warn small" role="alert">
                                <Phrase text={t("You already have #{number} from this vendor, dated {day}. [Open that one] instead, unless this is a different invoice.", { number: already.number, day: formatDate(already.invoiceDate) })} links={["/invoices/" + already.id]} />
                            </p>
                        )}
                        {warnings.length > 0 && (
                            <ul className="scan-wide scan-warnings warn small">
                                {warnings.map((w) => <li key={w}>{w}</li>)}
                            </ul>
                        )}
                    </section>
                    <div className="scan-confirm-pages">
                        {pageUrls.map((url, i) => (
                            <a key={url} href={url} target="_blank" rel="noreferrer" title={t("Open full size")}>
                                <img src={url} alt={t("Page {n}", { n: i + 1 })} />
                            </a>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    // ===== Step 3: items and charges =====
    const vendorUnits = db.purchaseUnits.filter((u) => u.vendorId === d.vendorId);
    const otherUnits = db.purchaseUnits.filter((u) => u.vendorId !== d.vendorId);
    const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
    const vendorOptions = vendorUnits.map((u) => ({ id: u.id, label: unitLabel(u) })).sort(byLabel);
    const otherOptions = otherUnits.map((u) => ({ id: u.id, label: unitLabel(u) })).sort(byLabel);
    const unmatched = unmatchedLines(d);
    const unsure = unsureLines(d);
    const ready = unmatched.length - unsure.length;

    function setLine(index: number, change: Partial<DraftLine>) {
        setDraft({ ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...change } : l)) });
    }

    function pick(index: number, value: string) {
        if (value === SKIP) return setLine(index, { use: "skip", purchaseUnitId: null, how: "picked" });
        if (value === CHARGE) return setLine(index, { use: "charge", purchaseUnitId: null, how: "picked" });
        if (value === NEW_PRODUCT) {
            // A new product needs a vendor to buy it from: add the vendor now if it's new
            const vendorId = ensureVendor(d);
            const unitId = createProductFromLine({ ...d.lines[index].scanned, unitPrice: d.lines[index].unitPrice }, vendorId, d.lines[index].supply, d.date, packFor(d.lines[index]), d.lines[index].knownAs);
            setDraft({
                ...d, vendorId,
                lines: d.lines.map((l, i) => (i === index ? { ...l, use: "product", purchaseUnitId: unitId, how: "picked" } : l))
            });
            if (!unitId) setError(t("Couldn't add that product. Add it on the Products page, then pick it here."));
            return;
        }
        // A picked product brings its own kind (a supply stays a supply)
        setLine(index, { use: "product", purchaseUnitId: value || null, how: value ? "picked" : "none", ...(value ? { supply: unitIsSupply(value) } : {}) });
    }

    // Ingredient <-> supply
    //     IF the line is matched to a product, that product changes too: ask first
    function flipSupply(index: number) {
        const line = d.lines[index];
        const next = !line.supply;
        if (line.purchaseUnitId) {
            const name = unitLabel(db.purchaseUnits.find((u) => u.id === line.purchaseUnitId)!).split(" · ")[0];
            const ask = next
                ? t("Make {name} a supply? It stays counted and ordered, but leaves recipes and pour cost.", { name })
                : t("Make {name} an ingredient again? It can then go in recipes.", { name });
            if (!confirm(ask)) return;
        }
        setDraft(setLineSupply(d, index, next));
    }

    function addAll() {
        const { draft: next, added } = addUnmatchedAsProducts(d);
        setDraft(next);
        if (added < ready) setError(t("Some lines couldn't be added. Pick a product for them, or skip them."));
    }

    function setExtra(id: string, change: { description?: string; amount?: number }) {
        setDraft({ ...d, extraCharges: d.extraCharges.map((c) => (c.id === id ? { ...c, ...change } : c)) });
    }

    function create() {
        const problems: string[] = [];
        if (already) problems.push(t("You already have invoice #{number} from this vendor.", { number: already.number }));
        if (unmatched.length > 0) problems.push(t(unmatched.length === 1 ? "1 line has no product and won't be entered." : "{n} lines have no product and won't be entered.", { n: unmatched.length }));
        if (totals.off !== null && Math.abs(totals.off) > 0.05) problems.push(t(totals.off > 0 ? "It's {money} over the invoice total." : "It's {money} under the invoice total.", { money: formatMoney(Math.abs(totals.off)) }));
        if (problems.length > 0 && !confirm(problems.join(" ") + " " + t("Create the invoice anyway?"))) return;
        navigate("/invoices/" + createInvoiceFromDraft(d));
        toast(t("Invoice created"), { sub: t("Approve it to update prices."), sound: "tick" });
        // A copy to the owners, in the background (invoiceCopy.ts)
        if (placeId) void sendInvoiceCopy(placeId, d, photos);
    }

    const selectValue = (line: DraftLine) => (line.use === "skip" ? SKIP : line.use === "charge" ? CHARGE : line.purchaseUnitId ?? "");
    const unmatchedSupplies = unmatched.filter((i) => d.lines[i].supply).length;
    const unmatchedIngredients = unmatched.length - unmatchedSupplies;
    const balanced = totals.off !== null && Math.abs(totals.off) <= 0.05;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1>{t("Check the items")}</h1>
                    <p className="muted">
                        {d.vendorId ? db.vendors.find((v) => v.id === d.vendorId)?.companyName : vendorDisplayName(d.vendorName)}
                        {d.number && " · #" + d.number}
                        {d.total !== null && " · " + formatMoney(d.total)}
                        {" · "}<button className="link-button" onClick={() => setStep("confirm")}>{t("Change")}</button>
                    </p>
                </div>
                <div className="button-row">
                    <button className="secondary" onClick={startOver}>{t("Start over")}</button>
                    <button onClick={create} disabled={totals.entered === 0 && d.extraCharges.length === 0}>{t("Create invoice")}</button>
                </div>
            </div>

            {error && <p className="error" role="alert">{error}</p>}

            {unmatched.length > 0 && (
                <section className="card scan-fill">
                    <div>
                        <strong>
                            {t(unmatched.length === 1 ? "1 item isn't in Agave yet" : "{n} items aren't in Agave yet", { n: unmatched.length })}
                            {unmatchedSupplies > 0 && unmatchedIngredients > 0 && " (" + t(unmatchedIngredients === 1 ? "1 ingredient" : "{n} ingredients", { n: unmatchedIngredients }) + ", " + t(unmatchedSupplies === 1 ? "1 supply" : "{n} supplies", { n: unmatchedSupplies }) + ")"}
                            {unmatchedSupplies > 0 && unmatchedIngredients === 0 && " " + t(unmatchedSupplies === 1 ? "(a supply)" : "(all supplies)")}.
                        </strong>
                        <span className="muted small">
                            {" "}{d.vendorId ? t(unmatched.length === 1 ? "Add it as a new product: name, bottle size, case size and this price." : "Add them as new products: name, bottle size, case size and this price.")
                                : t(unmatched.length === 1 ? "Add it as a new product: name, bottle size, case size and this price, plus {vendor} as a vendor." : "Add them as new products: name, bottle size, case size and this price, plus {vendor} as a vendor.", { vendor: vendorDisplayName(d.vendorName) })}
                            {" "}{t("Supplies (paper, cleaning, towels) get counted and ordered but never show up in recipes. If one is really a fee or a service, make it a charge instead.")}
                        </span>
                        {unsure.length > 0 && <div className="warn small">{t(unsure.length === 1 ? "1 line doesn't clearly say how it's packed. Fill it in below first." : "{n} lines don't clearly say how they're packed. Fill them in below first.", { n: unsure.length })}</div>}
                    </div>
                    {ready > 0 && <button onClick={addAll}>+ {t(ready === 1 ? "Add 1 as a new product" : "Add {n} as new products", { n: ready })}</button>}
                </section>
            )}

            <section className="card table-card">
                <table className="table scan-table">
                    <thead>
                        <tr><th>{t("On the invoice")}</th><th className="num">{t("Qty")}</th><th className="num">{t("Price")}</th><th className="num">{t("Total")}</th><th>{t("Goes on as")}</th></tr>
                    </thead>
                    <tbody>
                        {d.lines.map((line, i) => {
                            const s = line.scanned;
                            const tag = line.use === "product" ? howTag(line.purchaseUnitId ? line.how : "none") : null;
                            return (
                                <tr key={i} className={(line.use === "skip" ? "scan-skipped" : "") + (line.use === "product" && line.supply ? " scan-supply" : "")}>
                                    <td>
                                        <div>{s.description}</div>
                                        <div className="muted small">
                                            {[
                                                s.sku && "#" + s.sku, s.packSize, s.unit,
                                                s.bottles && t(s.bottles === 1 ? "split case: 1 bottle" : "split case: {n} bottles", { n: s.bottles }),
                                                (s.kind === "fee" || s.kind === "credit") && t(s.kind === "fee" ? "fee" : "credit"),
                                                s.quantity === 0 && !s.lineTotal && t("not shipped")
                                            ].filter(Boolean).join(" · ")}
                                        </div>
                                        {s.warning && <div className="warn small">{plainError(s.warning)}</div>}
                                    </td>
                                    <td className="num">
                                        <AmountInput value={line.quantity} allowNegative className="qty-input" ariaLabel={t("Quantity")}
                                            onSave={(v) => v !== null && setLine(i, { quantity: v })} />
                                    </td>
                                    <td className="num">
                                        <AmountInput value={line.unitPrice} money className="qty-input wide" ariaLabel={t("Unit price")}
                                            onSave={(v) => v !== null && setLine(i, { unitPrice: v })} />
                                    </td>
                                    <td className="num">{formatMoney(lineAmount(line))}</td>
                                    <td>
                                        <div className="scan-pick">
                                            <select aria-label={t("What {name} is", { name: s.description })} value={selectValue(line)} onChange={(e) => pick(i, e.target.value)}>
                                                <option value="">{t("Pick a product…")}</option>
                                                <option value={NEW_PRODUCT}>+ {t(line.supply ? "Add as a new supply" : "Add as a new product")}</option>
                                                <option value={CHARGE}>{t("A charge (not a product)")}</option>
                                                <option value={SKIP}>{t("Skip this line")}</option>
                                                {vendorOptions.length > 0 && (
                                                    <optgroup label={t("From this vendor")}>
                                                        {vendorOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                                                    </optgroup>
                                                )}
                                                <optgroup label={t(vendorOptions.length > 0 ? "Other vendors" : "Products")}>
                                                    {otherOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                                                </optgroup>
                                            </select>
                                            {tag && <span className={tag.className} title={tag.title}>{tag.text}</span>}
                                            {line.use === "product" && (
                                                <button type="button" className={"supply-toggle" + (line.supply ? " on" : "")} onClick={() => flipSupply(i)}
                                                    aria-pressed={line.supply}
                                                    title={t(line.supply ? "A supply: counted and ordered, never in recipes or pour cost. Tap to make it an ingredient." : "An ingredient: can go in recipes. Tap if it's a supply (paper, cleaning, towels).")}>
                                                    {t(line.supply ? "Supply · not for recipes" : "Ingredient")}
                                                </button>
                                            )}
                                            {line.use === "charge" && <span className="tag house" title={t("Goes on the invoice as money, not as a product")}>{t(line.how === "remembered" ? "charge, remembered" : "charge")}</span>}
                                            {line.use === "skip" && <span className="muted small">{t("skipped")}</span>}
                                            {line.use !== "skip" && line.quantity === 0 && line.unitPrice > 0 && <span className="tag warn-tag">{t("qty is 0")}</span>}
                                        </div>
                                        {line.use === "product" && !line.purchaseUnitId && !line.supply && (
                                            <div className={"scan-pack" + (unsure.includes(i) ? " unsure" : "")}>
                                                {line.knownAs && <div className="muted small">{t("You buy {name}, but not packed like this. Add it and both prices stay right.", { name: db.products.find((p) => p.id === line.knownAs)?.name ?? s.description })}</div>}
                                                {unsure.includes(i) && <div className="warn small">{t("How many in one, and how big is each?")}</div>}
                                                <div className="scan-pack-row">
                                                    <AmountInput value={packFor(line).unitsPer} className="qty-input" ariaLabel={t("How many come in one")}
                                                        onSave={(v) => v !== null && v > 0 && setLine(i, typePack(line, { unitsPer: v }))} />
                                                    <span className="muted">×</span>
                                                    <AmountInput value={packFor(line).size} className="qty-input" ariaLabel={t("Size of each")}
                                                        onSave={(v) => v !== null && v > 0 && setLine(i, typePack(line, { size: v }))} />
                                                    <select value={packFor(line).unit} aria-label={t("Unit")} onChange={(e) => setLine(i, typePack(line, { unit: e.target.value }))}>
                                                        {PURCHASE_UNITS.map((u) => <option key={u} value={u}>{unitName(u)}</option>)}
                                                    </select>
                                                    {packFor(line).unitsPer > 1 && line.unitPrice > 0 && <span className="muted small scan-each">{t("{money} each", { money: formatMoney(eachCosts(line)) })}</span>}
                                                </div>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </section>

            <section className="card table-card">
                <h2>{t("Other charges")}</h2>
                <p className="card-pad muted small charges-hint">
                    {t("Anything on the invoice that isn't a line above: a subscription, a fee written in by hand, a credit (type it negative, like -12.00).")}
                </p>
                {d.extraCharges.length > 0 && (
                    <table className="table">
                        <tbody>
                            {d.extraCharges.map((c) => (
                                <tr key={c.id}>
                                    <td><TextInput value={c.description} placeholder={t("What it's for")} ariaLabel={t("What the charge is for")}
                                        onSave={(description) => setExtra(c.id, { description })} /></td>
                                    <td className="num"><AmountInput value={c.amount} money allowNegative className="qty-input wide" ariaLabel={t("Charge amount")}
                                        onSave={(v) => v !== null && setExtra(c.id, { amount: v })} /></td>
                                    <td className="num"><button className="danger icon-button" aria-label={t("Remove charge")}
                                        onClick={() => setDraft({ ...d, extraCharges: d.extraCharges.filter((x) => x.id !== c.id) })}>✕</button></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                <div className="add-line card-pad">
                    <button className="secondary" onClick={() => setDraft({ ...d, extraCharges: [...d.extraCharges, { id: makeId(), description: "", amount: 0 }] })}>
                        + {t("Add a charge")}
                    </button>
                </div>
            </section>

            <section className="stat-row">
                <div className="stat">
                    <span className="stat-label">{t("Going on the invoice")}</span>
                    <span className="stat-value">{formatMoney(totals.entered)}</span>
                    <span className="stat-ratio">
                        {[
                            ...(totals.supplies > 0
                                ? [t("{money} ingredients", { money: formatMoney(totals.ingredients) }), t("{money} supplies", { money: formatMoney(totals.supplies) })]
                                : [t("{money} products", { money: formatMoney(totals.products) })]),
                            t("{money} charges", { money: formatMoney(totals.charges) }),
                            ...(totals.tax ? [t("{money} tax", { money: formatMoney(totals.tax) })] : [])
                        ].join(" + ")}
                    </span>
                </div>
                <div className={"stat" + (totals.off !== null && !balanced ? " warn" : "")}>
                    <span className="stat-label">{t("Invoice total")}</span>
                    <span className="stat-value">{totals.target !== null ? formatMoney(totals.target) : "—"}</span>
                    <span className="stat-ratio">
                        {totals.off === null ? t("No total to check against") : balanced ? t("Matches ✓") : t(totals.off > 0 ? "Off by {money} (over)" : "Off by {money} (under)", { money: formatMoney(Math.abs(totals.off)) })}
                    </span>
                </div>
            </section>
        </div>
    );
}
