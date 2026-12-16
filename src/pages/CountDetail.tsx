// ===== CountDetail.tsx =====
// One stock count, done area by area like walking the bar with a clipboard:
//     one tab per area: type unopened cases + loose units for each product
//     Summary tab: totals across areas, against par, with the value
// Finishing the count makes it the "on hand" used by products and ordering.
//
// Faster counting:
//     OPEN BOTTLES   tap the bottle drawing to add a partial (in tenths)
//     BARCODES       a scanner types the code into search + Enter -> adds one of that product here
//     CAMERA         same thing with the phone camera
//     NEW BARCODE    pick which bottle it is, once; after that it just scans
//     CASE SIZE      IF it comes in cases of 6 and 12, pick which one you're counting
//     VOICE          say it: "Tito's three point four" (components/VoiceCount.tsx)

import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import {
    caseSize, caseSizes, countedCase, countTimeLabel, countTotals, deleteCount, findCountLine, finishCount, guessCountTime, lineUnits, notCounted, shownLabel,
    setCount, shelfValue, startingCase, switchCase, unitCost, unitWord, updateCount
} from "../data/inventory";
import { answerArrival, deliveredOn } from "../data/deliveries";
import { FAMILIES } from "../data/library";
import { atLeast, findById, formatAmount, formatDate, formatMoney } from "../data/utils";
import { familyOf } from "../data/units";
import type { CountTime, Format } from "../data/types";
import Sheet from "../components/Sheet";
import TextInput from "../components/TextInput";
import AmountInput from "../components/AmountInput";
import Status from "../components/Status";
import FillPicker from "../components/FillPicker";
import BarcodeScanner from "../components/BarcodeScanner";
import { cameraScanAvailable, warmUpReader } from "../components/barcodeReader";
import { bottleWithBarcode, linkBarcode, plainBarcode } from "../data/barcodes";
import { celebrate, toast } from "../feedback";
import VoiceCount from "../components/VoiceCount";
import { canListen } from "../voice";
import { t, dateStyle } from "../language";
import Phrase from "../components/Phrase";
import { countText } from "../data/lineText";
import Presence from "../components/Presence";

const SUMMARY = "summary";

