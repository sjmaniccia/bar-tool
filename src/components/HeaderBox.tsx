// ===== HeaderBox.tsx =====
// The big box at the top of a page: a title, a line or two under it, a picture faint behind it
// on the right, and a pill saying what a tap does. Every one in the app is this component, so
// they all match; their look lives in one place in styles.css (search "Header boxes"), driven by
// the --header-box-* colors at the top of the file.
//
//     ┌────────────────────────────────────────┐
//     │                         ░░ art ░░░░░░  │   art: a map, a calendar... (HeaderMap, HeaderCalendar)
//     │ The Copper Still          ░░░░░●░░░░  │   title
//     │ ⌖ 1300 Market St                       │   lines, each with its icon
//     │   Chattanooga, TN 37402   ( Directions )│   pill
//     └────────────────────────────────────────┘
//
//     <HeaderBox title="Tonight" lines={[{ icon: "calendar", text: "Wednesday, December 2" }]} art={<HeaderCalendar />} />
//     <HeaderBox title="Tonight" lines={...} week={<HeaderWeek days={weekDays(db)} />} />    the week strip under the words

import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { mapPicture } from "../cloud/maps";
import { dateStyle, t } from "../language";
import type { WeekDay } from "../data/glance";

const ICONS = {
    pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
    calendar: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",
    glass: "M5 4h14l-7 8z M12 12v7 M8 20h8"
};

export interface HeaderLine {
    icon?: keyof typeof ICONS;
    text: ReactNode | string[];       // a list goes one under the other (a street, then the city)
}

export default function HeaderBox({ title, logo, lines = [], note, pill, art, week, to, onClick, heading = false, compact = false }: {
    title: ReactNode;
    logo?: string | null;
    lines?: HeaderLine[];
    note?: ReactNode;                 // small, under the lines ("Setting up · step 2 of 5")
    pill?: string;                    // what a tap does ("Directions")
    art?: ReactNode;                  // faint behind, on the right
    week?: ReactNode;                 // the week strip, full width under the words (HeaderWeek); the box grows to fit
    to?: string;                      // tap goes here...
    onClick?: () => void;             // ...or does this (neither: just a box)
    heading?: boolean;                // the page's own title (an h1), not a card on Home
    compact?: boolean;                // shorter (--header-box-height-compact), for pages with a lot under it
}) {
    const inside = (
        <>
            {art && <span className="header-box-art" aria-hidden="true">{art}</span>}
            {heading
                ? <h1 className="header-box-title">{title}</h1>
                : <span className="header-box-title">{logo && <img className="header-box-logo" src={logo} alt="" />}{title}</span>}
            {lines.map((line, i) => (
                <span key={i} className="header-box-line">
                    {line.icon && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            {ICONS[line.icon].split(" M").map((part, j) => <path key={j} d={(j === 0 ? "" : "M") + part} />)}
                        </svg>
                    )}
                    <span>{Array.isArray(line.text) ? line.text.map((t, j) => <span key={j}>{t}</span>) : line.text}</span>
                </span>
            ))}
            {note && <span className="header-box-note">{note}</span>}
            {pill && <span className="header-box-pill">{pill}</span>}
            {week}
        </>
    );
    const classes = "header-box" + (compact ? " compact" : "") + (week ? " with-week" : "");
    if (onClick) return <button className={classes} onClick={onClick}>{inside}</button>;
    if (to) return <Link to={to} className={classes}>{inside}</Link>;
    return <header className={classes}>{inside}</header>;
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

// Five weeks around today, crossing months when they do: a week ago, this week (today circled)
// and next week clear, the weeks either side blurred
export function HeaderCalendar() {
    const now = new Date();
    const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const weeks = [-2, -1, 0, 1, 2].map((w) => Array.from({ length: 7 }, (_, d) => new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + w * 7 + d)));
    return (
        <span className="header-cal">
            <span className="header-cal-month">{now.toLocaleDateString(dateStyle(), { month: "long" })}</span>
            <span className="header-cal-grid">
                {t("SMTWTFS").split("").map((d, i) => <span key={"h" + i} className="header-cal-head">{d}</span>)}
                {weeks.map((week, w) => week.map((day) => (
                    <span key={day.toISOString()} className={[
                        w === 0 || w === 4 ? "far" : "",
                        day.getMonth() !== now.getMonth() ? "other" : "",
                        day.toDateString() === now.toDateString() ? "today" : ""
                    ].join(" ").trim()}>{day.getDate()}</span>
                )))}
            </span>
        </span>
    );
}
