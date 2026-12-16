// ===== ProductDetail.tsx =====
// One product, edited in place:
//     details        name, family, category, producer, ABV, which ingredient it counts as, tasting notes
//     formats        each way it's packed (1 L bottle), with its par, barcode and what's on hand
//         ways to buy   each purchase unit (case of 12 from a vendor), price, price history

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router";
import { db as database, useDb } from "../data/storage";
import { getOrCreateIngredient } from "../data/actions";
import {
    FAMILIES, isSupply, isSupplyFamily, setSupply, addFormat, addPurchaseUnit, shownBuy, deleteFormat, deleteProduct, deletePurchaseUnit,
    deletePrice, priceHistory, recordPrice, updateFormat, updateIngredient, updateProduct, updatePurchaseUnit
} from "../data/library";
import { onHand, shownLabel, unitCost, unitWord } from "../data/inventory";
import { bottleWithBarcode, linkBarcode } from "../data/barcodes";
import { changePack, fixPack, sizeMatters } from "../data/packSizes";
import { currentEntry, currentPrice } from "../data/prices";
import { countText, sizeText, unitLabel } from "../data/lineText";
import { PURCHASE_UNITS } from "../data/units";
import { findById, formatAmount, formatDate, formatMoney, parseAmount } from "../data/utils";
import type { Format, Product, PurchaseUnit } from "../data/types";
import Sheet from "../components/Sheet";
import TextInput from "../components/TextInput";
import AmountInput from "../components/AmountInput";
import BarcodeScanner from "../components/BarcodeScanner";
import { cameraScanAvailable } from "../components/barcodeReader";
import { toast } from "../feedback";
import { t } from "../language";
import Presence from "../components/Presence";

export default function ProductDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { productId } = useParams();
    const product = findById(db.products, productId ?? null);

    if (product === null) {
        return (
            <div className="page">
                <h1>{t("Product not found")}</h1>
                <Link to="/products">← {t("Products")}</Link>
            </div>
        );
    }

    const formats = db.formats.filter((f) => f.productId === product.id);
    const ingredient = findById(db.ingredients, product.ingredientId);

    // Link the product to an ingredient by name (made if it doesn't exist), or unlink it if blank
    function setIngredient(name: string) {
        const ingredientId = name === "" ? null : getOrCreateIngredient(name).id;
        updateProduct(product!.id, { ingredientId });
    }

    function remove() {
        if (!confirm(t("Delete {name} and all its prices?", { name: product!.name }))) return;
        if (deleteProduct(product!.id)) navigate("/products");
        else alert(t("{name} is on an order or invoice, so it's kept for your records.", { name: product!.name }));
    }

    return (
        <div className="page">
            <Link to="/products" className="back">← {t("Products")}</Link>
            <div className="page-header">
                <div>
                    <h1>{product.name}</h1>
                    <div className="tags">
                        <span className="tag">{t(product.family)}</span>
                        {product.category && <span className="tag">{product.category}</span>}
                        {ingredient && <Link to={"/ingredients/" + ingredient.id} className="tag house">{t("counts as {name}", { name: ingredient.name })}</Link>}
                    </div>
                </div>
                <div className="button-row">
                    <button className="danger" onClick={remove}>{t("Delete")}</button>
                </div>
            </div>

            <DetailsCard product={product} ingredientName={ingredient?.name ?? ""} onIngredient={setIngredient} />

            {formats.map((format) => (
                <FormatCard key={format.id} format={format} product={product} />
            ))}

            <div>
                <button className="secondary" onClick={() => addFormat(product.id)}>+ {t("Add another size")}</button>
                <span className="muted small"> {t("e.g. the same product in a 1.75 L bottle")}</span>
            </div>
        </div>
    );
}


// ----- Details -----

