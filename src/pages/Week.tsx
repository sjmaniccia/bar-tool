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
import { atLeast, plural, formatDate, formatMoney, formatPercent } from "../data/utils";
import { planHoliday } from "./Events";
import { priceChanges } from "../data/alerts";
import PriceChanges from "../components/PriceChanges";
import { t } from "../language";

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
                    <h1>Your week</h1>
                    <p className="muted">{formatDate(week.from)} to {formatDate(week.to)}</p>
                </div>
            </div>

            {week.holiday && (
                <section className="card plan-prompt">
                    <p className="plan-kicker">Plan ahead</p>
                    <h2>{t("{holiday} is {when}", { holiday: t(week.holiday.holiday.name), when: whenLabel(week.holiday.daysAway) })}</h2>
                    <p className="small">{t(week.holiday.holiday.idea)}</p>
                    <div className="button-row">
                        <button onClick={() => navigate("/events/" + planHoliday(week.holiday!.key))}>Plan it</button>
                        <button className="secondary" onClick={() => setAsking(true)}>Ignore</button>
                    </div>
                    {asking && <IgnoreHoliday upcoming={week.holiday} placeId={placeId} onClose={(changed) => { setAsking(false); if (changed) setHide(hiddenHolidays(placeId)); }} />}
                </section>
            )}

            <div className="event-stats">
                <div className="stat"><span>Sales</span><strong>{week.salesDays > 0 ? formatMoney(week.sales) : "—"}</strong></div>
                <div className="stat"><span>Pour cost</span><strong>{week.pourCost !== null ? atLeast(week.pourCost, week.unpriced === 0, formatPercent) : "—"}</strong></div>
                <div className="stat"><span>Missing</span><strong>{week.missing !== null ? formatMoney(Math.max(0, week.missing)) : "—"}</strong></div>
                <div className="stat"><span>Wasted</span><strong>{atLeast(week.wasted, week.wasteUnpriced === 0)}</strong></div>
            </div>
            <p className="muted small">
                {week.salesDays > 0 ? "Sales from " + week.salesDays + (week.salesDays === 1 ? " day" : " days") + " of reports. " : "No sales reports this week: connect Toast or Square on Sales. "}
                {week.countedOn ? "Pour cost and missing are from the counts up to " + formatDate(week.countedOn) + "." : "Pour cost and missing need two counts."}
                {week.unpriced > 0 && " " + plural(week.unpriced, "product") + " in those counts " + (week.unpriced === 1 ? "has" : "have") + " no price, so both leave " + (week.unpriced === 1 ? "it" : "them") + " out."}
                {week.wasteUnpriced > 0 && " Wasted leaves out " + (week.wasteUnpriced === 1 ? "1 entry" : week.wasteUnpriced + " entries") + " with no price."}
            </p>

            {week.topSellers.length > 0 && (
                <section className="card">
                    <h2 className="card-title">Top sellers</h2>
                    {week.topSellers.map((t) => (
                        <div key={t.name} className="change-row"><span>{t.name} <span className="muted small">· {Math.round(t.quantity)} sold</span></span><strong>{formatMoney(t.revenue)}</strong></div>
                    ))}
                    <Link to="/menu-engineering" className="small">Which drinks earn their spot? Menu engineering →</Link>
                </section>
            )}

            <PriceChanges changes={priceChanges(businessDay(), 7)} days={7} limit={3} />

            {week.eventsAhead.length > 0 && (
                <section className="card">
                    <h2 className="card-title">This week</h2>
                    {week.eventsAhead.map((e) => (
                        <Link key={e.id} to={"/events/" + e.id} className="event-row"><strong>{e.name}</strong><span className="muted small">{formatDate(e.date)} · {e.guests} guests</span></Link>
                    ))}
                </section>
            )}

        </div>
    );
}
