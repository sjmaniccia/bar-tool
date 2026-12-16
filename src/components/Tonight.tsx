// ===== Tonight.tsx =====
// The top of Home for everyone on shift (data/tonight.ts):
//
//     PreshiftCard     managers: write and post a note, see who's heard each one
//                      staff: read today's notes, tap "Heard!"
//     EightySixCard    what's out tonight, and "+ 86 something"
//                      managers bring anything back in, and pin what's out past today;
//                      staff bring back only what they 86'd
//
// The circles under a note are the team: filled = heard, dashed = not yet.

import { useState } from "react";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { nudgeAlerts } from "../cloud/push";
import { usePush } from "./usePush";
import { useMemberNames } from "../cloud/names";
import {
    addEightySix, bringBackIn, canBringBack, canPostNotes, eightySixed, eightySixSuggestions,
    heardBy, iHeard, markHeard, postNote, removeNote, setPinned, todaysNotes
} from "../data/tonight";
import { toast } from "../feedback";
import Sheet from "./Sheet";
import type { EventPlan, PreshiftNote } from "../data/types";
import { eventsOn, eventMath } from "../data/events";
import { businessDay } from "../data/tonight";
import { t } from "../language";
import Presence from "./Presence";

const PIN = "M12 17v5 M9 3h6l-1 6 3 3H7l3-3z";

// "3:40pm"
function clock(iso: string): string {
    const d = new Date(iso);
    const h = d.getHours() % 12 || 12;
    return h + ":" + String(d.getMinutes()).padStart(2, "0") + (d.getHours() < 12 ? "am" : "pm");
}

// "Jess Smith" -> "JS"; "jess@bar.com" -> "JE"
function initials(name: string): string {
    const words = name.split(/[\s@.]+/).filter(Boolean);
    return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase();
}

function first(name: string): string {
    return name.split(/[\s@]/)[0] || t("Someone");
}


// ===== Pre-shift notes =====

export function PreshiftCard() {
    const db = useDb();
    const session = useSession();
    const manager = canPostNotes(session.place?.role ?? null);
    const notes = todaysNotes(db);
    const events = eventsOn(businessDay(), !manager, db);
    const [text, setText] = useState("");

    // Staff with nothing posted today: nothing to show
    if (!manager && notes.length === 0 && events.length === 0) return null;

    function post(event: React.FormEvent) {
        event.preventDefault();
        if (postNote(text) === null) return;
        setText("");
        if (session.mode === "ready" && session.place) nudgeAlerts(session.place.id);      // to everyone else's phone
        toast(t("Posted for tonight"), { sub: t("Everyone sees it on their Home.") });
    }

    return (
        <section className="card preshift-card" aria-label={t("Pre-shift notes")}>
            <div className="preshift-kicker">
                <span className="preshift-pin"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PIN} /></svg></span>
                <strong>{t("Pre-shift")}</strong>
                <span className="muted">{notes.length === 0 ? t("tonight") : t(notes.length === 1 ? "{n} note" : "{n} notes", { n: notes.length })}</span>
            </div>
            {manager && (
                <form className="preshift-form" onSubmit={post}>
                    <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
                        placeholder={t("Note for tonight's team")} aria-label={t("Pre-shift note")} />
                    <button type="submit" className="preshift-post" disabled={text.trim() === ""}>{t("Post")}</button>
                </form>
            )}
            {events.map((event) => <EventNote key={event.id} event={event} manager={manager} />)}
            {notes.map((note) => <NoteRow key={note.id} note={note} manager={manager} />)}
            {notes.length > 0 && <PushOffer />}
        </section>
    );
}

// Under the notes, on an iPhone with notifications off: turn them on, or put this away for good
const OFFER_KEY = "agave.push.offered";

function PushOffer() {
    const push = usePush();
    const [hidden, setHidden] = useState(localStorage.getItem(OFFER_KEY) === "1");
    if (hidden || push.state !== "off") return null;
    return (
        <div className="push-offer">
            <button className="link-button small" disabled={push.busy} onClick={() => void push.turnOn()}>{t("Get these as notifications")}</button>
            <button className="link-button small muted" onClick={() => { localStorage.setItem(OFFER_KEY, "1"); setHidden(true); }}>{t("No thanks")}</button>
            {push.error && <p className="error small" role="alert">{push.error}</p>}
        </div>
    );
}

// Tonight's event, in the pre-shift notes: what it is and what staff should know.
// Managers also see one that isn't shared yet, marked, with a link to share it.
function EventNote({ event, manager }: { event: EventPlan; manager: boolean }) {
    const db = useDb();
    const math = eventMath(event, db);
    return (
        <div className="preshift-note preshift-event">
            <p className="preshift-text">
                <strong>{t("Tonight: {what}", { what: event.name })}</strong>
                {" "}· {t("{n} guests", { n: event.guests })}{math.drinks.length > 0 ? " · " + math.drinks.map((d) => d.recipe.name).join(", ") : ""}
            </p>
            {event.staffNote && <p className="preshift-text">{event.staffNote}</p>}
            {manager && !event.shared && <p className="small preshift-draft">{t("Staff can't see this yet.")} <a href={"#/events/" + event.id}>{t("Share it")}</a></p>}
        </div>
    );
}

