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
//     ITS BUTTON   deals with it right there ("Heard!")
// Nothing to show: no banner at all.
//
// What can show, most urgent first: only what someone at work said or changed.
//     everyone          pre-shift notes · what's 86'd · a spec that changed
//     managers and up   someone waiting to be approved (gone once anyone answers)
//     owners and GMs    price changes managers made
// Chores don't come up here (practice, invoices, an open count, setup): Home's tiles and its
// one line already say those.
//
// Notes, 86s and spec changes use Heard! (data/tonight.ts, data/practice.ts), so managers still
// see "3 of 5 heard". Price changes are remembered on this phone.
//
// A finger on it keeps it up. With Reduce Motion on it fades without sliding.

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { canRun } from "../cloud/roles";
import { loadAlerts, markSeen, seenUntil, type PriceAlert } from "../cloud/push";
import { listJoinRequests, nameOf, type JoinRequest } from "../cloud/team";
import { eightySixed, iHeard, markHeard, todaysNotes } from "../data/tonight";
import { cardOf, hearSpec, needsRelearn } from "../data/practice";
import { studyCards } from "./TrainingParts";
import { findById, formatMoney } from "../data/utils";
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
    join: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19 M10 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M19 8v6 M16 11h6",
    price: "M12 3v18 M16 7H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8"
};

export function NoticeIcon({ d, size = 18 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}

export function useNotices(): Notice[] {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const page = useLocation().pathname;
    const names = useMemberNames();
    const placeId = session.place?.id ?? "";
    const runs = session.mode === "ready" && canRun(session.place);
    const [alerts, setAlerts] = useState<PriceAlert[]>([]);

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

    // People waiting to be approved (managers and up). Asked again on each page, so one that was
    // just answered on the Team page is gone from Home
    const [requests, setRequests] = useState<JoinRequest[]>([]);
    const approves = session.mode === "ready" && !!session.place && session.place.role !== "staff" && !session.place.personal;
    useEffect(() => {
        if (!approves || !placeId) { setRequests([]); return; }
        let gone = false;
        const load = () => void listJoinRequests(placeId).then((list) => !gone && setRequests(list.filter((r) => runs || r.role === "staff"))).catch(() => {});
        load();
        const again = () => document.visibilityState === "visible" && load();
        document.addEventListener("visibilitychange", again);
        return () => { gone = true; document.removeEventListener("visibilitychange", again); };
    }, [approves, runs, placeId, page]);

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

    // A spec that changed since I learned it
    const cards = studyCards(db, null, true);
    for (const card of cards) {
        const recipe = findById(db.recipes, card.id);
        if (!recipe || !needsRelearn(cardOf(card.id, undefined, db), recipe, db)) continue;
        list.push({
            id: "spec-" + card.id, icon: ICON.spec, tone: "alert", title: t("{drink} spec changed", { drink: card.name }),
            sub: t("Take a look before service"), action: { label: t("Heard!"), run: () => hearSpec(card.id) }, open: () => navigate("/recipes/" + card.id)
        });
    }

    // Someone used an invite code and is standing there waiting
    for (const r of requests.slice(0, 3)) {
        list.push({
            id: "join-" + r.id, icon: ICON.join, tone: "note", title: t("{name} wants to join", { name: nameOf(r) }),
            sub: t("Tap to approve or deny"), open: () => navigate("/team")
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
