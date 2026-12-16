// ===== Notices.tsx =====
// The banner above the tabs on a phone: what you haven't dealt with yet, one at a time.
//
//     [📌  Patio opens at 5. Push the Gimlet.            [Heard!] ]
//          Pre-shift · Spencer
//
// Only on Home: everywhere else you're in the middle of something, and the screen is for that.
// It fades in when Home opens, stays a few seconds, and fades out, so it never sits on the screen.
// Each time, it's the one you've seen least this visit, so they take turns.
//     TAP          go where it's about (and it rests for the rest of this visit)
//     SWIPE RIGHT  skip it: the next one slides in, and the skipped one rests for 30 minutes
//                  (it doesn't count as heard)
//     ITS BUTTON   deals with it right there ("Heard!", "Invite", "Plan it")
// Nothing to show: no banner at all.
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
// DURING SETUP (first recipes, then the team) reminders wait: they'd cover the step's own buttons.
// Pre-shift notes, 86s, changed specs and prices still come up.
//
// A finger on it keeps it up. With Reduce Motion on it fades without sliding.

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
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
import { isRecipesOnly } from "../data/place";
import { nextStep, setupSteps, useSetupPrefs } from "../data/setup";
import { atLeast, findById, formatMoney, formatPercent } from "../data/utils";
import { useMemberNames } from "../cloud/names";
import { t } from "../language";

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
function seenKey(userId: string, placeId: string): string {
    return "agave.notices." + userId + "." + placeId;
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
    const placeId = session.place?.id ?? "";
    const runs = session.mode === "ready" && canRun(session.place);
    const key = seenKey(session.userId ?? "", placeId);
    const [seen, setSeen] = useState<string[]>(() => loadSeen(key));
    const [alerts, setAlerts] = useState<PriceAlert[]>([]);
    const today = businessDay();
    const { later } = useSetupPrefs(placeId || "local");

    useEffect(() => setSeen(loadSeen(key)), [key]);

    // Price changes (owners and GMs), fresh when the app comes back
    useEffect(() => {
        if (!runs || !placeId) return;
        let gone = false;
        const load = () => void loadAlerts(placeId).then((list) => !gone && setAlerts(list.filter((a) => a.at > seenUntil(placeId))));
        load();
        const again = () => document.visibilityState === "visible" && load();
        document.addEventListener("visibilitychange", again);
        return () => { gone = true; document.removeEventListener("visibilitychange", again); };
    }, [runs, placeId]);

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
            sub: t("Pre-shift · {name}", { name: names.get(note.createdBy) ?? t("your manager") }),
            action: { label: t("Heard!"), run: () => markHeard("note:" + note.id) }, open: () => navigate("/tonight")
        });
    }

    // What's 86'd (not by me, not heard yet)
    for (const item of eightySixed(db)) {
        if (item.createdBy === session.userId || iHeard("86:" + item.id, db)) continue;
        list.push({
            id: "86-" + item.id, icon: ICON.out, tone: "out", title: t("{what} is 86'd", { what: item.name }),
            sub: t("Out for tonight"), action: { label: t("Heard!"), run: () => markHeard("86:" + item.id) }, open: () => navigate("/tonight")
        });
    }

    // A spec that changed since I learned it, then today's practice (staff)
    const cards = studyCards(db, null, true);
    for (const card of cards) {
        const recipe = findById(db.recipes, card.id);
        if (!recipe || !needsRelearn(cardOf(card.id, undefined, db), recipe, db)) continue;
        list.push({
            id: "spec-" + card.id, icon: ICON.spec, tone: "alert", title: t("{drink} spec changed", { drink: card.name }),
            sub: t("Take a look before service"), action: { label: t("Heard!"), run: () => hearSpec(card.id) }, open: () => navigate("/recipes/" + card.id)
        });
    }
    if (staff && cards.length > 0 && fresh("practice-" + today)) {
        const due = practiceQueue(cards).length;
        if (due > 0) list.push({
            id: "practice", icon: ICON.practice, tone: "plain", title: t(due === 1 ? "Practice {n} drink" : "Practice {n} drinks", { n: due }),
            sub: t("About a minute"), action: { label: t("Go"), run: () => { dealt("practice-" + today); navigate("/training"); } },
            open: () => { dealt("practice-" + today); navigate("/training"); }
        });
    }

    // Price changes managers made
    for (const a of alerts.slice(0, 3)) {
        const heard = () => { markSeen(placeId, a.at); setAlerts((now) => now.filter((x) => x.at > a.at)); };
        list.push({
            id: "price-" + a.id, icon: ICON.price, tone: "alert", title: t("{drink} is now {price}", { drink: a.recipeName, price: money(a.newPrice) }),
            sub: t("Was {price} · changed by {name}", { price: money(a.oldPrice), name: a.byName }),
            action: { label: t("Heard!"), run: heard }, open: () => { heard(); navigate("/recipes/" + a.recipeId); }
        });
    }

    // Getting the team in
    if (onInvite && team && team.waiting > 0) {
        list.push({
            id: "invites", icon: ICON.invite, tone: "alert",
            title: t(team.waiting === 1 ? "{n} person hasn't joined" : "{n} people haven't joined", { n: team.waiting }),
            sub: t("Text them the link again"), action: { label: t("Text again"), run: onInvite }, open: onInvite
        });
    }
    else if (onInvite && team && team.joined === 1) {
        list.push({ id: "invites", icon: ICON.invite, tone: "alert", title: t("Just you so far"), sub: t("Bring your team in"), action: { label: t("Invite"), run: onInvite }, open: onInvite });
    }

    if (!staff) {
        // Paperwork
        const waiting = db.invoices.filter((i) => i.status !== "approved");
        if (waiting.length > 0) list.push({
            id: "invoices", icon: ICON.invoice, tone: "plain",
            title: t(waiting.length === 1 ? "{n} invoice to approve" : "{n} invoices to approve", { n: waiting.length }),
            sub: t("Prices update when you do"), open: () => navigate(waiting.length === 1 ? "/invoices/" + waiting[0].id : "/invoices")
        });
        const counting = db.stockCounts.find((c) => c.status === "open");
        if (counting) list.push({ id: "count", icon: ICON.count, tone: "plain", title: t("Finish {what}", { what: counting.name }), sub: t("Pick up where you left off"), open: () => navigate("/inventory/" + counting.id) });

        // Costs running high
        for (const recipe of recipesOverTarget().slice(0, 2)) {
            if (!fresh("cost-" + recipe.id + "-" + today)) continue;
            const s = summarize(recipe);
            list.push({
                id: "cost-" + recipe.id, icon: ICON.cost, tone: "plain", title: t("{drink} costs {percent}", { drink: recipe.name, percent: atLeast(s.ingredientRatio ?? 0, s.complete, formatPercent) }),
                sub: s.complete ? t("{price} would fix it", { price: formatMoney(Math.ceil(s.suggestedPrice)) }) : t("No price yet for {what}, so it could be more", { what: s.missing[0] }),
                action: { label: t("Later"), run: () => dealt("cost-" + recipe.id + "-" + today) }, open: () => navigate("/recipes/" + recipe.id)
            });
        }

        // A holiday coming up with nothing planned
        // (a recipe book has no location, so no events to plan)
        const next = isRecipesOnly(db) ? undefined : upcomingHolidays(today, 70, hiddenHolidays(placeId || "local")).find((u) => u.inWindow && !eventFor(u.key, db));
        if (next && fresh("holiday-" + next.key)) list.push({
            id: "holiday-" + next.key, icon: ICON.holiday, tone: "plain", title: t(next.holiday.name) + " " + whenLabel(next.daysAway).toLowerCase(),
            sub: t(next.holiday.idea), action: { label: t("Plan it"), run: () => { dealt("holiday-" + next.key); navigate("/events?holiday=" + next.key); } },
            open: () => { dealt("holiday-" + next.key); navigate("/events?holiday=" + next.key); }
        });
    }

    // Still on the first two setup steps? (the team counts as just them until it's loaded)
    const step = staff || isRecipesOnly(db) ? null : nextStep(setupSteps(db, session.mode === "ready" ? team?.joined ?? 1 : null), later);
    if (step?.id === "recipes" || step?.id === "team") return list.filter((n) => n.tone !== "plain" && n.id !== "invites");
    return list;
}