function NoteRow({ note, manager }: { note: PreshiftNote; manager: boolean }) {
    const db = useDb();
    const session = useSession();
    const names = useMemberNames();
    const about = "note:" + note.id;
    const heard = new Set(heardBy(about, db));
    const mine = iHeard(about, db);
    // The team, minus whoever posted it
    const team = [...names.entries()].filter(([id]) => id !== note.createdBy);
    const heardCount = team.filter(([id]) => heard.has(id)).length;
    const heardText = t("{n} of {total} heard", { n: heardCount, total: team.length });
    const poster = names.get(note.createdBy);

    return (
        // Not heard yet (staff): it moves a little until they tap Heard!
        <div className={"preshift-note" + (!manager && !mine ? " unheard" : "")}>
            <p className="preshift-text">{note.text}</p>
            <div className="preshift-foot">
                <span className="preshift-meta muted small">{poster ? first(poster) + ", " : ""}{clock(note.createdAt)}</span>
                {manager ? (
                    <>
                        <span className="heard-faces" aria-label={heardText}>
                            {team.map(([id, name]) => (
                                <span key={id} className={"heard-face" + (heard.has(id) ? " yes" : "")} title={name + ": " + t(heard.has(id) ? "heard" : "not yet")}>{initials(name)}</span>
                            ))}
                        </span>
                        <span className="muted small">{team.length > 0 ? heardText : ""}</span>
                        {session.place?.role !== "staff" && (
                            <button className="link-button small muted preshift-remove" onClick={() => removeNote(note.id)}>{t("Remove")}</button>
                        )}
                    </>
                ) : (
                    <>
                        <span className="muted small">{team.length > 0 ? heardText : ""}</span>
                        <button className={"heard-button" + (mine ? " done" : "")} disabled={mine} onClick={() => markHeard(about)}>
                            {mine ? "✓ " + t("Heard") : t("Heard!")}
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}


// ===== The 86 list =====

export function EightySixCard({ startOpen = false }: { startOpen?: boolean }) {
    const db = useDb();
    const session = useSession();
    const names = useMemberNames();
    const role = session.place?.role ?? null;
    const manager = role !== "staff";
    const out = eightySixed(db);
    const [adding, setAdding] = useState(startOpen);

    return (
        <section className="card eighty-six-card" aria-label={t("86 list")}>
            <div className="eighty-six-head">
                <h2>{t("86'd")}</h2>
                <button className="eighty-six-add" onClick={() => setAdding(true)}>+ {t("86 something")}</button>
            </div>
            {out.length === 0 ? (
                <p className="muted small eighty-six-empty">{t("Nothing's out tonight.")}</p>
            ) : manager ? (
                <ul className="eighty-six-rows">
                    {out.map((item) => (
                        <li key={item.id}>
                            <span>
                                {item.name}{" "}
                                <span className="muted small">· {first(names.get(item.createdBy) ?? "")}, {clock(item.createdAt)}</span>
                                {item.pinned && <span className="tag eighty-six-pinned">{t("kept on")}</span>}
                            </span>
                            <span className="eighty-six-actions">
                                <button className={"icon-circle small-circle" + (item.pinned ? " on" : "")} aria-pressed={item.pinned}
                                    aria-label={t(item.pinned ? "Let it drop off tomorrow" : "Keep it on past today")}
                                    title={t(item.pinned ? "Kept on past today" : "Keep it on past today")} onClick={() => setPinned(item.id, !item.pinned)}>
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PIN} /></svg>
                                </button>
                                <button className="link-button small" onClick={() => bringBackIn(item.id)}>{t("Back in")}</button>
                            </span>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="eighty-six-chips">
                    {out.map((item) => canBringBack(item, role, session.userId) ? (
                        <button key={item.id} className="eighty-six-chip mine" onClick={() => bringBackIn(item.id)} title={t("You 86'd this. Tap if it's back in.")}>
                            {item.name} <span aria-hidden="true">×</span>
                        </button>
                    ) : (
                        <span key={item.id} className="eighty-six-chip">{item.name}</span>
                    ))}
                </div>
            )}
            <Presence>{adding && <EightySixSheet onClose={() => setAdding(false)} />}</Presence>
        </section>
    );
}

function EightySixSheet({ onClose }: { onClose: () => void }) {
    const db = useDb();
    const [name, setName] = useState("");
    const suggestions = eightySixSuggestions(db);
    function add(event: React.FormEvent) {
        event.preventDefault();
        if (addEightySix(name) === null) return;
        toast(t("86'd: {what}", { what: name.trim() }), { sub: t("Everyone on shift sees it."), tone: "info" });
        onClose();
    }
    return (
        <Sheet title={t("86 something")} onClose={onClose}>
            <form className="eighty-six-form" onSubmit={add}>
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} list="eighty-six-names" maxLength={80}
                    placeholder={t("Aperol, fish tacos, blood oranges")} aria-label={t("What ran out")} />
                <datalist id="eighty-six-names">
                    {suggestions.map((s) => <option key={s} value={s} />)}
                </datalist>
                <button type="submit" disabled={name.trim() === ""}>{t("86 it")}</button>
            </form>
            <p className="muted small">{t("It comes off the list tomorrow, or when it's back in.")}</p>
        </Sheet>
    );
}
