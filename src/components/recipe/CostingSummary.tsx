// ===== CostingSummary.tsx =====
// The row of cost cards on a recipe page:
//     Menu price | Ingredient cost | Labor cost | Total cost | Profit | Suggested price
// Each cost also shows what % of the menu price it takes.
// IF an ingredient has no price yet, costs show as "at least" ($1.32+) and there's no profit to show.

import type { Recipe } from "../../data/types";
import type { RecipeSummary } from "../../data/costing";
import { updateRecipe } from "../../data/actions";
import { atLeast, formatMoney, formatPercent } from "../../data/utils";
import AmountInput from "../AmountInput";
import { usePriceChanged } from "../../cloud/roles";

interface Props {
    recipe: Recipe;
    summary: RecipeSummary;
}

// One small card: a label, a big number, and an optional % of menu price
function Stat({ label, value, ratio, warn = false, note, complete = true }: { label: string; value: string; ratio?: number | null; warn?: boolean; note?: string; complete?: boolean }) {
    return (
        <div className={"stat" + (warn ? " warn" : "")}>
            <span className="stat-label">{label}</span>
            <span className="stat-value">{value}</span>
            {ratio != null && <span className="stat-ratio">{atLeast(ratio, complete, formatPercent)} of price</span>}
            {note && <span className="stat-ratio">{note}</span>}
        </div>
    );
}

export default function CostingSummary({ recipe, summary }: Props) {
    const priceChanged = usePriceChanged();   // a manager changing it: the GM and owner hear (price-alerts.sql)
    const per = summary.perServing || summary.ingredientCost === 0 && !summary.complete ? "" : " /" + recipe.yieldUnit;
    // Red when ingredient cost is more than 5 points over the target for this type
    const overTarget = summary.ingredientRatio !== null && summary.ingredientRatio > summary.targetCost + 0.05;

    return (
        <section className="card">
            <h2>Costing summary {!summary.perServing && <span className="muted small">(per {recipe.yieldUnit})</span>}</h2>
            <div className="stat-row">
                {/* The menu price is typed right here; it saves when you leave the box */}
                <div className="stat price">
                    <span className="stat-label">Menu price</span>
                    {summary.perServing ? (
                        <AmountInput
                            value={recipe.menuPrice}
                            money
                            allowBlank
                            placeholder="Not sold"
                            className="stat-input"
                            ariaLabel="Menu price"
                            onSave={(value) => { const before = recipe.menuPrice; updateRecipe(recipe.id, { menuPrice: value }); priceChanged(before, value); }}
                        />
                    ) : (
                        <span className="stat-ratio">Needs a yield in servings</span>
                    )}
                </div>
                <Stat label="Ingredient cost" value={atLeast(summary.ingredientCost, summary.complete) + per} ratio={summary.ingredientRatio} complete={summary.complete} warn={overTarget} />
                <Stat label="Labor cost" value={formatMoney(summary.laborCost) + per} ratio={summary.laborRatio} />
                <Stat label="Total cost" value={atLeast(summary.totalCost, summary.complete) + per} ratio={summary.totalRatio} complete={summary.complete} />
                <Stat
                    label="Profit"
                    value={summary.profit === null || !summary.complete ? "—" : formatMoney(summary.profit)}
                    ratio={summary.profit === null || summary.menuPrice === null || !summary.complete ? null : summary.profit / summary.menuPrice}
                    note={summary.profit !== null && !summary.complete ? "once every price is in" : undefined}
                    warn={summary.profit !== null && summary.profit < 0}
                />
                <Stat
                    label="Suggested price"
                    value={summary.perServing ? atLeast(summary.suggestedPrice, summary.complete) : "—"}
                    note={"at " + formatPercent(summary.targetCost) + " ingredient cost"}
                />
            </div>
        </section>
    );
}
