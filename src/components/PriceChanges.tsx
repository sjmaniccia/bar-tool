// ===== PriceChanges.tsx =====
// What vendors changed lately, and what it did to the drinks that use it (data/alerts.ts priceChanges):
//     Island White Rum · case    $210 → $252  +20%      Nov 20
//         Daiquiri  12% → 14%                          try $13
// Rises first look like a problem (red); drops are good news (green).

import { usePlan } from "../cloud/plan";
import { useState } from "react";
import { Link } from "react-router";
import { atLeast, formatMoney, formatPercent } from "../data/utils";
import type { PriceChange } from "../data/alerts";
import { t, dateStyle } from "../language";

export default function PriceChanges({ changes, limit = 4, days = 30 }: { changes: PriceChange[]; limit?: number; days?: number }) {
    const [all, setAll] = useState(false);
    const pro = usePlan().isPro;         // price alerts are Agave Pro (data/plans.ts)
    if (changes.length === 0 || !pro) return null;
    const shown = all ? changes : changes.slice(0, limit);
    return (
        <>
            <h2 className="section-label">{t("Price changes")} <span className="muted small">{days === 7 ? t("this week") : t("last {n} days", { n: days })}</span></h2>
            <ul className="card price-changes">
                {shown.map((c) => {
                    const up = c.change > 0;
                    return (
                        <li key={c.purchaseUnitId} className="price-change">
                            <div className="price-change-head">
                                <span className="price-change-name">{c.name}</span>
                                <span className="price-change-move">
                                    {formatMoney(c.before)} → {formatMoney(c.after)}
                                    <span className={"price-pill " + (up ? "up" : "down")}>{up ? "+" : "−"}{formatPercent(Math.abs(c.change))}</span>
                                </span>
                                <span className="muted small">{shortDay(c.on)}</span>
                            </div>
                            {c.recipes.length > 0 ? (
                                <ul className="price-impacts">
                                    {c.recipes.slice(0, 3).map((r) => (
                                        <li key={r.recipe.id}>
                                            <Link to={"/recipes/" + r.recipe.id}>{r.recipe.name}</Link>
                                            <span className={r.overTarget ? "bad-text" : "muted"}>
                                                {r.ratioBefore !== null && r.ratioAfter !== null
                                                    ? atLeast(r.ratioBefore, r.complete, formatPercent) + " → " + atLeast(r.ratioAfter, r.complete, formatPercent) + " " + t("cost")
                                                    : atLeast(r.before, r.complete) + " → " + atLeast(r.after, r.complete)}
                                            </span>
                                            {r.overTarget && r.recipe.menuPrice !== null && r.suggested > r.recipe.menuPrice && (
                                                <span className="price-try">{t("try {price}", { price: atLeast(r.suggested, r.complete) })}</span>
                                            )}
                                        </li>
                                    ))}
                                    {c.recipes.length > 3 && <li className="muted small">{t("+{n} more", { n: c.recipes.length - 3 })}</li>}
                                </ul>
                            ) : <p className="muted small">{t("No drinks on the menu use it.")}</p>}
                        </li>
                    );
                })}
            </ul>
            {changes.length > limit && (
                <button className="link-button small" onClick={() => setAll(!all)}>{all ? t("Show fewer") : t("Show all {n}", { n: changes.length })}</button>
            )}
        </>
    );
}

// "Nov 20"
function shortDay(day: string): string {
    return new Date(day + "T12:00:00").toLocaleDateString(dateStyle(), { month: "short", day: "numeric" });
}
