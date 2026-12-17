// ===== HeaderBox.tsx =====
// Two pieces that show where and when:
//     HeaderBox    setting up a location: its name over a faint map of the streets around it
//     HeaderWeek   Tonight's week strip: Sunday to Saturday, today filled green
// (The top of every other page is components/PageTop.tsx.)

import { useState, type ReactNode } from "react";
import { mapPicture } from "../cloud/maps";
import { dateStyle, t } from "../language";
import type { WeekDay } from "../data/glance";

const ICONS = {
    pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4"
};

export interface HeaderLine {
    icon?: keyof typeof ICONS;
    text: ReactNode;
}

export default function HeaderBox({ title, lines = [], art }: {
    title: ReactNode;
    lines?: HeaderLine[];
    art?: ReactNode;                  // faint behind, on the right
}) {
    return (
        <header className="header-box">
            {art && <span className="header-box-art" aria-hidden="true">{art}</span>}
            <span className="header-box-title">{title}</span>
            {lines.map((line, i) => (
                <span key={i} className="header-box-line">
                    {line.icon && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            {ICONS[line.icon].split(" M").map((part, j) => <path key={j} d={(j === 0 ? "" : "M") + part} />)}
                        </svg>
                    )}
                    <span>{line.text}</span>
                </span>
            ))}
        </header>
    );
}

// The map of a place, with a dot on it (fades in once it's loaded)
export function HeaderMap({ lat, lng }: { lat: number; lng: number }) {
    const [loaded, setLoaded] = useState(false);
    return (
        <span className={"header-map" + (loaded ? " loaded" : "")}>
            <img src={mapPicture(lat, lng, 640, 340)} alt="" loading="lazy" onLoad={() => setLoaded(true)} />
            {loaded && <span className="header-map-dot" />}
        </span>
    );
}

// This week, Sunday to Saturday: today filled green, a dot under days with something on them.
//     onPick: the days are buttons (the Tonight page); without it they're just a picture (Home,
//     where the whole box is one tap to Tonight)
export function HeaderWeek({ days, picked, onPick }: { days: WeekDay[]; picked?: string; onPick?: (date: string) => void }) {
    return (
        <span className="header-week" role={onPick ? undefined : "img"}
            aria-label={onPick ? undefined : t("This week:") + " " + days.filter((d) => d.what.length > 0).map((d) => d.letter + " " + d.day + ", " + d.what.join(", ")).join("; ")}>
            {days.map((d) => {
                const classes = "header-week-day" + (d.today ? " today" : "") + (d.past ? " past" : "") + (picked === d.date ? " picked" : "");
                const inside = (
                    <>
                        <span className="header-week-letter">{d.letter}</span>
                        <span className="header-week-num">{d.day}</span>
                        <span className={"header-week-dot" + (d.what.length > 0 ? " on" : "")} />
                    </>
                );
                return onPick
                    ? <button key={d.date} type="button" className={classes} aria-pressed={picked === d.date}
                        aria-label={new Date(d.date + "T12:00:00").toLocaleDateString(dateStyle(), { weekday: "long", month: "long", day: "numeric" }) + (d.what.length ? ": " + d.what.join(", ") : "")}
                        onClick={() => onPick(d.date)}>{inside}</button>
                    : <span key={d.date} className={classes}>{inside}</span>;
            })}
        </span>
    );
}
