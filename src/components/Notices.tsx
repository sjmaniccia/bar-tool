// ===== Notices.tsx =====
// The strip above the tabs on a phone: what you haven't seen yet, one at a time, moving on by itself.
//
//     [📌  Patio opens at 5. Push the Gimlet.            [Heard!] ]   ● ○ ○ ○
//          Pre-shift · Spencer
//
// Tap one to go where it's about. Its button deals with it right there ("Heard!", "Invite", "Plan it"),
// and then it's gone for you. Nothing unseen: no strip at all.
//
// What can show, most urgent first:
//     everyone          pre-shift notes · what's 86'd · a spec that changed · today's practice (staff)
//     owners and GMs    price changes managers made
//     owners, managers  invites nobody took · invoices to approve · a count still open
//                       · a recipe over its cost target · a holiday coming up with nothing planned
//
// Pre-shift notes, 86s and spec changes use Heard! (data/tonight.ts, data/practice.ts), so managers
// still see "3 of 5 heard". The rest are remembered on this phone.
//
// Moving on: every 5 seconds, paused while a finger is on it and for a while after a swipe.
// With Reduce Motion on, it stays put and you swipe.

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { canRun } from "../cloud/roles";
import { loadAlerts, markSeen, seenUntil, type PriceAlert } from "../cloud/push";
import { businessDay, eightySixed, iHeard, markHeard, todaysNotes } from "../data/tonight";
import { cardOf, hearSpec, needsRelearn, practiceQueue } from "../data/practice";
import { studyCards } from "./TrainingParts";
import { recipesOverTarget } from "../data/alerts";
import { summarize } from "../data/costing";
import { hiddenHolidays, upcomingHolidays, whenLabel } from "../data/holidays";
import { eventFor } from "../data/events";
import { findById, formatMoney, formatPercent } from "../data/utils";
import { useMemberNames } from "../cloud/names";

export interface Notice {
    id: string;
    icon: string;
    tone: "note" | "out" | "alert" | "plain";
    title: string;
    sub: string;
    action?: { label: string; run: () => void };     // deals with it here; then it's gone
    open: () => void;                                // tap anywhere else: go where it's about
}

const ICON = {
    note: "M9 3h6l-1 6 3 3H7l3-3z M12 12v9",
    out: "M5 12h14",
    spec: "M5 4h14l-7 8z M12 12v7 M8 20h8",
    practice: "M4 6h16v10H4z M8 20h8 M12 16v4",
    price: "M12 3v18 M16 7H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8",
    invite: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M18 8v6 M15 11h6",
    invoice: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
    count: "M8 4h8v3H8z M6 5H5v16h14V5h-1 M9 12l2 2 4-4",
    cost: "M4 17l6-6 4 4 6-6 M15 9h5v5",
    holiday: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5"
};

