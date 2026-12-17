// ===== Tiles.tsx =====
// What Home and every section page are made of: big tiles, and quiet lines under them.
//
//     ┌ Inventory ───┐ ┌ Orders ──────┐    BigTile: an icon, a name and ONE thing worth saying.
//     │ Count is due │ │ 2 are ready  │        main = the green one (one per page)
//     └──────────────┘ └──────────────┘        warn = orange words, it's waiting on someone
//     Vendors                        4 ›   QuietLines: the pages used less, one plain line each
//     Waste                  2 this week ›

import type { ReactNode } from "react";
import { Link } from "react-router";
import BoldIcon, { type BoldName } from "./BoldIcon";

export function BigTile({ to, icon, label, sub, main = false, warn = false, onClick }: {
    to?: string; icon: BoldName; label: ReactNode; sub: string; main?: boolean; warn?: boolean; onClick?: () => void;
}) {
    const look = "home-tile" + (main ? " main" : "") + (warn ? " warn" : "");
    const inside = (
        <>
            <BoldIcon name={icon} size={30} />
            <strong>{label}</strong>
            <span>{sub}</span>
        </>
    );
    return onClick
        ? <button className={look} onClick={onClick}>{inside}</button>
        : <Link to={to ?? "/"} className={look}>{inside}</Link>;
}

export interface QuietLine { to: string; label: ReactNode; sub?: string; warn?: boolean }

export function QuietLines({ lines }: { lines: QuietLine[] }) {
    if (lines.length === 0) return null;
    return (
        <div className="card quiet-lines">
            {lines.map((line) => (
                <Link key={line.to} to={line.to} className="quiet-line">
                    <strong>{line.label}</strong>
                    {line.sub && <span className={"quiet-sub" + (line.warn ? " warn" : "")}>{line.sub}</span>}
                    <span className="chevron" aria-hidden="true">›</span>
                </Link>
            ))}
        </div>
    );
}
