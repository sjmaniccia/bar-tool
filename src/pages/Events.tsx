// ===== Events.tsx =====
// Plan parties, holiday nights and catering (data/events.ts).
//
//     CALENDAR not a grid: everything ahead in order, by month. Planned events, and the
//              holidays and fun days with no event yet ("Plan it", or "Ignore": skip this
//              year or never remind me). Past events fold away; ignored days can be undone
//     DETAIL   guests, hours, which drinks -> how many drinks, what to order (in bottles),
//              what to batch, what it costs and what to charge; allergens per drink
//
//     #/events?holiday=stpatricks@2027   (from a reminder) makes that holiday's event and opens it

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { createEvent, deleteEvent, eventFor, eventMath, drinksPerGuest, updateEvent, upcomingEvents } from "../data/events";
import { HOLIDAYS, hiddenHolidays, setFunDays, unhide, upcomingHolidays, type Upcoming } from "../data/holidays";
import EditableTitle from "../components/EditableTitle";
import IgnoreHoliday from "../components/IgnoreHoliday";
import { useSession } from "../cloud/session";
import { businessDay } from "../data/tonight";
import { containsLine } from "../data/allergens";
import { atLeast, findById, formatPercent } from "../data/utils";
import { PrintButton } from "../components/SpecCard";
import type { EventPlan } from "../data/types";
import { EventsArt } from "../components/SectionArt";
import { dateStyle, t } from "../language";
import Presence from "../components/Presence";

// Make the event for a holiday (once), with its idea in the notes
export function planHoliday(key: string): string {
    const existing = eventFor(key);
    if (existing) return existing.id;
    const [id, year] = key.split("@");
    const holiday = HOLIDAYS.find((h) => h.id === id);
    if (!holiday) return createEvent("New event", businessDay());
    const eventId = createEvent(holiday.name, holiday.dateIn(Number(year)), key);
    updateEvent(eventId, { notes: holiday.idea });
    return eventId;
}