function DetailsCard({ product, ingredientName, onIngredient }: { product: Product; ingredientName: string; onIngredient: (name: string) => void }) {
    const update = (changes: Partial<Product>) => updateProduct(product.id, changes);
    return (
        <section className="card">
            <h2>{t("Details")}</h2>
            <div className="form-grid">
                <label className="form-field span-2">
                    <span>{t("Name")}</span>
                    <TextInput value={product.name} required onSave={(name) => update({ name })} />
                </label>
                <label className="form-field">
                    <span>{t("Family")}</span>
                    <select value={product.family} onChange={(e) => {
                        // Moving into or out of the supplies changes whether it can be an ingredient
                        const toSupply = isSupplyFamily(e.target.value);
                        if (toSupply !== isSupply(product)) setSupply(product.id, toSupply);
                        update({ family: e.target.value });
                    }}>
                        {FAMILIES.map((f) => <option key={f} value={f}>{t(f)}</option>)}
                    </select>
                </label>
                <label className="form-field">
                    <span>{t("Category")}</span>
                    <TextInput value={product.category} placeholder={t("Rum")} onSave={(category) => update({ category })} />
                </label>
                <label className="form-field">
                    <span>{t("Subcategory")}</span>
                    <TextInput value={product.subcategory} placeholder={t("White")} onSave={(subcategory) => update({ subcategory })} />
                </label>
                <label className="form-field">
                    <span>{t("Producer")}</span>
                    <TextInput value={product.producer} placeholder={t("Distillery or brand")} onSave={(producer) => update({ producer })} />
                </label>
                <label className="form-field">
                    <span>{t("ABV %")}</span>
                    <AmountInput value={product.abv} allowBlank placeholder="40" onSave={(abv) => update({ abv })} />
                </label>
                {isSupply(product) ? (
                    <div className="form-field">
                        <span>{t("Counts as ingredient")}</span>
                        <span className="muted small">{t("A supply: it's counted and ordered, but never used in recipes or pour cost.")}</span>
                    </div>
                ) : (
                    <label className="form-field">
                        <span>{t("Counts as ingredient")}</span>
                        <TextInput value={ingredientName} list="ingredient-names" placeholder={t("e.g. White rum")} onSave={onIngredient} />
                    </label>
                )}
            </div>
            <datalist id="ingredient-names">
                {database.ingredients.map((i) => <option key={i.id} value={i.name} />)}
            </datalist>
            <p className="muted small">
                {t("Recipes ask for ingredients (\"White rum\"). Linking this product lets recipes cost it.")}
            </p>
            <label className="form-field">
                <span>{t("Tasting notes")}</span>
                <TextInput multiline value={product.notes} placeholder={t("What it tastes like, where it's from, what to tell a guest. Shows up in Training.")}
                    onSave={(notes) => update({ notes })} />
            </label>
        </section>
    );
}


// ----- One format with its ways to buy -----

