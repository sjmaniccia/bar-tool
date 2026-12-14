// ===== CallIt.tsx =====
// The bottom of the phone screen, above the floating tabs (Layout.tsx):
//
//     [ what's new, one at a time ]   the notices strip (Notices.tsx): unseen notes, 86s, reminders
//     ( Home  Recipes  Stock )  (⌕)   the round button opens Call it
//
// Call it is a sheet with one box: type what you want, the way you'd say it behind the bar
// ("gim", "86 limes", "spilled tito's", "count"), and the best matches come up (data/callIt.ts).
// FIXME: the pages and "86 it for tonight" lines that come up, and typing in Spanish ("tiré", "pedido"),
// come with the Tonight, 86 and waste step (data/callIt.ts).
// Before typing it shows shortcuts: Invite your team, Scan or add (the old +), 86 something...

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { callIt, type Hit } from "../data/callIt";
import { matchParts } from "../data/wasteSearch";
import { addEightySix } from "../data/tonight";
import { toast } from "../feedback";
import { t } from "../language";
import { NoticeStrip, useNotices } from "./Notices";

const ICON = {
    invite: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M18 8v6 M15 11h6",
    camera: "M4 8h3l2-3h6l2 3h3v11H4z M12 10.5a3 3 0 1 1 0 6a3 3 0 1 1 0-6",
    search: "M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14 M16 16l4.5 4.5",
    recipe: "M5 4h14l-7 8z M12 12v7 M8 20h8",
    product: "M9 3h6v4l2 3v11H7V10l2-3z M7 14h10",
    vendor: "M2 7h11v9H2z M13 10h4l3 3v3h-7 M6 19a1.5 1.5 0 1 0 0-.01 M17 19a1.5 1.5 0 1 0 0-.01",
    page: "M9 6l6 6-6 6",
    out: "M5 12h14",
    waste: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
    price: "M12 3v18 M16 7H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8",
    invoice: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
    count: "M8 4h8v3H8z M6 5H5v16h14V5h-1 M9 12l2 2 4-4"
};