function money(n: number | null): string {
    return n === null ? t("no price") : formatMoney(n);
}

// ===== The banner =====

const SHOW_MS = 6000;           // up this long after a page opens
const SWIPE_SKIPS = 0.35;       // past this share of its width, a right swipe skips it
const REST_MS = 30 * 60 * 1000; // a skipped one stays away this long

// Skipped ones and when they can come back, kept on this phone so a reload doesn't undo a skip
const SKIP_KEY = "agave.notices.skipped";
function skippedUntil(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem(SKIP_KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
}
function skip(id: string) {
    const now = Date.now();
    const all = Object.fromEntries(Object.entries(skippedUntil()).filter(([, until]) => until > now));     // drop the old ones
    all[id] = now + REST_MS;
    try { localStorage.setItem(SKIP_KEY, JSON.stringify(all)); } catch { /* it comes back sooner */ }
}
function resting(id: string): boolean {
    return (skippedUntil()[id] ?? 0) > Date.now();
}

// How many times each one has shown this visit (not saved: a fresh visit starts over)
const shownThisVisit = new Map<string, number>();
const restThisVisit = new Set<string>();       // tapped: it's been looked at

export function NoticeStrip({ notices }: { notices: Notice[] }) {
    const location = useLocation();
    const [current, setCurrent] = useState<Notice | null>(null);
    const [up, setUp] = useState(false);
    const [drag, setDrag] = useState(0);
    const [leaving, setLeaving] = useState(false);
    const start = useRef<{ x: number; y: number; id: number } | null>(null);
    const moved = useRef(false);
    const timer = useRef<number | undefined>(undefined);
    const held = useRef(false);
    const latest = useRef(notices);
    latest.current = notices;

    // Leave in a few seconds (not while a finger is on it)
    const leaveLater = useCallback(() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => { if (!held.current) setUp(false); }, SHOW_MS);
    }, []);

    // Pick the one shown least this visit (ties: the most urgent), and bring it in
    const showNext = useCallback(() => {
        const choices = latest.current.filter((n) => !restThisVisit.has(n.id) && !resting(n.id));
        if (choices.length === 0) { setUp(false); return; }
        const pick = choices.reduce((best, n) => ((shownThisVisit.get(n.id) ?? 0) < (shownThisVisit.get(best.id) ?? 0) ? n : best), choices[0]);
        shownThisVisit.set(pick.id, (shownThisVisit.get(pick.id) ?? 0) + 1);
        setCurrent(pick);
        setDrag(0);
        setLeaving(false);
        setUp(true);
        leaveLater();
    }, [leaveLater]);

    // Each page that opens: a short beat, then fade in
    useEffect(() => {
        setUp(false);
        const soon = window.setTimeout(showNext, 450);
        return () => window.clearTimeout(soon);
    }, [location.pathname, showNext]);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    // The one up there was dealt with somewhere else (Heard! on the Tonight page): fade it out
    const stillThere = current ? notices.some((n) => n.id === current.id) : false;
    useEffect(() => { if (current && !stillThere) setUp(false); }, [current, stillThere]);

    if (!current) return null;
    const n = notices.find((x) => x.id === current.id) ?? current;

    // Swipe right to skip. Following the finger only to the right; a short swipe springs back.
    function down(e: React.PointerEvent) {
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        moved.current = false;
        held.current = true;
    }
    function move(e: React.PointerEvent) {
        if (!start.current || start.current.id !== e.pointerId) return;
        const dx = e.clientX - start.current.x;
        const dy = e.clientY - start.current.y;
        if (!moved.current && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
            moved.current = true;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
        if (moved.current) setDrag(Math.max(0, dx));
    }
    function up_(e: React.PointerEvent) {
        held.current = false;
        const width = (e.currentTarget as HTMLElement).offsetWidth || 1;
        if (moved.current && drag > width * SWIPE_SKIPS) {
            // Off to the right, then the next one comes in
            setLeaving(true);
            setDrag(width + 40);
            window.setTimeout(() => {
                skip(n.id);
                showNext();
            }, 220);
        } else {
            setDrag(0);
            leaveLater();
        }
        start.current = null;
    }
    // Don't count the end of a swipe as a tap
    function guard(e: React.MouseEvent) {
        if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; }
    }

    const style = drag > 0 ? { transform: "translateX(" + drag + "px)", opacity: Math.max(0.2, 1 - drag / 320), transition: leaving ? undefined : "none" } : undefined;
    return (
        <div className={"notices" + (up ? " up" : "")} aria-live="polite" aria-hidden={!up}
            onTransitionEnd={() => { if (!up && !leaving) setCurrent((c) => (c && !latest.current.some((x) => x.id === c.id) ? null : c)); }}>
            <div className={"notice " + n.tone} role="group" aria-label={n.title} style={style}
                onPointerDown={down} onPointerMove={move} onPointerUp={up_} onPointerCancel={up_} onClickCapture={guard}>
                <button className="notice-open" tabIndex={up ? 0 : -1} onClick={() => { restThisVisit.add(n.id); setUp(false); n.open(); }}>
                    <span className="notice-icon"><NoticeIcon d={n.icon} /></span>
                    <span className="notice-text"><strong>{n.title}</strong><span>{n.sub}</span></span>
                </button>
                {n.action && (
                    <button className="notice-action" tabIndex={up ? 0 : -1}
                        onClick={() => { n.action!.run(); restThisVisit.add(n.id); setUp(false); }}>{n.action.label}</button>
                )}
            </div>
        </div>
    );
}
