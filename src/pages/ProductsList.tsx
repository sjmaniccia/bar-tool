// ===== ProductsList.tsx =====
// The product library: everything the bar buys.
// Search by name, filter by family or vendor, click a row to open it.
// "On hand" comes from the latest closed stock count; red means below par.

import PageTop from "../components/PageTop";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSession } from "../cloud/session";
import { useDb } from "../data/storage";
import { FAMILIES, createProduct, isSupplyFamily } from "../data/library";
import { allOnHand, unitCost, unitWord } from "../data/inventory";
import { countText, sizeText } from "../data/lineText";
import { findById, formatAmount, formatMoney } from "../data/utils";
import { t } from "../language";
import Phrase from "../components/Phrase";

// Two extra filters: everything that can go in recipes, and everything that can't
const INGREDIENTS = "__ingredients";
const SUPPLIES = "__supplies";

export default function ProductsList() {
    const db = useDb();
    const demo = useSession().mode === "local";       // sample data is only for the demo
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [family, setFamily] = useState("");
    const [vendorId, setVendorId] = useState("");

    const wanted = search.trim().toLowerCase();
    const shelf = allOnHand();      // added up once for the whole list

    // Each product that passes the filters
    //     search matches the name, category or producer
    //     family matches (or "All")
    //     at least one way to buy it comes from the vendor (or "All")
    const rows = db.products
        .filter((p) => wanted === "" || [p.name, p.category, p.subcategory, p.producer].some((words) => words.toLowerCase().includes(wanted)))
        .filter((p) => family === "" || p.family === family
            || (family === INGREDIENTS && !isSupplyFamily(p.family)) || (family === SUPPLIES && isSupplyFamily(p.family)))
        .filter((p) => vendorId === "" || db.formats.some((f) => f.productId === p.id &&
            db.purchaseUnits.some((u) => u.formatId === f.id && u.vendorId === vendorId)))
        .sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));

    function newProduct() {
        const id = createProduct(t("New product"), family === SUPPLIES ? "Paper & disposables" : family === "" || family === INGREDIENTS ? "Spirits" : family);
        navigate("/products/" + id);
    }

    return (
        <div className="page">
            <PageTop title={t("Products")} sub={db.products.length === 0 ? t("What you buy and what it costs.") : t(db.products.length === 1 ? "{n} product" : "{n} products", { n: db.products.length })}
                add={{ label: t("Add products"), ways: (
                    <>
                        <Link className="button" to="/catalog">{t("Add from catalog")}</Link>
                        <button className="secondary" onClick={newProduct}>{t("Type one in")}</button>
                    </>
                ) }}
                more={db.products.length > 0 && (
                    <>
                        <label className="form-field">
                            <span>{t("Family")}</span>
                            <select value={family} onChange={(e) => setFamily(e.target.value)}>
                                <option value="">{t("All")}</option>
                                <option value={INGREDIENTS}>{t("Ingredients only")}</option>
                                <option value={SUPPLIES}>{t("Supplies only")}</option>
                                {FAMILIES.map((f) => <option key={f} value={f}>{t(f)}</option>)}
                            </select>
                        </label>
                        <label className="form-field">
                            <span>{t("Vendor")}</span>
                            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                                <option value="">{t("All")}</option>
                                {db.vendors.map((v) => <option key={v.id} value={v.id}>{v.companyName}</option>)}
                            </select>
                        </label>
                    </>
                )} />

            <div className="toolbar">
                <input type="search" placeholder={t("Search products…")} aria-label={t("Search products")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>

            {(family !== "" || vendorId !== "") && (
                <p className="muted small">
                    {t("Only showing {what}.", { what: [family === INGREDIENTS ? t("Ingredients only") : family === SUPPLIES ? t("Supplies only") : family && t(family), findById(db.vendors, vendorId)?.companyName].filter(Boolean).join(", ") })}{" "}
                    <button className="link-button" onClick={() => { setFamily(""); setVendorId(""); }}>{t("Show all")}</button>
                </p>
            )}

            {rows.length === 0 ? (
                <section className="card empty">
                    {db.products.length === 0
                        ? (demo ? <Phrase text="No products yet. [Tick what you carry in the bottle catalog], or load sample data from the [Dashboard]." links={["/catalog", "/dashboard"]} /> : <Phrase text="No products yet. [Tick what you carry in the bottle catalog]." links={["/catalog"]} />)
                        : t("No products match those filters.")}
                </section>
            ) : (
                <div className="card table-card">
                    <div className="table-scroll">
                        <table className="table stack">
                            <thead>
                                <tr>
                                    <th>{t("Product")}</th>
                                    <th className="hide-phone">{t("Category")}</th>
                                    <th className="hide-phone">{t("Counts as")}</th>
                                    <th className="hide-phone">{t("Sizes")}</th>
                                    <th className="num">{t("Cost per unit")}</th>
                                    <th className="num">{t("On hand / par")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((product) => {
                                    const formats = db.formats.filter((f) => f.productId === product.id);
                                    const ingredient = findById(db.ingredients, product.ingredientId);
                                    return (
                                        <tr key={product.id} className="clickable" onClick={() => navigate("/products/" + product.id)}>
                                            <td>
                                                <Link to={"/products/" + product.id} onClick={(e) => e.stopPropagation()}>{product.name}</Link>
                                                {product.producer && <div className="muted small">{product.producer}</div>}
                                            </td>
                                            <td className="hide-phone">
                                                <span className="tag">{t(product.family)}</span>
                                                {product.category && <span className="muted small"> {product.category}{product.subcategory && " · " + product.subcategory}</span>}
                                            </td>
                                            <td className="hide-phone">{ingredient ? ingredient.name : <span className="muted">—</span>}</td>
                                            <td className="small hide-phone">{formats.map((f) => sizeText(f)).join(", ") || "—"}</td>
                                            <td data-label={t("Cost per unit")} className="num">
                                                {formats.map((f) => {
                                                    const cost = unitCost(f.id);
                                                    return <div key={f.id}>{cost === null ? "—" : formatMoney(cost) + " / " + countText(unitWord(f), 1)}</div>;
                                                })}
                                            </td>
                                            <td data-label={t("On hand / par")} className="num">
                                                {formats.map((f) => {
                                                    const have = shelf === null ? null : shelf.get(f.id) ?? 0;
                                                    const low = have !== null && f.par !== null && have < f.par;
                                                    return (
                                                        <div key={f.id} className={low ? "warn" : ""}>
                                                            {have === null ? "—" : formatAmount(have)}
                                                            <span className="muted"> / {f.par === null ? "—" : formatAmount(f.par)}</span>
                                                        </div>
                                                    );
                                                })}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