function Icon({ d, size = 20 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}


// What to try before typing, so nobody stares at an empty box
const STAFF_STARTERS = ["86 ", "spilled ", "practice"];
const MANAGER_STARTERS = ["preshift", "86 ", "spilled ", "count", "order"];      // a delivery: Scan or add
const STARTER_LABELS: Record<string, string> = { preshift: "Pre-shift note", practice: "Practice specs", "86 ": "86 something", "spilled ": "Something spilled", count: "Count", order: "Order" };

// opened: the round button was tapped (Layout.tsx); onClosed tells it Call it closed again
// onAdd: "Scan or add" opens the add sheet (managers and owners)
// onInvite: owners and managers get "Invite your team" first, and a notice while nobody's joined
export default function CallIt({ staff, onAdd, onInvite, team, opened = false, onClosed }: {
    staff: boolean; onAdd: () => void; onInvite?: () => void; team?: { joined: number | null; waiting: number };
    opened?: boolean; onClosed?: () => void;
}) {
    const db = useDb();
    const navigate = useNavigate();
    const [typed, setTyped] = useState("");
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const box = useRef<HTMLInputElement>(null);

    // WHEN the round button opens it: open, with the keyboard up
    useEffect(() => {
        if (!opened) return;
        setOpen(true);
        setTimeout(() => box.current?.focus(), 30);
    }, [opened]);

    // What's new, on the strip above the tabs (Notices.tsx). Only on Home, so work screens stay clear
    const onHome = useLocation().pathname === "/";
    const notices = useNotices({ staff, onInvite, team });

    const hits = callIt(db, typed, staff);

    function close() {
        setOpen(false);
        setTyped("");
        setActive(0);
        box.current?.blur();
        onClosed?.();
    }

    function add() {
        close();
        onAdd();
    }

    function invite() {
        close();
        onInvite?.();
    }

    // Do what the picked line says
    function run(hit: Hit) {
        if (hit.kind === "86") {
            addEightySix(hit.name);
            toast(t("86'd: {what}", { what: hit.name }), { sub: t("It's on tonight's 86 list"), sound: "success" });
        }
        else if (hit.kind === "waste") navigate("/waste", { state: { pick: hit.item } });
        else if (hit.kind === "recipe") navigate("/recipes/" + hit.id);
        else if (hit.kind === "product") navigate("/products/" + hit.id);
        else if (hit.kind === "vendor") navigate("/vendors/" + hit.id);
        else navigate(hit.to);
        close();
    }

    function key(e: React.KeyboardEvent) {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(active + 1, hits.length - 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
        else if (e.key === "Enter" && hits[active]) { e.preventDefault(); run(hits[active]); }
        else if (e.key === "Escape") close();
    }

    const query = typed.replace(/^(86\s*'?d?|eighty ?six|out of|spilled|spill|spilt|wasted|waste|dropped|drop|broke|broken|comped|comp|dumped|dump)\s+(a |an |the |\d+\s*x?\s*)?/i, "");
    const starters = staff ? STAFF_STARTERS : MANAGER_STARTERS;

    return (
        <>
            {open && <div className="callit-backdrop" onClick={close} />}
            <div className={"callit no-print" + (open ? " open" : "")}>
                {open ? (
                    <div className="callit-panel" role="listbox" aria-label={t("Matches")}>
                        {typed.trim() === "" ? (
                            <>
                                <div className="callit-starters">
                                    {onInvite && (
                                        <button className="callit-chip invite" onClick={invite}><Icon d={ICON.invite} size={18} /> {t("Invite your team")}</button>
                                    )}
                                    {!staff && (
                                        <button className="callit-chip add" onClick={add}><Icon d={ICON.camera} size={18} /> {t("Scan or add")}</button>
                                    )}
                                    {starters.map((s) => (
                                        <button key={s} className="callit-chip" onClick={() => { if (s === "practice" || s === "preshift") { close(); navigate(s === "practice" ? "/training" : "/tonight"); } else { setTyped(s); box.current?.focus(); } }}>{t(STARTER_LABELS[s])}</button>
                                    ))}
                                </div>
                            </>
                        ) : hits.length === 0 ? (
                            <p className="callit-none">{t("Nothing called “{what}”. Try a drink, a bottle or a vendor.", { what: typed.trim() })}</p>
                        ) : hits.map((hit, i) => (
                            <button key={hit.kind + hit.name + i} role="option" aria-selected={i === active}
                                className={"callit-hit" + (i === active ? " active" : "") + (hit.kind === "86" ? " out" : "")}
                                onMouseEnter={() => setActive(i)} onClick={() => run(hit)}>
                                <span className="callit-hit-icon"><Icon d={iconFor(hit)} size={18} /></span>
                                <span className="callit-hit-text">
                                    <strong>
                                        {hit.kind === "86" && "86 "}
                                        {matchParts(hit.name, query).map((p, j) => p.hit ? <b key={j}>{p.text}</b> : <span key={j}>{p.text}</span>)}
                                    </strong>
                                    <span>{hit.sub}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                ) : onHome && <NoticeStrip notices={notices} />}
                {open && <div className="callit-row">
                    <label className="callit-box">
                        <Icon d={ICON.search} size={20} />
                        <input ref={box} value={typed} placeholder={t("Call it… “gimlet”, “86 limes”")}
                            aria-label={t("Call it")} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
                            onFocus={() => setOpen(true)} onChange={(e) => { setTyped(e.target.value); setActive(0); }} onKeyDown={key} />
                        <button className="callit-cancel" onClick={close}>{t("Cancel")}</button>
                    </label>
                </div>}
            </div>
        </>
    );
}


function iconFor(hit: Hit): string {
    return hit.kind === "86" ? ICON.out : hit.kind === "waste" ? ICON.waste : hit.kind === "page" ? ICON.page : ICON[hit.kind];
}
