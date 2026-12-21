// ===== VoiceCount.tsx =====
// Counting out loud, on the count sheet (pages/CountDetail.tsx). Sits at the bottom while it listens.
//
//     SAY        "Tito's three point four", "two cases of High Life", "Aperol plus 2"
//     IT SHOWS   what it's hearing, then each count it put in, with Undo ("undo" said out loud works too)
//     IT ASKS    which bottle, IF a few fit as well as each other (and remembers the pick)
//                how many, IF no amount was heard (the next number said answers it)
//     NEVER      guesses: a name that isn't one of your bottles is said back, not put anywhere
//
// The words: data/voiceCount.ts. The listening: src/voice.ts.

import { useEffect, useRef, useState } from "react";
import { db } from "../data/storage";
import { findById, formatAmount } from "../data/utils";
import { shownLabel, unitWord } from "../data/inventory";
import { countText } from "../data/lineText";
import { learnName, namesToListenFor, saveHeard, speechLanguage, undoHeard, understand, type Before, type Heard } from "../data/voiceCount";
import { startListening, type Listening } from "../voice";
import { tap } from "../native";
import { t } from "../language";
import { useKeepAwake } from "./useKeepAwake";
import { useSession } from "../cloud/session";

interface Props {
    countId: string;
    areaId: string | null;
    areaName: string;
    onCounted: (formatId: string) => void;      // highlight its row
    onClose: () => void;
}

interface Done {
    key: number;
    text: string;           // "Tito's · 750 ml bottle: 3.4 bottles"
    before: Before;
}

// A question waiting on the person
type Ask =
    | { kind: "which"; heard: Heard }                       // a few bottles fit
    | { kind: "howMany"; formatId: string; said: string };  // a name with no amount

const SHOWN = 3;            // the last few counts, with Undo

