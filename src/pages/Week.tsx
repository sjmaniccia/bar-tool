// ===== Week.tsx =====
// "Your week": the owner's wrap-up in one look (data/wrap.ts).
// FIXME: send the same thing as a Monday email. Nothing sends it yet (supabase/email-list.sql), so
// don't promise it on any screen or in the Pro list until it does.
//
//     PLAN IT     the next holiday in its planning window, until it has an event or is skipped
//     SALES       the last 7 days, and the top sellers
//     MONEY       pour cost and $ missing between the last two counts; $ wasted; vendor price changes
//     AHEAD       events in the next 7 days

import { Link, useNavigate } from "react-router";
import { useState } from "react";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { weekSummary } from "../data/wrap";
import { hiddenHolidays, whenLabel } from "../data/holidays";
import IgnoreHoliday from "../components/IgnoreHoliday";
import { businessDay } from "../data/tonight";
import { atLeast, formatDate, formatMoney, formatPercent } from "../data/utils";
import { planHoliday } from "./Events";
import { priceChanges } from "../data/alerts";
import PriceChanges from "../components/PriceChanges";
import { t } from "../language";
import Presence from "../components/Presence";

export default function Week() {
    useDb();
    const session = useSession();
    const navigate = useNavigate();
    const placeId = session.place?.id ?? "local";
    const [hide, setHide] = useState(() => hiddenHolidays(placeId));
    const week = weekSummary(businessDay(), hide);
    const [asking, setAsking] = useState(false);

    return (
        <div className="page week-page">
            <div className="page-header">
                <div>
                    <h1>{t("Your week")}</h1>
                    <p className="muted">{t("{from} to {to}", { from: formatDate(week.from), to: formatDate(week.to) })}</p>
                </div>
            </div>

            {week.holiday && (
                <section className="card plan-prompt">
                    <p className="plan-kicker">{t("Plan ahead")}</p>
                    <h2>{t("{holiday} is {when}", { holiday: t(week.holiday.holiday.name), when: whenLabel(week.holiday.daysAway) })}</h2>
                    <p className="small">{t(week.holiday.holiday.idea)}</p>
                    <div className="button-row">
                        <button onClick={() => navigate("/events/" + planHoliday(week.holiday!.key))}>{t("Plan it")}</button>
                        <button className="secondary" onClick={() => setAsking(true)}>{t("Ignore")}</button>
                    </div>
                    <Presence>{asking && <IgnoreHoliday upcoming={week.holiday} placeId={placeId} onClose={(changed) => { setAsking(false); if (changed) setHide(hiddenHolidays(placeId)); }} />}</Presence>
                </section>
            )}

            <div className="event-stats">
                <div className="stat"><span>{t("Sales")}</span><strong>{week.salesDays > 0 ? formatMoney(week.sales) : "—"}</strong></div>
                <div className="stat"><span>{t("Pour cost")}</span><strong>{week.pourCost !== null ? atLeast(week.pourCost, week.unpriced === 0, formatPercent) : "—"}</strong></div>
                <div className="stat"><span>{t("Missing")}</span><strong>{week.missing !== null ? formatMoney(Math.max(0, week.missing)) : "—"}</strong></div>
                <div className="stat"><span>{t("Wasted")}</span><strong>{atLeast(week.wasted, week.wasteUnpriced === 0)}</strong></div>
            </div>
            <p className="muted small">
                {(week.salesDays > 0 ? t(week.salesDays === 1 ? "Sales from 1 day of reports." : "Sales from {n} days of reports.", { n: week.salesDays }) : t("No sales reports this week: connect Toast or Square on Sales.")) + " "}
                {week.countedOn ? t("Pour cost and missing are from the counts up to {day}.", { day: formatDate(week.countedOn) }) : t("Pour cost and missing need two counts.")}
                {week.unpriced > 0 && " " + t(week.unpriced === 1 ? "1 product in those counts has no price, so both leave it out." : "{n} products in those counts have no price, so both leave them out.", { n: week.unpriced })}
                {week.wasteUnpriced > 0 && " " + t(week.wasteUnpriced === 1 ? "Wasted leaves out 1 entry with no price." : "Wasted leaves out {n} entries with no price.", { n: week.wasteUnpriced })}
            </p>

            {week.topSellers.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("Top sellers")}</h2>
                    {week.topSellers.map((top) => (
                        <div key={top.name} className="change-row"><span>{top.name} <span className="muted small">· {t("{n} sold", { n: Math.round(top.quantity) })}</span></span><strong>{formatMoney(top.revenue)}</strong></div>
                    ))}
                    <Link to="/menu-engineering" className="small">{t("Which drinks earn their spot? Menu engineering →")}</Link>
                </section>
            )}

            <PriceChanges changes={priceChanges(businessDay(), 7)} days={7} limit={3} />

            {week.eventsAhead.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("This week")}</h2>
                    {week.eventsAhead.map((e) => (
                        <Link key={e.id} to={"/events/" + e.id} className="event-row"><strong>{e.name}</strong><span className="muted small">{formatDate(e.date)} · {t("{n} guests", { n: e.guests })}</span></Link>
                    ))}
                </section>
            )}

        </div>
    );
}