export function EventsList() {
    const db = useDb();
    const navigate = useNavigate();
    const session = useSession();
    const placeId = session.place?.id ?? "local";
    const [params] = useSearchParams();
    const [hide, setHide] = useState(() => hiddenHolidays(placeId));
    const [showPast, setShowPast] = useState(false);
    const [ignoring, setIgnoring] = useState<Upcoming | null>(null);   // the holiday being ignored (asks first)
    const today = businessDay();

    // Coming from a holiday reminder: plan it and open it
    useEffect(() => {
        const key = params.get("holiday");
        if (key) navigate("/events/" + planHoliday(key), { replace: true });
    }, [params, navigate]);

    const refresh = () => setHide(hiddenHolidays(placeId));

    // Everything ahead in one list: planned events, and holidays with no event yet
    type Item = { date: string; event?: EventPlan; holiday?: Upcoming };
    const items: Item[] = [
        ...upcomingEvents(today, db).map((event): Item => ({ date: event.date, event })),
        ...upcomingHolidays(today, 366, hide).filter((u) => !eventFor(u.key, db)).map((holiday): Item => ({ date: holiday.date, holiday }))
    ].sort((a, b) => a.date.localeCompare(b.date) || Number(!!a.holiday) - Number(!!b.holiday));
    const months: { label: string; items: Item[] }[] = [];
    for (const item of items) {
        const label = new Date(item.date + "T00:00:00").toLocaleDateString(dateStyle() ?? "en-US", { month: "long", year: "numeric" });
        if (months.at(-1)?.label !== label) months.push({ label, items: [] });
        months.at(-1)!.items.push(item);
    }
    const past = db.events.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));
    const ignored = HOLIDAYS.filter((h) => hide.never.includes(h.id) || hide.skipped.some((k) => k.startsWith(h.id + "@")));

    return (
        <div className="page events-page">
            <div className="page-header with-art">
                <EventsArt />
                <div>
                    <h1>{t("Event calendar")}</h1>
                    <p className="muted">{t("Your events and the days worth planning for, in order. Plan one and it's worked out: drinks, what to order, what to charge.")}</p>
                </div>
                <button className="icon-circle new-circle" aria-label={t("New event")} title={t("New event")} onClick={() => navigate("/events/" + createEvent("New event", today))}>+</button>
            </div>

            {months.length === 0 && <section className="card empty">{t("Nothing coming up. Tap + to plan a party, a holiday night or a catering job.")}</section>}

            {months.map((month) => (
                <section key={month.label} className="card cal-month">
                    <h2 className="card-title">{month.label}</h2>
                    {month.items.map((item) => item.event ? (
                        <Link key={item.event.id} to={"/events/" + item.event.id} className="cal-row cal-event">
                            <DatePill date={item.date} />
                            <span className="cal-main">
                                <span><strong>{item.event.name}</strong>{!item.event.shared && <span className="tag draft-tag">{t("management only")}</span>}</span>
                                <EventLine event={item.event} />
                            </span>
                            <span className="cal-go" aria-hidden="true">›</span>
                        </Link>
                    ) : (
                        <div key={item.holiday!.key} className="cal-row cal-holiday">
                            <DatePill date={item.date} faint />
                            <span className="cal-main">
                                <span>{t(item.holiday!.holiday.name)}{item.holiday!.holiday.fun && <span className="tag fun-tag">{t("fun day")}</span>}</span>
                                <span className="muted small">{t(item.holiday!.holiday.idea)}</span>
                            </span>
                            <span className="cal-actions">
                                <button className={"small-button" + (item.holiday!.inWindow ? "" : " secondary")} onClick={() => navigate("/events/" + planHoliday(item.holiday!.key))}>{t("Plan it")}</button>
                                <button className="link-button small muted" onClick={() => setIgnoring(item.holiday!)}>{t("Ignore")}</button>
                            </span>
                        </div>
                    ))}
                </section>
            ))}

            {past.length > 0 && (
                <section className="card">
                    <button className="link-button cal-past-toggle" onClick={() => setShowPast(!showPast)}>{t(showPast ? "Hide past events ({n})" : "Show past events ({n})", { n: past.length })}</button>
                    {showPast && past.map((e) => (
                        <Link key={e.id} to={"/events/" + e.id} className="cal-row cal-event">
                            <DatePill date={e.date} faint />
                            <span className="cal-main"><strong>{e.name}</strong><EventLine event={e} /></span>
                        </Link>
                    ))}
                </section>
            )}

            <Presence>{ignoring && <IgnoreHoliday upcoming={ignoring} placeId={placeId} onClose={(changed) => { setIgnoring(null); if (changed) refresh(); }} />}</Presence>

            {/* Settings last: the content comes first */}
            <label className="switch-row">
                <span>{t("Fun days")}</span>
                <input type="checkbox" role="switch" className="switch" checked={hide.fun} aria-label={t("Fun days")}
                    onChange={(e) => { setFunDays(placeId, e.target.checked); refresh(); }} />
            </label>

            {ignored.length > 0 && (
                <p className="muted small cal-ignored">
                    {t("Ignored:")} {ignored.map((h, i) => (
                        <span key={h.id}>{i > 0 && ", "}{t(h.name)} ({t(hide.never.includes(h.id) ? "always" : "this year")}) <button className="link-button small" onClick={() => { unhide(placeId, h.id); refresh(); }}>{t("undo")}</button></span>
                    ))}
                </p>
            )}
        </div>
    );
}

// "DEC 31 / Thu"
function DatePill({ date, faint = false }: { date: string; faint?: boolean }) {
    const d = new Date(date + "T00:00:00");
    return (
        <span className={"date-pill" + (faint ? " faint" : "")}>
            <span className="date-pill-day">{d.getDate()}</span>
            <span className="date-pill-week">{d.toLocaleDateString(dateStyle() ?? "en-US", { weekday: "short" })}</span>
        </span>
    );
}