export function NoticeIcon({ d, size = 18 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}

// What this phone has already dealt with (the ones that aren't Heard! records)
function seenKey(userId: string, barId: string): string {
    return "agave.notices." + userId + "." + barId;
}
function loadSeen(key: string): string[] {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
}

export function useNotices({ staff, onInvite, team }: {
    staff: boolean;
    onInvite?: () => void;
    team?: { joined: number | null; waiting: number };
}): Notice[] {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const names = useMemberNames();
    const barId = session.bar?.id ?? "";
    const runs = session.mode === "ready" && canRun(session.bar);
    const key = seenKey(session.userId ?? "", barId);
    const [seen, setSeen] = useState<string[]>(() => loadSeen(key));
    const [alerts, setAlerts] = useState<PriceAlert[]>([]);
    const today = businessDay();

    useEffect(() => setSeen(loadSeen(key)), [key]);

    // Price changes (owners and GMs), fresh when the app comes back
    useEffect(() => {
        if (!runs || !barId) return;
        let gone = false;
        const load = () => void loadAlerts(barId).then((list) => !gone && setAlerts(list.filter((a) => a.at > seenUntil(barId))));
        load();
        const again = () => document.visibilityState === "visible" && load();
        document.addEventListener("visibilitychange", again);
        return () => { gone = true; document.removeEventListener("visibilitychange", again); };
    }, [runs, barId]);

    function dealt(id: string) {
        const next = [...seen, id].slice(-200);
        setSeen(next);
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* shows again next time */ }
    }
    const fresh = (id: string) => !seen.includes(id);

    const list: Notice[] = [];

    // Pre-shift notes not heard yet
    for (const note of todaysNotes(db)) {
        if (note.createdBy === session.userId || iHeard("note:" + note.id, db)) continue;
        list.push({
            id: "note-" + note.id, icon: ICON.note, tone: "note", title: note.text,
            sub: "Pre-shift · " + (names.get(note.createdBy) ?? "your manager"),
            action: { label: "Heard!", run: () => markHeard("note:" + note.id) }, open: () => navigate("/tonight")
        });
    }

    // What's 86'd (not by me, not heard yet)
    for (const item of eightySixed(db)) {
        if (item.createdBy === session.userId || iHeard("86:" + item.id, db)) continue;
        list.push({
            id: "86-" + item.id, icon: ICON.out, tone: "out", title: item.name + " is 86'd",
            sub: "Out for tonight", action: { label: "Heard!", run: () => markHeard("86:" + item.id) }, open: () => navigate("/tonight")
        });
    }

    // A spec that changed since I learned it, then today's practice (staff)
    const cards = studyCards(db, null, true);
    for (const card of cards) {
        const recipe = findById(db.recipes, card.id);
        if (!recipe || !needsRelearn(cardOf(card.id, undefined, db), recipe, db)) continue;
        list.push({
            id: "spec-" + card.id, icon: ICON.spec, tone: "alert", title: card.name + " spec changed",
            sub: "Take a look before service", action: { label: "Heard!", run: () => hearSpec(card.id) }, open: () => navigate("/recipes/" + card.id)
        });
    }
    if (staff && cards.length > 0 && fresh("practice-" + today)) {
        const due = practiceQueue(cards).length;
        if (due > 0) list.push({
            id: "practice", icon: ICON.practice, tone: "plain", title: "Practice " + due + (due === 1 ? " drink" : " drinks"),
            sub: "About a minute", action: { label: "Go", run: () => { dealt("practice-" + today); navigate("/training"); } },
            open: () => { dealt("practice-" + today); navigate("/training"); }
        });
    }

    // Price changes managers made
    for (const a of alerts.slice(0, 3)) {
        const heard = () => { markSeen(barId, a.at); setAlerts((now) => now.filter((x) => x.at > a.at)); };
        list.push({
            id: "price-" + a.id, icon: ICON.price, tone: "alert", title: a.recipeName + " is now " + money(a.newPrice),
            sub: "Was " + money(a.oldPrice) + " · changed by " + a.byName,
            action: { label: "Heard!", run: heard }, open: () => { heard(); navigate("/recipes/" + a.recipeId); }
        });
    }

    // Getting the team in
    if (onInvite && team && team.waiting > 0) {
        list.push({
            id: "invites", icon: ICON.invite, tone: "alert",
            title: team.waiting === 1 ? "1 person hasn't joined" : team.waiting + " people haven't joined",
            sub: "Text them the link again", action: { label: "Text again", run: onInvite }, open: onInvite
        });
    }
    else if (onInvite && team && team.joined === 1) {
        list.push({ id: "invites", icon: ICON.invite, tone: "alert", title: "Just you so far", sub: "Bring your team in", action: { label: "Invite", run: onInvite }, open: onInvite });
    }

    if (!staff) {
        // Paperwork
        const waiting = db.invoices.filter((i) => i.status !== "approved");
        if (waiting.length > 0) list.push({
            id: "invoices", icon: ICON.invoice, tone: "plain",
            title: waiting.length === 1 ? "1 invoice to approve" : waiting.length + " invoices to approve",
            sub: "Prices update when you do", open: () => navigate(waiting.length === 1 ? "/invoices/" + waiting[0].id : "/invoices")
        });
        const counting = db.stockCounts.find((c) => c.status === "open");
        if (counting) list.push({ id: "count", icon: ICON.count, tone: "plain", title: "Finish " + counting.name, sub: "Pick up where you left off", open: () => navigate("/counts/" + counting.id) });

        // Costs running high
        for (const recipe of recipesOverTarget().slice(0, 2)) {
            if (!fresh("cost-" + recipe.id + "-" + today)) continue;
            const s = summarize(recipe);
            list.push({
                id: "cost-" + recipe.id, icon: ICON.cost, tone: "plain", title: recipe.name + " costs " + formatPercent(s.ingredientRatio ?? 0),
                sub: formatMoney(Math.ceil(s.suggestedPrice)) + " would fix it",
                action: { label: "Later", run: () => dealt("cost-" + recipe.id + "-" + today) }, open: () => navigate("/recipes/" + recipe.id)
            });
        }

        // A holiday coming up with nothing planned
        const next = upcomingHolidays(today, 70, hiddenHolidays(barId || "local")).find((u) => u.inWindow && !eventFor(u.key, db));
        if (next && fresh("holiday-" + next.key)) list.push({
            id: "holiday-" + next.key, icon: ICON.holiday, tone: "plain", title: next.holiday.name + " " + whenLabel(next.daysAway).toLowerCase(),
            sub: next.holiday.idea, action: { label: "Plan it", run: () => { dealt("holiday-" + next.key); navigate("/events?holiday=" + next.key); } },
            open: () => { dealt("holiday-" + next.key); navigate("/events?holiday=" + next.key); }
        });
    }
    return list;
}

