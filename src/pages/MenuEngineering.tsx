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
import { t } from "../language";
import Phrase from "../components/Phrase";

const ORDER: Quadrant[] = ["puzzle", "star", "dog", "plowhorse"];   // reads as the matrix: earns more on top, sells more on the right
function typeLabel(type: RecipeType): string {
    return type === "Cocktail" ? t("Cocktails") : type === "Dish" ? t("Food") : type === "Beer" ? t("Beer") : t("Prep");
}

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
                    <h1>{t("Menu engineering")}</h1>
                    <p className="muted small">{t("What sold in the last {n} days, and what each item earns per sale.", { n: days })}</p>
                </div>
                <div className="segmented" role="group" aria-label={t("Period")}>
                    {[7, 30, 90].map((d) => <button key={d} className={d === days ? "on" : ""} onClick={() => setDays(d)}>{t("{n} days", { n: d })}</button>)}
                </div>
            </div>

            {types.length > 1 && (
                <div className="tab-row compact" role="tablist">
                    {types.map((kind) => (
                        <button key={kind} role="tab" aria-selected={kind === type} className={"tab" + (kind === type ? " active" : "")} onClick={() => setPicked(kind)}>{typeLabel(kind)}</button>
                    ))}
                </div>
            )}

            {m.unpriced.length > 0 && (
                <p className="muted small">
                    {t("Left out until every ingredient has a price:")}{" "}
                    {m.unpriced.map((r, i) => <span key={r.id}>{i > 0 && ", "}<Link to={"/recipes/" + r.id}>{r.name}</Link></span>)}
                </p>
            )}

            {m.items.length < 2 ? (
                <section className="card empty-state">
                    <p><strong>{t(m.unpriced.length > 0 ? "Not enough to compare yet." : "Not enough sales yet.")}</strong></p>
                    <p className="muted">{t("This needs at least two items with sales in the last {n} days, matched to recipes with every ingredient priced. Connect your POS or import a sales report.", { n: days })}</p>
                    <Link to="/sales">{t("Sales")} →</Link>
                </section>
            ) : (
                <>
                    {m.unmatched > 0 && (
                        <p className="muted small">
                            <Phrase text={t(m.unmatched === 1 ? "1 POS item isn't matched to a recipe, so it's left out. [Match it]" : "{n} POS items aren't matched to a recipe, so they're left out. [Match them]", { n: m.unmatched })} links={["/sales"]} />
                        </p>
                    )}

                    {/* The matrix: profit up, popularity across */}
                    <div className="eng-axes">
                        <span className="eng-axis-y muted small">{t("earns more →")}</span>
                        <div className="eng-grid">
                            {ORDER.map((q) => {
                                const items = m.items.filter((i) => i.quadrant === q);
                                return (
                                    <button key={q} className={"eng-box " + q + (open === q ? " open" : "")} onClick={() => setOpen(open === q ? null : q)}>
                                        <span className="eng-box-head">
                                            <strong>{t(QUADRANTS[q].label)}</strong>
                                            <span className="eng-count">{items.length}</span>
                                        </span>
                                        <span className="muted small">{t(QUADRANTS[q].what)}</span>
                                        <span className="eng-names">{items.slice(0, 4).map((i) => i.recipe.name).join(", ")}{items.length > 4 ? " +" + (items.length - 4) : ""}</span>
                                    </button>
                                );
                            })}
                        </div>
                        <span className="eng-axis-x muted small">{t("sells more →")}</span>
                    </div>

                    {open !== null && <p className="card eng-advice"><strong>{t(QUADRANTS[open].label)}:</strong> {t(QUADRANTS[open].advice)}</p>}

                    <h2 className="section-label">{t("Every item")}</h2>
                    <div className="card table-card">
                        <table className="eng-table stack">
                            <thead>
                                <tr><th>{t("Item")}</th><th className="num">{t("Sold")}</th><th className="num">{t("Mix")}</th><th className="num">{t("Earns / sale")}</th><th></th></tr>
                            </thead>
                            <tbody>
                                {m.items.filter((i) => open === null || i.quadrant === open).map((i) => (
                                    <tr key={i.recipe.id}>
                                        <td><Link to={"/recipes/" + i.recipe.id}>{i.recipe.name}</Link></td>
                                        <td data-label={t("Sold")} className="num">{i.sold}</td>
                                        <td data-label={t("Mix")} className={"num" + (i.mix >= m.popularLine ? " strong" : "")}>{formatPercent(i.mix)}</td>
                                        <td data-label={t("Earns / sale")} className={"num" + (i.margin >= m.marginLine ? " strong" : "")}>{formatMoney(i.margin)}</td>
                                        <td><span className={"eng-tag " + i.quadrant}>{t(QUADRANTS[i.quadrant].one)}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="muted small">
                        {t("Popular = at least {percent} of the {n} sold (70% of a fair share). Earns more = at least {money} per sale after cost (the average). Tap a box to see what to do.", { percent: formatPercent(m.popularLine), n: m.totalSold, money: formatMoney(m.marginLine) })}
                    </p>
                </>
            )}
        </div>
    );
}
