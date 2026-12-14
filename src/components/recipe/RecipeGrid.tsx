// ===== RecipeGrid.tsx =====
// A drink laid out as a grid: ingredients down the side, steps left to right, each step's box as
// tall as the ingredients it uses. data/grid.ts works out the boxes; this only draws them.
//     GridSwitch   the list / grid button (nothing when a recipe has no grid)
//     RecipeGrid   the grid. On the full-screen page, ingredients and steps can be tapped off
// It's a real table, so a screen reader can read it, and wide ones slide sideways under the
// ingredients, which stay put, with a line above saying there are more steps to slide to.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { gridGaps, type Grid } from "../../data/grid";
import { setRecipeStyle, useRecipeStyle } from "../../recipeStyle";
import { t } from "../../language";

const LIST_ICON = "M9 6h11 M9 12h11 M9 18h11 M4.5 6h.01 M4.5 12h.01 M4.5 18h.01";
const GRID_ICON = "M4 5h16v14H4z M12 5v14 M4 12h8 M16 5v14";

//     someone who likes the grid opens a recipe without one -> say so, so nobody thinks it's broken
export function GridSwitch({ grid }: { grid: Grid | null }) {
    const style = useRecipeStyle();
    if (grid === null) return style === "grid" ? <p className="muted small no-print grid-none">{t("No grid for this one yet.")}</p> : null;
    return (
        <div className="segmented grid-switch no-print" role="group" aria-label={t("Recipe layout")}>
            {([["list", t("List"), LIST_ICON], ["grid", t("Grid"), GRID_ICON]] as const).map(([value, label, icon]) => (
                <button key={value} type="button" className={style === value ? "on" : ""} aria-pressed={style === value} aria-label={label} title={label} onClick={() => setRecipeStyle(value)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
                </button>
            ))}
        </div>
    );
}

//     ingredient   what to draw for a line (the page decides: plain, or tappable)
//     step         what to draw for a step (its place in grid.steps)
export default function RecipeGrid({ grid, ingredient, step, big = false }: {
    grid: Grid;
    ingredient: (lineId: string) => ReactNode;
    step: (index: number) => ReactNode;
    big?: boolean;
}) {
    const gaps = gridGaps(grid);
    // Three steps across still fit a phone, in smaller type; more than that slides sideways
    const tight = grid.columns > 2;
    // A column with a long step in it ("Simmer until the sauce coats a spoon...") gets more room
    //     and every column is wide enough for its longest word, so words don't break in half
    const widths = Array.from({ length: grid.columns }, (_, i) => {
        const steps = grid.boxes.filter((b) => b.column === i + 1).flatMap((b) => b.steps.map((s) => grid.steps[s]));
        const longestWord = Math.max(...steps.flatMap((text) => text.split(/[\s-]+/)).map((word) => word.length));
        return Math.max(steps.some((text) => text.length > 60) ? 140 : big ? 76 : 70, Math.ceil(longestWord * (big ? 8.8 : 8.2)) + (big ? 20 : 12));
    });

    // Are there steps past the right edge?
    const slider = useRef<HTMLDivElement>(null);
    const [more, setMore] = useState<"fits" | "more" | "end">("fits");
    useEffect(() => {
        const el = slider.current;
        if (el === null) return;
        const look = () => setMore(el.scrollWidth <= el.clientWidth + 2 ? "fits" : el.scrollLeft + el.clientWidth < el.scrollWidth - 8 ? "more" : "end");
        look();
        el.addEventListener("scroll", look, { passive: true });
        const resized = new ResizeObserver(look);
        resized.observe(el);
        return () => {
            el.removeEventListener("scroll", look);
            resized.disconnect();
        };
    }, [grid.columns, big]);

    return (
        <>
        {more !== "fits" && <p className={"grid-more small" + (more === "end" ? " end" : "")} aria-hidden={more === "end"}>{t("Slide for more steps →")}</p>}
        <div ref={slider} className={"recipe-grid" + (big ? " big" : "") + (tight ? " tight" : "")}>
            <table style={{ minWidth: 96 + widths.reduce((sum, w) => sum + w, 0) }}>
                <colgroup>
                    <col style={{ width: tight ? 96 : grid.columns === 1 ? "58%" : grid.columns === 2 ? "40%" : "31%" }} />
                    {widths.map((w, i) => <col key={i} style={tight ? { width: w } : undefined} />)}
                </colgroup>
                <tbody>
                    {/* First, before anything goes in: straight across the top */}
                    {grid.before.map((s) => <tr key={"before" + s}><td className="grid-before" colSpan={grid.columns + 1}>{step(s)}</td></tr>)}
                    {grid.rows.map((lineId, row) => {
                        // A box or a blank is drawn in its first row and reaches down from there
                        const cells = [
                            ...grid.boxes.filter((b) => b.from === row).map((b) => ({ column: b.column, down: b.to - b.from + 1, across: 1, steps: b.steps })),
                            ...gaps.filter((g) => g.from === row).map((g) => ({ column: g.column, down: g.to - g.from + 1, across: g.span, steps: [] as number[] }))
                        ].sort((a, b) => a.column - b.column);
                        return (
                            <tr key={lineId}>
                                <th scope="row">{ingredient(lineId)}</th>
                                {cells.map((cell) => (
                                    <td key={cell.column} rowSpan={cell.down} colSpan={cell.across} className={cell.steps.length > 0 ? "grid-step" : "grid-blank"}>
                                        {cell.steps.map((s) => <div key={s}>{step(s)}</div>)}
                                    </td>
                                ))}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
        </>
    );
}

// "strain over fresh ice" -> "Strain over fresh ice"
export function stepText(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