function money(n: number | null): string {
    return n === null ? "no price" : formatMoney(n);
}

// ===== The strip =====

const EVERY_MS = 5000;
const AFTER_TOUCH_MS = 12000;

export function NoticeStrip({ notices }: { notices: Notice[] }) {
    const track = useRef<HTMLDivElement>(null);
    const [at, setAt] = useState(0);
    const quietUntil = useRef(0);
    const count = notices.length;

    // Keep the dot in step with a swipe
    function scrolled() {
        const el = track.current;
        if (!el || el.clientWidth === 0) return;
        setAt(Math.round(el.scrollLeft / el.clientWidth));
    }

    // Move on by itself (not with Reduce Motion, not while someone's touching it)
    useEffect(() => {
        if (count < 2) return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        const timer = setInterval(() => {
            const el = track.current;
            if (!el || Date.now() < quietUntil.current) return;
            const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % count;
            el.scrollTo({ left: next * el.clientWidth, behavior: next === 0 ? "auto" : "smooth" });
        }, EVERY_MS);
        return () => clearInterval(timer);
    }, [count]);

    // A newer one came in at the front: start from it
    const first = notices[0]?.id ?? "";
    useEffect(() => { track.current?.scrollTo({ left: 0 }); setAt(0); }, [first]);

    // One went away: stay in range
    useEffect(() => {
        if (at >= count && count > 0) track.current?.scrollTo({ left: (count - 1) * (track.current?.clientWidth ?? 0) });
    }, [at, count]);

    if (count === 0) return null;
    const hold = () => { quietUntil.current = Date.now() + AFTER_TOUCH_MS; };

    return (
        <div className="notices" aria-label="What's new" aria-roledescription="carousel">
            <div ref={track} className="notices-track" onScroll={scrolled} onPointerDown={hold} onTouchStart={hold}>
                {notices.map((n, i) => (
                    <div key={n.id} className={"notice " + n.tone} role="group" aria-label={(i + 1) + " of " + count}>
                        <button className="notice-open" onClick={n.open}>
                            <span className="notice-icon"><NoticeIcon d={n.icon} /></span>
                            <span className="notice-text"><strong>{n.title}</strong><span>{n.sub}</span></span>
                        </button>
                        {n.action && <button className="notice-action" onClick={() => { hold(); n.action!.run(); }}>{n.action.label}</button>}
                    </div>
                ))}
            </div>
            {count > 1 && (
                <div className="notices-dots" aria-hidden="true">
                    {notices.map((n, i) => <span key={n.id} className={i === Math.min(at, count - 1) ? "on" : ""} />)}
                </div>
            )}
        </div>
    );
}
