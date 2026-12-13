// ===== Catalog.tsx =====
// The bottle catalog: tick what's on your back bar and add it all at once.
// The list itself, the search and the adding live in data/catalog/catalog.ts.
//
//     search, or pick a kind (Spirits, Liqueurs, Wine...) and then a category
//     tap a bottle to pick it       already in your products -> "Yours", can't be picked
//     "Add 12 bottles"              makes the products, each with its size
// Prices aren't in here: those come from your first invoice, or by hand on the product.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArtBackBar } from "../components/HeaderArt";
import { addFromCatalog, CATALOG, CATALOG_KINDS, kindOf, namesWeHave, plainWords, searchCatalog, sizeFor, type CatalogEntry, type CatalogKind } from "../data/catalog/catalog";
import { formatName } from "../data/costing";
import { createProduct } from "../data/library";
import { useDb } from "../data/storage";
import { toast } from "../feedback";

// How many rows to draw at a time (the whole list at once is slow on an older phone)
const SHOWN = 60;

const USUAL_SIZES = [{ code: "750", name: "750 ml" }, { code: "1L", name: "1 L" }];

export default function Catalog() {
    const db = useDb();
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [kind, setKind] = useState<CatalogKind | "all">("all");
    const [category, setCategory] = useState("");
    const [usual, setUsual] = useState("750");
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [limit, setLimit] = useState(SHOWN);

    const have = namesWeHave(db);
    const inKind = useMemo(() => searchCatalog(search, kind), [search, kind]);
    const categories = useMemo(() => kind === "all" ? [] : [...new Set(CATALOG.filter((e) => kindOf(e) === kind).map((e) => e.category))], [kind]);
    const rows = category === "" ? inKind : inKind.filter((e) => e.category === category);

    function pickKind(next: CatalogKind | "all") {
        setKind(next);
        setCategory("");
        setLimit(SHOWN);
    }

    function togglePick(entry: CatalogEntry) {
        const next = new Set(picked);
        if (!next.delete(entry.id)) next.add(entry.id);
        setPicked(next);
    }

    function addPicked() {
        const added = addFromCatalog(CATALOG.filter((e) => picked.has(e.id)), usual);
        setPicked(new Set());
        toast("Added " + added + (added === 1 ? " product" : " products"), {
            sub: "Prices come in with your next invoice.",
            action: { label: "See products", run: () => navigate("/products") }
        });
    }

    function addOwn() {
        const family = kind === "Wine" || kind === "Beer" ? kind : kind === "Mixers & more" ? "Non-alcoholic" : "Spirits";
        navigate("/products/" + createProduct(search.trim() || "New product", family));
    }

    return (
        <div className="page page-narrow">
            <Link to="/products" className="back">← Products</Link>
            <div className="page-header with-art">
                <ArtBackBar />
                <div>
                    <h1>Bottle catalog</h1>
                    <p className="muted">Tap what you carry, then add it all at once.</p>
                </div>
            </div>

            <input type="search" placeholder={"Search " + CATALOG.length.toLocaleString() + " products…"} aria-label="Search the catalog" value={search}
                onChange={(e) => { setSearch(e.target.value); setLimit(SHOWN); }} />

            <div className="catalog-kinds" role="group" aria-label="Kind">
                {(["all", ...CATALOG_KINDS] as const).map((k) => (
                    <button type="button" key={k} className={"catalog-kind" + (k === kind ? " on" : "")} aria-pressed={k === kind} onClick={() => pickKind(k)}>{k === "all" ? "All" : k}</button>
                ))}
            </div>

            <div className="catalog-options">
                {categories.length > 1 && (
                    <select aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setLimit(SHOWN); }}>
                        <option value="">Every category</option>
                        {categories.map((c) => <option key={c}>{c}</option>)}
                    </select>
                )}
                <label className="inline-label">
                    Usual size
                    <select value={usual} onChange={(e) => setUsual(e.target.value)}>
                        {USUAL_SIZES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                    </select>
                </label>
            </div>

            {rows.length > 0 && (
                <ul className="pick-list card">
                    {rows.slice(0, limit).map((entry) => {
                        const ours = have.has(plainWords(entry.name));
                        const on = picked.has(entry.id);
                        const size = sizeFor(entry, usual);
                        return (
                            <li key={entry.id}>
                                <button type="button" className={"pick-row" + (on ? " on" : "")} aria-pressed={ours ? undefined : on} disabled={ours} onClick={() => togglePick(entry)}>
                                    <span className="pick-words">
                                        <strong>{entry.name}</strong>
                                        <span className="muted small">{[entry.subcategory || entry.category, formatName(size), entry.abv === null ? "" : entry.abv + "%"].filter(Boolean).join(" · ")}</span>
                                    </span>
                                    {ours ? <span className="tag">Yours</span> : <span className="pick-tick" aria-hidden="true">{on ? "✓" : ""}</span>}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
            {rows.length === 0 && <section className="card empty">Nothing in the catalog matches.</section>}
            {rows.length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + SHOWN)}>Show more ({(rows.length - limit).toLocaleString()} left)</button>}

            <p className="muted small">
                Not in the list? <button type="button" className="link-button" onClick={addOwn}>{search.trim() === "" ? "Add it yourself" : "Add “" + search.trim() + "” yourself"}</button>.
                Strengths are the usual US label. Check yours, since some change by batch.
            </p>

            {picked.size > 0 && (
                <div className="pick-bar">
                    <button type="button" className="link-button" onClick={() => setPicked(new Set())}>Clear</button>
                    <button type="button" onClick={addPicked}>Add {picked.size} {picked.size === 1 ? "product" : "products"}</button>
                </div>
            )}
        </div>
    );
}
