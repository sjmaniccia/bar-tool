// ===== Tonight.tsx =====
// Everything about tonight's shift on one page, so Home can stay short:
//     the pre-shift notes (managers post them here), what's 86'd, and who's on.
// At the top, a header box with this week across it (HeaderWeek): today filled green, a dot
// on days with an event, a holiday or notes. Tap a day to see what's on it.
// Today's prep is one line here, when there is any.
// The notices strip and Home's Tonight tile both lead here.

import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { EightySixCard, PreshiftCard } from "../components/Tonight";
import TonightCrew from "../components/TonightCrew";
import { PAGE_ICONS } from "../components/Layout";
import HeaderBox, { HeaderWeek } from "../components/HeaderBox";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { prepLeft, weekDays } from "../data/glance";
import { businessDay, todaysNotes } from "../data/tonight";
import { dateStyle, t } from "../language";

export default function Tonight() {
    const [params] = useSearchParams();
    const db = useDb();
    const staff = useSession().place?.role === "staff";
    const today = businessDay();
    const days = weekDays(db, today, todaysNotes(db).length);
    const prep = prepLeft(db, staff);
    const [picked, setPicked] = useState(today);
    const day = days.find((d) => d.date === picked) ?? days.find((d) => d.today)!;
    const dayName = new Date(day.date + "T12:00:00").toLocaleDateString(dateStyle(), { weekday: "long" });
    return (
        <div className="page tonight-page">
            <HeaderBox heading title={t("Tonight")}
                lines={[{ icon: "calendar", text: new Date().toLocaleDateString(dateStyle(), { weekday: "long", month: "long", day: "numeric" }) }]}
                week={
                    <>
                        <HeaderWeek days={days} picked={picked} onPick={setPicked} />
                        {/* The picked day, in a line: what's on it, and (managers) where to plan it */}
                        <span className="header-week-what" aria-live="polite">
                            <strong>{day.today ? t("Today") : dayName}</strong>
                            {" · "}{day.what.length > 0 ? day.what.join(", ") : t("Nothing planned")}
                            {!staff && !day.today && <>{" · "}<Link to="/events">{t("Plan an event")}</Link></>}
                        </span>
                    </>
                } />
            <PreshiftCard />
            {/* The + menu's "86 something" lands here with ?eightySix=1 */}
            <EightySixCard startOpen={params.get("eightySix") === "1"} />
            {prep.total > 0 && (
                <Link to="/prep" className="needs-row">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PAGE_ICONS["/prep"]} /></svg>
                    <span>
                        <strong>{prep.left === 0 ? t("Prep is done") : t("Prep: {n} of {total} done", { n: prep.total - prep.left, total: prep.total })}</strong>
                        <span>{prep.left === 0 ? t("Everything's made") : prep.next.join(", ") + (prep.left > prep.next.length ? "…" : "")}</span>
                    </span>
                </Link>
            )}
            <TonightCrew />
        </div>
    );
}