export default function VoiceCount({ countId, areaId, areaName, onCounted, onClose }: Props) {
    useKeepAwake();
    const staff = useSession().place?.role === "staff";
    const [state, setState] = useState<"starting" | "listening" | "stopped">("starting");
    const [hearing, setHearing] = useState("");
    const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
    const [done, setDone] = useState<Done[]>([]);
    const [asks, setAsks] = useState<Ask[]>([]);
    const listening = useRef<Listening | null>(null);
    const nextKey = useRef(0);
    // The phrase handler is set up once, so it reads the latest of these through refs
    const area = useRef(areaId);
    area.current = areaId;
    const queue = useRef(asks);
    queue.current = asks;
    const history = useRef(done);
    history.current = done;

    function bottle(formatId: string): string {
        const format = findById(db.formats, formatId);
        return format ? shownLabel(format) : "?";
    }

    // "2 cases + 3.4 bottles"
    function amountText(heard: Heard, formatId: string): string {
        const format = findById(db.formats, formatId);
        const word = format ? unitWord(format) : "unit";
        const parts: string[] = [];
        if (heard.cases !== null) parts.push(t(heard.cases === 1 ? "{n} case" : "{n} cases", { n: formatAmount(heard.cases) }));
        if (heard.units !== null) parts.push(formatAmount(heard.units) + " " + countText(word, heard.units === 1 ? 1 : 2));
        return (heard.add ? "+ " : "") + parts.join(" + ");
    }

    // Put one count in, or say why not
    function put(formatId: string, heard: Heard) {
        const before = saveHeard(countId, area.current, formatId, heard);
        if (before === null) {
            setNote({ text: t("{name} doesn't come in cases here. Say how many bottles instead.", { name: bottle(formatId) }), ok: false });
            return;
        }
        tap("light");
        onCounted(formatId);
        setNote(null);
        const entry = { key: nextKey.current++, text: bottle(formatId) + ": " + amountText(heard, formatId), before };
        setDone((old) => [entry, ...old].slice(0, 20));
    }

    function undo(entry: Done) {
        undoHeard(countId, entry.before);
        setDone((old) => old.filter((d) => d.key !== entry.key));
        setNote({ text: t("Undone: {what}", { what: entry.text }), ok: true });
    }

    // What to do with a finished phrase
    //     undo / stop -> do that
    //     FOR each bottle heard:
    //         just a number, and "how many?" is waiting -> that's the answer
    //         one bottle -> put it in (or ask how many)
    //         a few      -> ask which
    //         none       -> say so
    function heardPhrase(versions: string[]) {
        setHearing("");
        const result = understand(versions);
        if (result.does === "undo") {
            const last = history.current[0];
            if (last) undo(last);
            else setNote({ text: t("Nothing to undo."), ok: false });
            return;
        }
        if (result.does !== "count") return stop();      // "stop"

        const waiting = [...queue.current];
        const missed: string[] = [];
        for (const heard of result.heard) {
            const hasAmount = heard.cases !== null || heard.units !== null;
            if (heard.formats.length === 0 && heard.said === "") {
                const question = waiting.findIndex((a) => a.kind === "howMany");
                if (question >= 0 && hasAmount) {
                    const ask = waiting.splice(question, 1)[0] as Extract<Ask, { kind: "howMany" }>;
                    put(ask.formatId, heard);
                } else setNote({ text: t("Heard a number, but not which bottle. Say the name, then the amount."), ok: false });
            } else if (heard.formats.length === 0) {
                missed.push(heard.said);
            } else if (heard.formats.length > 1) {
                waiting.push({ kind: "which", heard });
            } else if (hasAmount) {
                put(heard.formats[0], heard);
            } else {
                waiting.push({ kind: "howMany", formatId: heard.formats[0], said: heard.said });
            }
        }
        if (missed.length > 0) setNote({ text: t("“{what}” isn't one of your bottles. Try the name on its label.", { what: missed.join(", ") }), ok: false });
        setAsks(waiting);
    }

    // They tapped which bottle they meant: remember it, then put in the amount (or ask for one)
    //     IF they were all the same bottle in different sizes, don't remember: both get counted,
    //     so it asks again next time (or they say the size: "Campari liter 2")
    function pick(ask: Extract<Ask, { kind: "which" }>, formatId: string) {
        const products = new Set(ask.heard.formats.map((id) => findById(db.formats, id)?.productId));
        if (products.size > 1) learnName(formatId, ask.heard.said, staff);
        const rest = asks.filter((a) => a !== ask);
        if (ask.heard.cases !== null || ask.heard.units !== null) {
            put(formatId, ask.heard);
            setAsks(rest);
        } else setAsks([...rest, { kind: "howMany", formatId, said: ask.heard.said }]);
    }

    function stop() {
        listening.current?.stop();
        listening.current = null;
        setState("stopped");
        setHearing("");
    }

    async function start() {
        setState("starting");
        setNote(null);
        const result = await startListening({
            language: speechLanguage(),
            names: namesToListenFor(area.current),
            onHearing: setHearing,
            onPhrase: heardPhrase,
            onStop: (why) => {
                listening.current = null;
                setState("stopped");
                setHearing("");
                if (why) setNote({ text: why, ok: false });
            }
        });
        if (typeof result === "string") {
            setState("stopped");
            setNote({ text: result, ok: false });
        } else {
            listening.current = result;
            setState("listening");
        }
    }

    // Start right away; stop when this closes (a new area tab keeps listening, into that area)
    useEffect(() => {
        void start();
        return () => listening.current?.stop();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const ask = asks[0];
    return (
        <section className="voice-count no-print" aria-live="polite">
            <div className="voice-head">
                <button className={"voice-mic" + (state === "listening" ? " on" : "")} aria-label={state === "listening" ? t("Stop listening") : t("Start listening")}
                    aria-pressed={state === "listening"} onClick={() => (state === "stopped" ? void start() : stop())}>
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                        <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                </button>
                <div className="voice-status">
                    <strong>{state === "listening" ? t("Listening in {area}", { area: areaName }) : state === "starting" ? t("Starting…") : t("Not listening")}</strong>
                    <span className={"muted small" + (hearing ? " voice-hearing" : "")}>
                        {hearing || (state === "stopped" ? t("Tap the mic to go on.") : t("Say a bottle, then how many: “Tito's three point four”"))}
                    </span>
                </div>
                <button className="icon-circle" aria-label={t("Close")} onClick={() => { stop(); onClose(); }}>×</button>
            </div>

            {ask?.kind === "which" && (
                <div className="voice-ask">
                    <span className="small">{t("Which one is “{what}”?", { what: ask.heard.said })}</span>
                    <div className="voice-choices">
                        {ask.heard.formats.map((id) => <button key={id} className="secondary small" onClick={() => pick(ask, id)}>{bottle(id)}</button>)}
                        <button className="link-button small" onClick={() => setAsks(asks.slice(1))}>{t("None of these")}</button>
                    </div>
                </div>
            )}
            {ask?.kind === "howMany" && (
                <div className="voice-ask">
                    <span className="small">{t("How many {name}? Say the number.", { name: bottle(ask.formatId) })}</span>
                    <button className="link-button small" onClick={() => setAsks(asks.slice(1))}>{t("Skip")}</button>
                </div>
            )}

            {note && <p className={"small voice-note " + (note.ok ? "success" : "error")} role="status">{note.text}</p>}

            {done.length > 0 && (
                <ul className="voice-done">
                    {done.slice(0, SHOWN).map((d) => (
                        <li key={d.key}><span className="small">{d.text}</span><button className="link-button small" onClick={() => undo(d)}>{t("Undo")}</button></li>
                    ))}
                </ul>
            )}
        </section>
    );
}