function FormatCard({ format, product }: { format: Format; product: Product }) {
    const units = database.purchaseUnits.filter((u) => u.formatId === format.id);
    const ingredient = findById(database.ingredients, product.ingredientId);
    const cost = unitCost(format.id);
    const have = onHand(format.id);
    const word = unitWord(format);
    const update = (changes: Partial<Format>) => updateFormat(format.id, changes);
    const [scanning, setScanning] = useState(false);

    function remove() {
        if (!confirm(t("Remove the {size} size and its prices?", { size: sizeText(format) }))) return;
        if (!deleteFormat(format.id)) alert(t("This size is on an order or invoice, so it's kept for your records."));
    }

    // Save a typed or scanned barcode. IF another bottle has it, say which, and change nothing
    function saveBarcode(code: string) {
        setScanning(false);
        if (code.trim() === "") return update({ barcode: "" });
        if (linkBarcode(format.id, code)) return;
        const other = bottleWithBarcode(database, code);
        toast(t("That barcode is taken"), { sub: other ? t("{name} already has it.", { name: shownLabel(other) }) : t("Try typing it in."), tone: "warn" });
    }

    return (
        <section className="card">
            <div className="card-header">
                <h2>{sizeText(format)}</h2>
                <button className="secondary icon-button" onClick={remove}>{t("Remove size")}</button>
            </div>
            {scanning && <BarcodeScanner onScan={saveBarcode} onClose={() => setScanning(false)} hint={t("Point at the bottle's barcode.")} />}

            <div className="form-grid four">
                <label className="form-field">
                    <span>{t("Size")}</span>
                    <AmountInput value={format.unitSize} onSave={(v) => v !== null && v > 0 && update({ unitSize: v })} />
                </label>
                <label className="form-field">
                    <span>{t("Unit")}</span>
                    <select value={format.sizeUnit} onChange={(e) => update({ sizeUnit: e.target.value })}>
                        {PURCHASE_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                    </select>
                </label>
                <label className="form-field">
                    <span>{t("Packaging")}</span>
                    <TextInput value={format.packaging} placeholder={t("bottle, can, bag, keg")} onSave={(packaging) => update({ packaging })} />
                </label>
                <label className="form-field">
                    <span>{t("Usable %")}</span>
                    <AmountInput value={format.yieldPercent} onSave={(v) => v !== null && v > 0 && v <= 100 && update({ yieldPercent: v })} />
                </label>
                <label className="form-field">
                    <span>{t("Par ({things} to keep)", { things: countText(word, 2) })}</span>
                    <AmountInput value={format.par} allowBlank placeholder={t("None")} onSave={(par) => update({ par })} />
                </label>
                <div className="form-field">
                    <span>{t("Barcode (UPC)")}</span>
                    <TextInput value={format.barcode} placeholder={t("Scan or type it")} ariaLabel={t("Barcode")} onSave={saveBarcode} />
                    {cameraScanAvailable() && !scanning && <button type="button" className="link-button scan-it" onClick={() => setScanning(true)}>{t("Scan it")}</button>}
                </div>
                <div className="form-field">
                    <span>{t("On hand")}</span>
                    <strong className={have !== null && format.par !== null && have < format.par ? "warn" : ""}>
                        {have === null ? t("Not counted yet") : formatAmount(have) + " " + countText(word, have === 1 ? 1 : 2)}
                    </strong>
                </div>
                <div className="form-field">
                    <span>{t("Cost per {thing}", { thing: countText(word, 1) })}</span>
                    <strong>{cost === null ? t("No price yet") : formatMoney(cost)}</strong>
                </div>
            </div>

            <h3>{t("Ways to buy")}</h3>
            {units.length === 0 ? (
                <p className="muted">{t("No way to buy this yet. Add one to give it a price.")}</p>
            ) : (
                <div className="table-scroll">
                    <table className="table compact stack ways-to-buy">
                        <thead>
                            <tr>
                                <th>{t("Buy as")}</th>
                                <th>{t("{things} in it", { things: countText(word, 2) })}</th>
                                <th>{t("Vendor")}</th>
                                <th>SKU</th>
                                <th className="num">{t("Price")}</th>
                                <th>{t("New price")}</th>
                                <th className="num">{t("Per {thing}", { thing: countText(word, 1) })}</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {units.map((unit) => (
                                <UnitRow key={unit.id} unit={unit} word={word}
                                    isHouse={ingredient !== null && ingredient.housePurchaseUnitId === unit.id}
                                    onMakeHouse={ingredient === null ? null : () => updateIngredient(ingredient.id, { housePurchaseUnitId: unit.id, houseRecipeId: null })} />
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <button className="secondary" onClick={() => addPurchaseUnit(format.id)}>+ {t("Add a way to buy")}</button>
        </section>
    );
}


// ----- One purchase unit row (+ its price history when opened) -----

interface UnitRowProps {
    unit: PurchaseUnit;
    word: string;
    isHouse: boolean;
    onMakeHouse: (() => void) | null;
}

function UnitRow({ unit, word, isHouse, onMakeHouse }: UnitRowProps) {
    const [showHistory, setShowHistory] = useState(false);
    const price = currentPrice(unit.id);
    const history = priceHistory(unit.id);
    const current = currentEntry(unit.id);
    const update = (changes: Partial<PurchaseUnit>) => updatePurchaseUnit(unit.id, changes);

    // A new size in the box
    //     IF counts, deliveries or a price used the old one, ask what happened; ELSE just change it
    const [newSize, setNewSize] = useState<number | null>(null);
    const [asked, setAsked] = useState(0);   // goes up when the question closes, so the box shows the saved size
    function resize(size: number) {
        if (sizeMatters(unit.id)) setNewSize(size);
        else changePack(unit.id, size);
    }

    function remove() {
        if (!confirm(t("Remove {name} and its prices?", { name: shownBuy(unit) }))) return;
        if (!deletePurchaseUnit(unit.id)) alert(t("This is on an order or invoice, so it's kept for your records."));
    }

    return (
        <>
            <tr>
                <td>
                    <TextInput value={unit.name} required className="narrow" onSave={(name) => update({ name })} ariaLabel={t("Buy as")} />
                    {isHouse && <span className="tag house">{t("house")}</span>}
                    {!isHouse && onMakeHouse && <button className="link-button" onClick={onMakeHouse}>{t("make house")}</button>}
                </td>
                <td data-label={t("{things} in it", { things: countText(word, 2) })}><AmountInput key={asked} value={unit.unitAmount} className="qty-input" ariaLabel={t("Units in it")}
                    onSave={(v) => v !== null && v > 0 && resize(v)} />
                    <Presence>{newSize !== null && <PackSheet unit={unit} size={newSize} word={word} onClose={() => { setNewSize(null); setAsked(asked + 1); }} />}</Presence></td>
                <td data-label={t("Vendor")}>
                    <select value={unit.vendorId ?? ""} aria-label={t("Vendor")} onChange={(e) => update({ vendorId: e.target.value || null })}>
                        <option value="">{t("No vendor")}</option>
                        {database.vendors.map((v) => <option key={v.id} value={v.id}>{v.companyName}</option>)}
                    </select>
                </td>
                <td data-label="SKU"><TextInput value={unit.sku} className="narrow" placeholder="—" ariaLabel="SKU" onSave={(sku) => update({ sku })} /></td>
                <td className="num" data-label={t("Price")}>
                    {price > 0 ? formatMoney(price) : <span className="muted">—</span>}
                    {history.length > 0 && (
                        <div><button className="link-button" onClick={() => setShowHistory(!showHistory)}>
                            {showHistory ? t("hide") : t("history ({n})", { n: history.length })}
                        </button></div>
                    )}
                </td>
                <td data-label={t("New price")}>
                    {/* The key changes after each new price, which empties the box */}
                    <AmountInput key={history.length} value={null} money allowBlank placeholder="0.00" className="qty-input"
                        ariaLabel={t("New price")} onSave={(v) => v !== null && v > 0 && recordPrice(unit.id, v)} />
                </td>
                <td className="num" data-label={t("Per {thing}", { thing: countText(word, 1) })}>{price > 0 && unit.unitAmount > 0 ? formatMoney(price / unit.unitAmount) : "—"}</td>
                <td className="num" data-remove=""><button className="danger icon-button" aria-label={t("Remove")} onClick={remove}>✕</button></td>
            </tr>
            {showHistory && (
                <tr className="history-row">
                    <td colSpan={8}>
                        <ul className="history">
                            {history.map((entry) => (
                                <li key={entry.id}>
                                    <span>{formatDate(entry.recordedAt)}</span>
                                    <strong>{formatMoney(entry.amount)}</strong>
                                    {entry.unitAmount !== undefined && entry.unitAmount !== unit.unitAmount && <span className="muted small">{t("for {n}", { n: formatAmount(entry.unitAmount) })}</span>}
                                    {entry.id === current?.id && <span className="tag">{t("current")}</span>}
                                    {entry.amount <= 0 && <span className="muted small">{t("free, not used")}</span>}
                                    <button className="link-button" onClick={() => deletePrice(entry.id)}>{t("delete")}</button>
                                </li>
                            ))}
                        </ul>
                        <span className="muted small"> {t("per {name} ({things})", { name: shownBuy(unit), things: countText(word, 2) })}</span>
                    </td>
                </tr>
            )}
        </>
    );
}


// ----- "The case went from 12 to 6": what happened? -----
//     THE VENDOR CHANGED IT   past counts and deliveries stay; type the new price, or leave it blank
//     A MISTAKE               everything that used the wrong size is corrected

function PackSheet({ unit, size, word, onClose }: { unit: PurchaseUnit; size: number; word: string; onClose: () => void }) {
    const [vendorChanged, setVendorChanged] = useState(false);
    const [price, setPrice] = useState("");   // kept as it's typed: on iPhone, tapping Save doesn't leave the box first
    const name = unit.name || "case";

    // Change it, and IF an order that hasn't arrived asks for this, say to check the amount
    function finish(change: () => void) {
        change();
        onClose();
        const ordered = database.orderLines.some((l) => l.purchaseUnitId === unit.id && findById(database.orders, l.orderId)?.status !== "received");
        if (ordered) toast(t("Check your open order"), { sub: t("It counts this by the {name}, and that now holds {n}.", { name, n: formatAmount(size) }), tone: "warn" });
    }

    // IF there's a price, it has to be a real one; blank keeps the cost per bottle
    const [badPrice, setBadPrice] = useState(false);
    function save(e: FormEvent) {
        e.preventDefault();
        const typed = price.replace(/[$,\s]/g, "");
        const amount = typed === "" ? null : parseAmount(typed);
        if (amount !== null && !(amount > 0)) return setBadPrice(true);
        finish(() => changePack(unit.id, size, amount));
    }

    // Drawn on top of the page, not inside the table
    return createPortal(
        <Sheet title={t("{name} of {n}", { name: name.charAt(0).toUpperCase() + name.slice(1), n: formatAmount(unit.unitAmount) }) + " → " + formatAmount(size)} onClose={onClose}>
            {!vendorChanged ? (
                <div className="more-actions">
                    <button onClick={() => setVendorChanged(true)}>{t("The vendor changed it")}</button>
                    <p className="muted small">{t("Past counts and deliveries stay as they were.")}</p>
                    <button className="secondary" onClick={() => finish(() => fixPack(unit.id, size))}>{t("I'm fixing a mistake")}</button>
                    <p className="muted small">{t("Past counts and deliveries that used {n} are corrected too.", { n: formatAmount(unit.unitAmount) })}</p>
                </div>
            ) : (
                <form className="more-actions" onSubmit={save}>
                    <label className="form-field">
                        <span>{t("What does it cost now?")}</span>
                        <input type="text" inputMode="decimal" autoFocus placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} />
                    </label>
                    {badPrice && <p className="warn small">{t("That price doesn't look right. Type it like 105.00, or leave it blank.")}</p>}
                    <p className="muted small">{t("Not sure? Leave it blank: the cost per {thing} stays the same until the next invoice.", { thing: countText(word, 1) })}</p>
                    <button type="submit">{t("Save")}</button>
                </form>
            )}
        </Sheet>,
        document.body
    );
}
