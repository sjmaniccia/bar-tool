// ===== Places.tsx =====
// All your locations side by side (Numbers → All locations, once you run more than one):
//     sales this week · pour cost · missing · wasted · on the shelf · drinks over target
// The best place in each column is marked, so it's clear who to ask how they do it.
// Tap a location's name to switch to it.

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { switchPlace, useSession } from "../cloud/session";
import { placeData, placesIManage } from "../cloud/places";
import { placeNumbers, type PlaceNumbers } from "../data/placeCompare";
import { businessDay } from "../data/tonight";
import { useDb } from "../data/storage";
import { AT_LEAST_NOTE, atLeast, formatMoney, formatPercent } from "../data/utils";
import { t } from "../language";

type Row = { id: string; name: string; numbers: PlaceNumbers | null; failed: boolean };

// Which way is better for each column
const COLUMNS: { key: keyof PlaceNumbers; label: string; better: "high" | "low"; show: (n: number) => string }[] = [
    { key: "sales", label: "Sales, 7 days", better: "high", show: formatMoney },
    { key: "pourCost", label: "Pour cost", better: "low", show: formatPercent },
    { key: "missing", label: "Missing", better: "low", show: formatMoney },
    { key: "wasted", label: "Wasted", better: "low", show: formatMoney },
    { key: "onShelf", label: "On the shelf", better: "low", show: formatMoney },
    { key: "overTarget", label: "Over target", better: "low", show: (n) => String(n) }
];

export default function Places() {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const places = placesIManage(session.places);
    const [rows, setRows] = useState<Row[]>(() => places.map((p) => ({ id: p.id, name: p.name, numbers: null, failed: false })));
    const today = businessDay();

    // Fetch each location's data, and work out its numbers as it arrives
    useEffect(() => {
        let stopped = false;
        for (const place of places) {
            placeData(place.id)
                .then((data) => !stopped && setRows((old) => old.map((r) => r.id === place.id ? { ...r, numbers: placeNumbers(data, today) } : r)))
                .catch(() => !stopped && setRows((old) => old.map((r) => r.id === place.id ? { ...r, failed: true } : r)));
        }
        return () => { stopped = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session.places.length, db === null]);

    if (places.length < 2) {
        return (
            <div className="page">
                <h1>{t("All locations")}</h1>
                <section className="card empty-state">
                    <p><strong>{t("One location so far.")}</strong></p>
                    <p className="muted">{t("Open a second location and its numbers show up here next to this one. Recipes can be sent between them from each recipe's page.")}</p>
                    <Link to="/places/new">+ {t("Add a location")}</Link>
                </section>
            </div>
        );
    }

    // The best value in each column (only when at least two places have one; a number with a price missing can't win)
    function best(key: keyof PlaceNumbers, better: "high" | "low"): number | null {
        const values = rows.map((r) => r.numbers?.partial.includes(key) ? null : r.numbers?.[key]).filter((v): v is number => typeof v === "number");
        if (values.length < 2 || Math.max(...values) === Math.min(...values)) return null;   // a tie isn't a winner
        return better === "high" ? Math.max(...values) : Math.min(...values);
    }

    async function open(id: string) {
        if (id !== session.place?.id) await switchPlace(id);
        navigate("/dashboard");
    }

    return (
        <div className="page menu-page">
            <div className="page-header">
                <div>
                    <h1>{t("All locations")}</h1>
                    <p className="muted small">{t("This week, side by side. Pour cost and missing are from each location's last two counts.")}</p>
                </div>
            </div>
            <div className="card table-card places-card">
                <table className="places-table">
                    <thead>
                        <tr><th>{t("Location")}</th>{COLUMNS.map((c) => <th key={c.key} className="num">{t(c.label)}</th>)}</tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.id} className={row.id === session.place?.id ? "this-place" : ""}>
                                <td>
                                    <button className="link-button place-name" onClick={() => open(row.id)}>{row.name}</button>
                                    {row.id === session.place?.id && <span className="muted small"> · {t("open now")}</span>}
                                </td>
                                {COLUMNS.map((c) => {
                                    const value = row.numbers?.[c.key];
                                    const complete = row.numbers === null || !row.numbers.partial.includes(c.key);
                                    const top = complete ? best(c.key, c.better) : null;
                                    return (
                                        <td key={c.key} className={"num" + (typeof value === "number" && value === top ? " best" : "")}>
                                            {row.failed ? <span className="muted">{t("couldn't load")}</span>
                                                : row.numbers === null ? <span className="muted">…</span>
                                                : typeof value === "number" ? atLeast(value, complete || c.key === "missing", c.show) : <span className="muted">—</span>}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {rows.some((r) => r.numbers !== null && r.numbers.partial.length > 0) && <p className="muted small">{t(AT_LEAST_NOTE)}</p>}
            <p className="muted small">
                <span className="best-key">{t("Green")}</span> {t("is the best in each column. Send a recipe to your other locations from its page, with the")}
                {" "}<svg className="inline-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12 M7 8l5-5 5 5 M5 13v7h14v-7" /></svg> {t("button.")}
            </p>
        </div>
    );
}