export default function CountDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { countId } = useParams();
    const count = findById(db.stockCounts, countId ?? null);
    const [tab, setTab] = useState<string>(db.areas[0]?.id ?? "none");
    const [search, setSearch] = useState("");
    const [family, setFamily] = useState("");
    const [pickerFor, setPickerFor] = useState<string | null>(null);   // which row's bottle picker is open
    const [params] = useSearchParams();
    const [scanning, setScanning] = useState(params.get("scan") === "1");     // the Scan page's Barcode card opens the scanner
    const [scanNote, setScanNote] = useState<{ text: string; ok: boolean } | null>(null);
    const [flashId, setFlashId] = useState<string | null>(null);       // the row just scanned, highlighted
    const [finishing, setFinishing] = useState(false);
    const [newCode, setNewCode] = useState<string | null>(null);       // a barcode no bottle has yet
    const [voice, setVoice] = useState(false);                         // counting out loud

    // Get the barcode reader onto this phone now, before the walk-in (no Wi-Fi in there)
    const counting = count?.status === "open";
    useEffect(() => { if (counting) warmUpReader(); }, [counting]);

    if (count === null) {
        return (
            <div className="page">
                <h1>{t("Count not found")}</h1>
                <Link to="/inventory">← {t("Inventory")}</Link>
            </div>
        );
    }

    const locked = count.status === "closed";
    const totals = countTotals(count.id);
    // "No area" only shows up if something was counted without one (e.g. its area was removed)
    const hasNoArea = db.countLines.some((l) => l.countId === count.id && l.areaId === null);
    const tabs = [...db.areas.map((a) => ({ id: a.id, name: a.name })), ...(hasNoArea || db.areas.length === 0 ? [{ id: "none", name: t("No area") }] : [])];
    const areaId = tab === "none" ? null : tab;

    // A row just counted by voice: light it up and bring it into view
    function counted(formatId: string) {
        setFlashId(null);
        requestAnimationFrame(() => setFlashId(formatId));
        document.getElementById("count-row-" + formatId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    // Every format, filtered by search and family, sorted by family then name
    const wanted = search.trim().toLowerCase();
    const formats = db.formats
        .map((format) => ({ format, product: findById(db.products, format.productId) }))
        .filter(({ product }) => product !== null)
        .filter(({ format, product }) => wanted === "" || product!.name.toLowerCase().includes(wanted) || (format.barcode !== "" && plainBarcode(format.barcode) === plainBarcode(wanted)))
        .filter(({ product }) => family === "" || product!.family === family)
        .sort((a, b) => a.product!.family.localeCompare(b.product!.family) || a.product!.name.localeCompare(b.product!.name));

    // A barcode was scanned (by a scanner typing into search, or the camera)
    //     IF the count is finished, or we're on the Summary tab, say so
    //     IF no bottle has that barcode, ask which one it is (and remember)
    //     ELSE add one loose unit of it in this area, and highlight the row
    function scan(code: string) {
        const trimmed = code.trim();
        if (trimmed === "") return;
        const format = bottleWithBarcode(db, trimmed);
        if (locked) return setScanNote({ text: t("This count is finished. Reopen it to keep counting."), ok: false });
        if (tab === SUMMARY) return setScanNote({ text: t("Pick an area tab first, then scan."), ok: false });
        if (format === null) {
            setScanNote(null);
            setSearch("");
            return setNewCode(trimmed);
        }
        addOne(format);
    }

    function addOne(format: Format) {
        const line = findCountLine(count!.id, areaId, format.id);
        const units = (line?.units ?? 0) + 1;
        setCount(count!.id, areaId, format.id, line?.cases ?? 0, units);
        setSearch("");
        setFlashId(format.id);
        setScanNote({ text: shownLabel(format) + ": " + t("{n} loose here", { n: formatAmount(units) }), ok: true });
    }

    function remove() {
        if (!confirm(t("Delete this count?"))) return;
        deleteCount(count!.id);
        navigate("/inventory");
    }

    return (
        <div className="page">
            <Link to="/inventory" className="back">← {t("Inventory")}</Link>
            <div className="page-header">
                <div>
                    <h1>{count.name}</h1>
                    <div className="tags">
                        <Status status={count.status} />
                        <span className="tag">{locked ? formatDate(count.countedAt) + " · " + countTimeLabel(count) : t("started {day}", { day: formatDate(count.countedAt) })}</span>
                        <span className="tag house">{shelfValue(totals)}</span>
                    </div>
                </div>
                <div className="button-row">
                    {locked
                        ? <button className="secondary" onClick={() => updateCount(count.id, { status: "open" })}>{t("Reopen")}</button>
                        : <button onClick={() => setFinishing(true)}>{t("Finish count")}</button>}
                    <button className="secondary" onClick={() => window.print()}>{t("Print")}</button>
                    <button className="danger" onClick={remove}>{t("Delete")}</button>
                </div>
            </div>

            {!locked && (
                <section className="card no-print">
                    <div className="form-grid">
                        <label className="form-field"><span>{t("Name")}</span>
                            <TextInput value={count.name} required onSave={(name) => updateCount(count.id, { name })} /></label>
                    </div>
                </section>
            )}

            <div className="tab-row no-print" role="tablist">
                {tabs.map((area) => (
                    <button key={area.id} role="tab" aria-selected={tab === area.id} className={"tab" + (tab === area.id ? " active" : "")} onClick={() => setTab(area.id)}>
                        {area.name}
                    </button>
                ))}
                <button role="tab" aria-selected={tab === SUMMARY} className={"tab" + (tab === SUMMARY ? " active" : "")} onClick={() => setTab(SUMMARY)}>
                    {t("Summary")}
                </button>
            </div>

            <Presence>{finishing && <FinishSheet countId={count.id} onClose={() => setFinishing(false)} />}</Presence>
            <Presence>{newCode !== null && <WhichBottle code={newCode} onClose={() => setNewCode(null)}
                onPick={(format) => { setNewCode(null); if (linkBarcode(format.id, newCode)) addOne(format); }} />}</Presence>

            <div className="toolbar no-print">
                <input type="search" placeholder={t("Search or scan a barcode…")} value={search} aria-label={t("Search or scan")}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && /^\d{6,}$/.test(search.trim())) scan(search); }} />
                {!locked && cameraScanAvailable() && !scanning && (
                    <button className="secondary" onClick={() => setScanning(true)}>{t("Scan with camera")}</button>
                )}
                {!locked && canListen() && !voice && tab !== SUMMARY && (
                    <button className="secondary" onClick={() => setVoice(true)}>{t("Count by voice")}</button>
                )}
                <label className="inline-label">
                    {t("Family")}
                    <select value={family} onChange={(e) => setFamily(e.target.value)}>
                        <option value="">{t("All")}</option>
                        {FAMILIES.map((f) => <option key={f} value={f}>{t(f)}</option>)}
                    </select>
                </label>
            </div>

            {scanNote && <p className={"scan-note no-print " + (scanNote.ok ? "success" : "error")} role="status">{scanNote.text}</p>}
            {scanning && !locked && <BarcodeScanner paused={newCode !== null} onScan={scan} onClose={() => setScanning(false)} />}

            {formats.length === 0 ? (
                <section className="card empty">
                    {db.formats.length === 0 ? <Phrase text="No products to count yet. Add some on [Products]." links={["/products"]} /> : t("Nothing matches.")}
                </section>
            ) : tab === SUMMARY ? (
                <SummaryTable costs={totals.costs} formats={formats.map((f) => f.format)} totals={totals.units} complete={totals.unpriced === 0} />
            ) : (
                <section className="card table-card">
                    <div className="table-scroll">
                        <table className="table count-sheet">
                            <thead>
                                <tr>
                                    <th>{t("Product")}</th>
                                    <th>{t("Cases")}</th>
                                    <th>{t("Loose")}</th>
                                    <th className="num hide-phone">{t("Here")}</th>
                                    <th className="num hide-phone">{t("All areas")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {formats.map(({ format }) => (
                                    <CountRow key={format.id} countId={count.id} areaId={areaId} format={format}
                                        total={totals.units.get(format.id) ?? 0} locked={locked} flash={flashId === format.id}
                                        pickerOpen={pickerFor === format.id}
                                        onPicker={(open) => setPickerFor(open ? format.id : null)} />
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
            {voice && !locked && tab !== SUMMARY && (
                <VoiceCount countId={count.id} areaId={areaId} areaName={tabs.find((area) => area.id === tab)?.name ?? ""}
                    onCounted={counted} onClose={() => setVoice(false)} />
            )}
            {/* FIXME: let each product belong to certain areas, so each tab only lists what's kept there */}
        </div>
    );
}


// One product on the count sheet for one area
interface RowProps {
    countId: string;
    areaId: string | null;
    format: Format;
    total: number;
    locked: boolean;
    flash: boolean;                       // just scanned
    pickerOpen: boolean;
    onPicker: (open: boolean) => void;
}

function CountRow({ countId, areaId, format, total, locked, flash, pickerOpen, onPicker }: RowProps) {
    const line = findCountLine(countId, areaId, format.id);
    const today = caseSize(format.id);
    const cases = line?.cases ?? 0;
    // What's in a case: what it was when counted, ELSE the size just picked, ELSE the likely one
    const [picked, setPicked] = useState<number | null>(null);
    const sizes = caseSizes(format.id);
    const size = line !== null && cases > 0 ? countedCase(line)
        : picked !== null && sizes.includes(picked) ? picked : startingCase(countId, format.id);
    const choices = sizes.includes(size) ? sizes : [...sizes, size].sort((a, b) => a - b);   // an old size stays on the list
    const canPick = !locked && sizes.length > 1;
    const units = line?.units ?? 0;
    const word = unitWord(format);
    // Split loose units into full bottles + the open one: 3.4 -> 3 full, 0.4 open
    const whole = Math.floor(units + 0.001);
    const open = Math.round((units - whole) * 10) / 10;
    // Only liquids come in partial bottles (not "each" limes)
    const pourable = familyOf(format.sizeUnit) === "volume";

    // IF cases are already typed, change what they hold
    // Remember the pick either way, for the next cases typed here
    function pickSize(next: number) {
        setPicked(next);
        if (line !== null && cases > 0) switchCase(line, next);
    }

    return (
        <Fragment>
        <tr id={"count-row-" + format.id} className={(line ? "counted" : "") + (flash ? " just-scanned" : "")}>
            <td>
                <strong>{shownLabel(format)}</strong>
                {canPick ? (
                    <label className="case-pick muted small">{t("case of")}
                        <select value={size} aria-label={t("Case size of {name}", { name: shownLabel(format) })} onChange={(e) => pickSize(Number(e.target.value))}>
                            {choices.map((n) => <option key={n} value={n}>{formatAmount(n)}</option>)}
                        </select>
                    </label>
                ) : size > 1 && <div className="muted small">{t("case = {n} {things}", { n: size, things: countText(word, size) })}</div>}
                {/* The case changed while this count was open: were these the new ones? */}
                {!locked && !canPick && line !== null && size !== today && (
                    <button className="link-button small" onClick={() => switchCase(line, today)}>{t("Cases hold {n} now. Use {n}", { n: today })}</button>
                )}
            </td>
            <td>
                {size === 1 ? <span className="muted">—</span>
                    : locked ? formatAmount(cases)
                    : <AmountInput value={line ? cases : null} allowBlank placeholder="0" className="qty-input" ariaLabel={t("Cases")}
                        onSave={(v) => setCount(countId, areaId, format.id, v ?? 0, units, size)} />}
            </td>
            <td>
                {/* A finished count is shown, not edited (Reopen it to change) */}
                {locked ? formatAmount(units)
                    : <AmountInput value={line ? units : null} allowBlank placeholder="0" className="qty-input" ariaLabel={t("Loose {things}", { things: countText(word, 2) })}
                        onSave={(v) => setCount(countId, areaId, format.id, cases, v ?? 0)} />}
                <span className="muted small"> {countText(word, 2)}</span>
                {pourable && !locked && (
                    <button className={"open-bottle" + (open > 0 ? " has-open" : "")} aria-label={t("Open bottle level")} aria-expanded={pickerOpen}
                        onClick={() => onPicker(!pickerOpen)}>
                        <MiniBottle level={open} />{open > 0 ? "." + Math.round(open * 10) : t("+ open")}
                    </button>
                )}
            </td>
            <td className="num hide-phone">{line ? formatAmount(lineUnits(line)) : "—"}</td>
            <td className="num hide-phone">{total > 0 ? formatAmount(total) : "—"}</td>
        </tr>
        {pickerOpen && (
            <tr className="picker-row">
                <td colSpan={5}>
                    <FillPicker value={open}
                        onPick={(level) => setCount(countId, areaId, format.id, cases, whole + level)}
                        onClose={() => onPicker(false)} />
                </td>
            </tr>
        )}
        </Fragment>
    );
}

// A tiny bottle icon filled to the open bottle's level
function MiniBottle({ level }: { level: number }) {
    return (
        <svg viewBox="0 0 12 20" className="mini-bottle" aria-hidden="true">
            <rect x="2" y={18 - level * 12} width="8" height={level * 12} className="mini-liquid" />
            <path d="M4.5 1 h3 v4 l2.5 3 v10 h-8 v-10 l2.5 -3 z" className="mini-outline" />
        </svg>
    );
}


// Totals across all areas, against par, with value
function SummaryTable({ formats, totals, costs, complete }: { formats: Format[]; totals: Map<string, number>; costs: Map<string, number | null>; complete: boolean }) {
    let grand = 0;
    return (
        <section className="card table-card">
            <div className="table-scroll">
                <table className="table stack">
                    <thead>
                        <tr>
                            <th>{t("Product")}</th>
                            <th className="num">{t("Counted")}</th>
                            <th className="num">{t("Par")}</th>
                            <th className="num">{t("Cost each")}</th>
                            <th className="num">{t("Value")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {formats.map((format) => {
                            const have = totals.get(format.id) ?? 0;
                            const cost = costs.get(format.id) ?? unitCost(format.id);       // a finished count: what it cost then
                            const value = cost === null ? null : have * cost;
                            if (value !== null) grand += value;
                            const low = format.par !== null && have < format.par;
                            return (
                                <tr key={format.id}>
                                    <td><Link to={"/products/" + format.productId}>{shownLabel(format)}</Link></td>
                                    <td data-label={t("Counted")} className={"num" + (low ? " warn" : "")}>{formatAmount(have)} {countText(unitWord(format), have === 1 ? 1 : 2)}</td>
                                    <td data-label={t("Par")} className="num">{format.par === null ? "—" : formatAmount(format.par)}</td>
                                    <td data-label={t("Cost each")} className="num">{cost === null ? "—" : formatMoney(cost)}</td>
                                    <td data-label={t("Value")} className="num">{value === null ? "—" : formatMoney(value)}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot>
                        <tr>
                            <td colSpan={4}><strong>{t("Total value")}</strong></td>
                            <td className="num"><strong>{atLeast(grand, complete)}</strong></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </section>
    );
}


// A barcode Agave hasn't seen: which bottle is it? Asked once, then that barcode just scans.
//     Bottles with no barcode yet come first: those are the likely ones
function WhichBottle({ code, onPick, onClose }: { code: string; onPick: (format: Format) => void; onClose: () => void }) {
    const db = useDb();
    const [search, setSearch] = useState("");
    const words = search.trim().toLowerCase();
    const choices = db.formats.filter((f) => f.barcode === "" && shownLabel(f).toLowerCase().includes(words))
        .sort((a, b) => shownLabel(a).localeCompare(shownLabel(b)));
    const SHOWN = 30;
    return (
        <Sheet title={t("Which bottle is this?")} onClose={onClose}>
            <p className="muted small">{t("Barcode {code} is new. Pick its bottle once, and Agave will know it from then on.", { code })}</p>
            <input type="search" placeholder={t("Search your products…")} aria-label={t("Search your products")} value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul className="pick-list">
                {choices.slice(0, SHOWN).map((f) => (
                    <li key={f.id}><button type="button" className="pick-row" onClick={() => onPick(f)}><strong>{shownLabel(f)}</strong></button></li>
                ))}
            </ul>
            {choices.length > SHOWN && <p className="muted small">{t("{n} more. Search to narrow it down.", { n: choices.length - SHOWN })}</p>}
            {choices.length === 0 && <p className="muted small">{t("Nothing here without a barcode matches.")}</p>}
            <p className="small"><Phrase text="Not in your products? [Find it in the bottle catalog]" links={["/catalog"]} /></p>
        </Sheet>
    );
}


// Finishing: when was it counted, and was anything skipped?
//     The time decides which side of the count that day's sales and deliveries land on.
//     Anything skipped counts as 0, so ask before it shows up as "missing" in the variance report.
function FinishSheet({ countId, onClose }: { countId: string; onClose: () => void }) {
    const db = useDb();
    const guess = guessCountTime();
    const [day, setDay] = useState(guess.day);
    const [when, setWhen] = useState<CountTime>(guess.when);
    // Before opening, on a day something was delivered: were those bottles on the shelf yet?
    //     (staff don't get invoices, so a manager is asked on the invoice instead)
    const delivered = when === "open" ? deliveredOn(day) : [];
    const [here, setHere] = useState<Set<string>>(() => new Set(db.invoices.filter((i) => i.arrived === "early").map((i) => i.id)));
    const toggle = (id: string) => setHere((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
    const skipped = notCounted(countId, { countedAt: day, when }, new Set(delivered.filter((i) => here.has(i.id)).map((i) => i.id))).map((id) => findById(db.formats, id)).filter((f) => f !== null);

    function finish() {
        finishCount(countId, day, when);
        for (const invoice of delivered) answerArrival(invoice.id, countId, here.has(invoice.id));
        celebrate("big");
        toast(t("Count finished"), { sub: t("On-hand and inventory value are up to date.") });
        onClose();
    }

    return (
        <Sheet title={t("Finish the count")} onClose={onClose}>
            <p className="muted small">{t("When did you count? That day's sales and deliveries go on the right side of it.")}</p>
            <div className="choice-pair" role="radiogroup" aria-label={t("When")}>
                <button type="button" role="radio" aria-checked={when === "open"} className={"choice" + (when === "open" ? " picked" : "")} onClick={() => setWhen("open")}>
                    <strong>{t("Before opening")}</strong><span className="muted small">{t("sales today come after")}</span>
                </button>
                <button type="button" role="radio" aria-checked={when === "close"} className={"choice" + (when === "close" ? " picked" : "")} onClick={() => setWhen("close")}>
                    <strong>{t("After closing")}</strong><span className="muted small">{t("sales today come before")}</span>
                </button>
            </div>
            <label className="form-field"><span>{t("Business day")}</span>
                <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
            {/* After midnight, tonight still belongs to yesterday until 5am */}
            {guess.lateNight && day === guess.day && (
                <p className="muted small late-night-note">{t("Marked as yesterday ({day}). It's after midnight, so this counts toward last night until 5am.", { day: new Date(day + "T12:00:00").toLocaleDateString(dateStyle(), { weekday: "short", month: "short", day: "numeric" }) })}</p>
            )}

            {delivered.length > 0 && (
                <fieldset className="delivered-today">
                    <legend>{t("Delivered that day. Tick what was already on the shelf when you counted.")}</legend>
                    {delivered.map((i) => (
                        <label key={i.id} className="inline-label">
                            <input type="checkbox" checked={here.has(i.id)} onChange={() => toggle(i.id)} />
                            {findById(db.vendors, i.vendorId)?.companyName ?? t("Delivery")}{i.number && " #" + i.number}
                        </label>
                    ))}
                </fieldset>
            )}

            {skipped.length > 0 && (
                <div className="skipped">
                    <strong>{t(skipped.length === 1 ? "1 thing wasn't counted" : "{n} things weren't counted", { n: skipped.length })}</strong>
                    <p className="muted small">{t(skipped.length === 1
                        ? "You had it last time or got a delivery since. Not counted means 0, which looks like it all went missing."
                        : "You had these last time or got a delivery since. Not counted means 0, which looks like it all went missing.")}</p>
                    <ul className="skipped-list">
                        {skipped.slice(0, 8).map((f) => <li key={f!.id}>{shownLabel(f!)}</li>)}
                        {skipped.length > 8 && <li className="muted">{t("and {n} more", { n: skipped.length - 8 })}</li>}
                    </ul>
                </div>
            )}

            <div className="button-row sheet-buttons">
                <button className="secondary" onClick={onClose}>{t("Keep counting")}</button>
                <button onClick={finish}>{t(skipped.length > 0 ? "They're gone, finish" : "Finish count")}</button>
            </div>
        </Sheet>
    );
}
