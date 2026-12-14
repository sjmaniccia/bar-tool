// ===== MenuEngineering.tsx =====
// Which drinks earn their spot, from what actually sold (data/menuEngineering.ts):
//     the four boxes first (Stars, Plowhorses, Puzzles, Dogs) with what to do about each,
//     then every item with its numbers. One recipe type at a time; 7, 30 or 90 days.

import { useState } from "react";
import { Link } from "react-router";
import { useDb } from "../data/storage";
import { formatMoney, formatPercent, today } from "../data/utils";
import { engineeredTypes, menuEngineering, QUADRANTS, type Quadrant } from "../data/menuEngineering";
import type { RecipeType } from "../data/types";
import { ArtNumbers } from "../components/HeaderArt";

const ORDER: Quadrant[] = ["puzzle", "star", "dog", "plowhorse"];   // reads as the matrix: earns more on top, sells more on the right
const TYPE_LABEL: Record<RecipeType, string> = { Cocktail: "Cocktails", Dish: "Food", Beer: "Beer", Prep: "Prep" };

export default function MenuEngineering() {
    useDb();
    const day = today();
    const [days, setDays] = useState(30);
    const types = engineeredTypes(day, days);
    const [picked, setPicked] = useState<RecipeType | null>(null);
    const type = picked !== null && types.includes(picked) ? picked : types[0] ?? "Cocktail";
    const m = menuEngineering(type, day, days);
    const [open, setOpen] = useState<Quadrant | null>(null);

    return (
        <div className="page menu-page eng-page">
            <div className="page-header with-art">
                <ArtNumbers />
                <div>
                    <h1>Menu engineering</h1>
                    <p className="muted small">What sold in the last {days} days, and what each item earns per sale.</p>
                </div>
                <div className="segmented" role="group" aria-label="Period">
                    {[7, 30, 90].map((d) => <button key={d} className={d === days ? "on" : ""} onClick={() => setDays(d)}>{d} days</button>)}
                </div>
            </div>

            {types.length > 1 && (
                <div className="tab-row compact" role="tablist">
                    {types.map((t) => (
                        <button key={t} role="tab" aria-selected={t === type} className={"tab" + (t === type ? " active" : "")} onClick={() => setPicked(t)}>{TYPE_LABEL[t]}</button>
                    ))}
                </div>
            )}

            {m.unpriced.length > 0 && (
                <p className="muted small">
                    Left out until every ingredient has a price:{" "}
                    {m.unpriced.map((r, i) => <span key={r.id}>{i > 0 && ", "}<Link to={"/recipes/" + r.id}>{r.name}</Link></span>)}
                </p>
            )}

            {m.items.length < 2 ? (
                <section className="card empty-state">
                    <p><strong>{m.unpriced.length > 0 ? "Not enough to compare yet." : "Not enough sales yet."}</strong></p>
                    <p className="muted">This needs at least two items with sales in the last {days} days, matched to recipes with every ingredient priced. Connect your POS or import a sales report.</p>
                    <Link to="/sales">Sales →</Link>
                </section>
            ) : (
                <>
                    {m.unmatched > 0 && (
                        <p className="muted small">
                            {m.unmatched} POS {m.unmatched === 1 ? "item isn't" : "items aren't"} matched to a recipe, so {m.unmatched === 1 ? "it's" : "they're"} left out. <Link to="/sales">Match them</Link>
                        </p>
                    )}

                    {/* The matrix: profit up, popularity across */}
                    <div className="eng-axes">
                        <span className="eng-axis-y muted small">earns more →</span>
                        <div className="eng-grid">
                            {ORDER.map((q) => {
                                const items = m.items.filter((i) => i.quadrant === q);
                                return (
                                    <button key={q} className={"eng-box " + q + (open === q ? " open" : "")} onClick={() => setOpen(open === q ? null : q)}>
                                        <span className="eng-box-head">
                                            <strong>{QUADRANTS[q].label}</strong>
                                            <span className="eng-count">{items.length}</span>
                                        </span>
                                        <span className="muted small">{QUADRANTS[q].what}</span>
                                        <span className="eng-names">{items.slice(0, 4).map((i) => i.recipe.name).join(", ")}{items.length > 4 ? " +" + (items.length - 4) : ""}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <span className="eng-axis-x muted small">sells more →</span>
                    </div>

                    {open !== null && <p className="card eng-advice"><strong>{QUADRANTS[open].label}:</strong> {QUADRANTS[open].advice}</p>}

                    <h2 className="section-label">Every item</h2>
                    <div className="card table-card">
                        <table className="eng-table">
                            <thead>
                                <tr><th>Item</th><th className="num">Sold</th><th className="num">Mix</th><th className="num">Earns / sale</th><th></th></tr>
                            </thead>
                            <tbody>
                                {m.items.filter((i) => open === null || i.quadrant === open).map((i) => (
                                    <tr key={i.recipe.id}>
                                        <td><Link to={"/recipes/" + i.recipe.id}>{i.recipe.name}</Link></td>
                                        <td className="num">{i.sold}</td>
                                        <td className={"num" + (i.mix >= m.popularLine ? " strong" : "")}>{formatPercent(i.mix)}</td>
                                        <td className={"num" + (i.margin >= m.marginLine ? " strong" : "")}>{formatMoney(i.margin)}</td>
                                        <td><span className={"eng-tag " + i.quadrant}>{QUADRANTS[i.quadrant].label.slice(0, -1)}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="muted small">
                        Popular = at least {formatPercent(m.popularLine)} of the {m.totalSold} sold (70% of a fair share).
                        Earns more = at least {formatMoney(m.marginLine)} per sale after cost (the average). Tap a box to see what to do.
                    </p>
                </>
            )}
        </div>
    );
}