function EventLine({ event }: { event: EventPlan }) {
    const math = eventMath(event);
    return <span className="muted small">{t("{n} guests", { n: event.guests })} · {t(math.totalDrinks === 1 ? "{n} drink" : "{n} drinks", { n: math.totalDrinks })}{math.price > 0 ? " · " + atLeast(math.price, !math.priceGuessLow) : ""}{event.drinks.length === 0 ? " · " + t("pick the drinks") : ""}</span>;
}


// ===== One event =====

export function EventDetail() {
    const db = useDb();
    const navigate = useNavigate();
    const { eventId } = useParams();
    const event = findById(db.events, eventId ?? null);
    const [adding, setAdding] = useState("");

    if (!event) {
        return <div className="page"><p>{t("That event isn't here.")} <Link to="/events">{t("Back to events")}</Link></p></div>;
    }
    const math = eventMath(event, db);
    const recipes = db.recipes.filter((r) => !r.archived && r.type !== "Prep" && !event.drinks.some((d) => d.recipeId === r.id))
        .sort((a, b) => a.name.localeCompare(b.name));
    const set = (changes: Partial<EventPlan>) => updateEvent(event.id, changes);
    const num = (text: string) => Math.max(0, Number(text) || 0);

    function addDrink(recipeId: string) {
        if (!recipeId) return;
        set({ drinks: [...event!.drinks, { recipeId, share: 1 }] });
        setAdding("");
    }

    function share(recipeId: string, change: number) {
        set({ drinks: event!.drinks.map((d) => d.recipeId === recipeId ? { ...d, share: Math.max(1, d.share + change) } : d) });
    }

    return (
        <div className="page event-detail">
            <div className="family-top no-print">
                <Link to="/events" className="back">← {t("Events")}</Link>
                <PrintButton />
            </div>

            <div className="event-name"><EditableTitle value={event.name} label={t("Event name")} onSave={(name) => set({ name })} /></div>

            <section className={"card share-card" + (event.shared ? " shared" : "")}>
                <label className="switch-row bare">
                    <span>
                        <strong>{t("Share with staff")}</strong>
                        <span className="muted small share-why">{event.shared
                            ? t("Staff can see it, and on the day the note below is in their pre-shift notes.")
                            : t("Off: only owners and managers see it. Plan it together, then share it.")}</span>
                    </span>
                    <input type="checkbox" role="switch" className="switch" checked={event.shared === true} aria-label={t("Share with staff")}
                        onChange={(e) => set({ shared: e.target.checked })} />
                </label>
                <label className="form-field staff-note">
                    <span>{t("What staff should know")}</span>
                    <textarea rows={2} value={event.staffNote ?? ""} onChange={(e) => set({ staffNote: e.target.value })}
                        placeholder={t("Doors at 8, the batched Palomas are in the walk-in, wear black")} />
                </label>
            </section>

            <section className="card event-inputs">
                <label className="form-field"><span>{t("Date")}</span><input type="date" value={event.date} onChange={(e) => set({ date: e.target.value })} /></label>
                <label className="form-field"><span>{t("Guests")}</span><input type="number" min={0} inputMode="numeric" value={event.guests} onChange={(e) => set({ guests: num(e.target.value) })} /></label>
                <label className="form-field"><span>{t("Hours")}</span><input type="number" min={0} step={0.5} inputMode="decimal" value={event.hours} onChange={(e) => set({ hours: num(e.target.value) })} /></label>
                <label className="form-field"><span>{t("Drinks each")}</span>
                    <input type="number" min={0} step={0.5} inputMode="decimal" value={event.perGuest ?? ""} placeholder={String(drinksPerGuest({ ...event, perGuest: null }))}
                        onChange={(e) => set({ perGuest: e.target.value === "" ? null : num(e.target.value) })} />
                </label>
                <p className="muted small event-rule">{t("Blank = the usual rule: 2 drinks the first hour, 1 each hour after.")}</p>
            </section>

            <div className="event-stats">
                <div className="stat"><span>{t("Drinks")}</span><strong>{math.totalDrinks}</strong></div>
                <div className="stat"><span>{t("Cost")}</span><strong>{atLeast(math.cost, math.missing.length === 0)}</strong></div>
                <div className="stat"><span>{t("Charge")}</span><strong>{atLeast(math.price, !math.priceGuessLow)}</strong></div>
                <div className="stat"><span>{t("Per guest")}</span><strong>{atLeast(math.perHead, !math.priceGuessLow)}</strong></div>
            </div>
            {math.missing.length > 0 && (
                <p className="warn small">{t("No price yet for {what}, so the cost is at least what's shown.", { what: math.missing.join(", ") })}{math.priceGuessLow ? " " + t("Add it before you quote a price: the charge would be too low.") : ""}</p>
            )}
            {math.costRatio !== null && math.missing.length === 0 && <p className="muted small">{t("Cost is {percent} of the charge. Prices are each drink's menu price, or its cost at your target where it has none.", { percent: formatPercent(math.costRatio) })}</p>}

            <section className="card">
                <h2 className="card-title">{t("Drinks")}</h2>
                {math.drinks.map((d) => (
                    <div key={d.recipe.id} className="event-drink">
                        <span className="event-drink-main">
                            <Link to={"/recipes/" + d.recipe.id}><strong>{d.recipe.name}</strong></Link>
                            <span className="muted small">{t(d.servings === 1 ? "{n} drink" : "{n} drinks", { n: d.servings })} · {t("{amount} cost", { amount: atLeast(d.cost, d.complete) })}</span>
                            {d.allergens.length > 0 && <span className="allergen-line small">{containsLine(d.allergens)}</span>}
                        </span>
                        <span className="share no-print" aria-label={t("Share of the drinks")}>
                            <button className="icon-circle small-circle" aria-label={t("Fewer")} onClick={() => share(d.recipe.id, -1)}>−</button>
                            <span className="share-n">{event.drinks.find((x) => x.recipeId === d.recipe.id)?.share}×</span>
                            <button className="icon-circle small-circle" aria-label={t("More")} onClick={() => share(d.recipe.id, 1)}>+</button>
                            <button className="link-button small muted" onClick={() => set({ drinks: event.drinks.filter((x) => x.recipeId !== d.recipe.id) })}>{t("Remove")}</button>
                        </span>
                    </div>
                ))}
                <select className="no-print event-add" value={adding} onChange={(e) => addDrink(e.target.value)} aria-label={t("Add a drink")}>
                    <option value="">{t("+ Add a drink…")}</option>
                    {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                {event.drinks.length > 1 && <p className="muted small">{t("2× gets twice the share of 1×. Use it for the drink you expect to sell most.")}</p>}
            </section>

            {math.order.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("What to order")}</h2>
                    <table className="data-table event-table">
                        <thead><tr><th>{t("Product")}</th><th>{t("Need")}</th><th>{t("Buy")}</th></tr></thead>
                        <tbody>
                            {math.order.map((o) => <tr key={o.name + o.amount}><td>{o.name}</td><td>{o.amount}</td><td>{o.buy || <span className="muted">{t("set a bottle size")}</span>}</td></tr>)}
                        </tbody>
                    </table>
                    <p className="muted small">{t("Rounded up to whole bottles. What's already on the shelf isn't taken off yet.")}</p>
                </section>
            )}

            {math.prep.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("Batch ahead")}</h2>
                    {math.prep.map((p) => <div key={p.name} className="change-row"><span>{p.name}</span><strong>{p.amount}</strong></div>)}
                </section>
            )}

            <section className="card">
                <h2 className="card-title">{t("Planning notes")} <span className="muted small">{t("(management only)")}</span></h2>
                <textarea className="event-notes" rows={3} value={event.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t("Staffing, ice, glassware, the specials board")} />
            </section>

            <button className="link-button small muted no-print" onClick={() => { if (confirm(t("Delete this event?"))) { deleteEvent(event.id); navigate("/events"); } }}>{t("Delete event")}</button>
        </div>
    );
}
