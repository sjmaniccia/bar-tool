// ===== TrainingParts.tsx =====
// The parts of training that remember (data/practice.ts):
//
//     PracticeSession   a short round, saved as you go; a missed drink comes back once at the end
//     Recall            the drink's name only: say the build, flip, tap the parts you got right
//     SpotIt            a known drink with a near-twin, one line wrong: tap it
//     TeamTraining      managers: everyone's progress on a menu, who's ready for sign-off,
//                       spec changes and who's heard them, what the team keeps missing
//     YourTraining      the card on a staff member's Home: spec changes to hear,
//                       progress by menu, and the practice button
//     SpecStamper       on managers' devices, keeps each recipe's spec stamp current

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { useMemberNames } from "../cloud/names";
import { cardsFor, type Card } from "../data/training";
import { staffCanSeeId, visibleMenus } from "../data/visibility";
import {
    cardOf, currentSpec, drinkFamily, partsOf, recallMissed, spotQuestion, shouldSpot, hearSpec, mostMissed, needsRelearn, practiceLabel, practiceQueue,
    progressOn, readyForSignOff, recentChanges, recordResult, signOff, signOffOf, specChanges, stampSpecs, undoSignOff,
    type RecallParts, type SpotQuestion
} from "../data/practice";
import { findById } from "../data/utils";
import { toast, celebrate } from "../feedback";
import { useRecipesOnly } from "../data/place";
import type { Database } from "../data/types";

// The drinks someone studies for one menu (or every cocktail), only what staff may see
export function studyCards(db: Database, menuId: string | null, staff: boolean): Card[] {
    return cardsFor(menuId).filter((c) => c.lines.length > 0 && (!staff || staffCanSeeId(db, c.id)));
}

// "3d ago", "today", "never"
function ago(iso: string): string {
    if (!iso) return "never";
    const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    return days <= 0 ? "today" : days === 1 ? "yesterday" : days + "d ago";
}

function initials(name: string): string {
    const words = name.split(/[\s@.]+/).filter(Boolean);
    return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase();
}

function Bar({ learned, total, behind = false }: { learned: number; total: number; behind?: boolean }) {
    const pct = total === 0 ? 0 : Math.round(100 * learned / total);
    return (
        <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={learned}>
            <div className={"progress-fill" + (behind ? " behind" : "")} style={{ width: pct + "%" }} />
        </div>
    );
}


// ===== Keeping spec stamps current (managers) =====

export function SpecStamper() {
    const db = useDb();
    const role = useSession().bar?.role;
    const recipesOnly = useRecipesOnly();
    useEffect(() => {
        if (role !== "staff" && !recipesOnly) stampSpecs();
    }, [db.recipes, db.recipeLines, db.ingredients, role, recipesOnly]);
    return null;
}


// ===== Practice =====
//     Each drink is RECALL (name only -> say the build -> flip -> tap the parts you got right),
//     or SPOT IT (a known drink with a near-twin: tap the one wrong line)

export function PracticeSession({ cards, onDone }: { cards: Card[]; onDone: () => void }) {
    const [queue, setQueue] = useState(() => practiceQueue(cards));
    // Decided once per drink when the round starts, so it doesn't flip mid-question
    const [spots] = useState(() => new Map(queue.map((c) => [c.id, shouldSpot(c, cards) ? spotQuestion(c, cards) : null])));
    const [index, setIndex] = useState(0);
    const [firstTry, setFirstTry] = useState({ right: 0, total: 0 });
    const [retried, setRetried] = useState<Set<string>>(new Set());

    if (queue.length === 0) {
        return (
            <section className="card training-done">
                <h2>Nothing due right now</h2>
                <p className="muted">You know everything that's due. New and missed drinks come back here, so check again tomorrow.</p>
                <button className="secondary" onClick={onDone}>Back</button>
            </section>
        );
    }

    if (index >= queue.length) {
        return (
            <section className="card training-done">
                <h2>Round done</h2>
                <p>{firstTry.right} of {firstTry.total} right the first time.</p>
                <p className="muted small">Missed drinks come back tomorrow; the ones you know come back in a few days.</p>
                <button onClick={onDone}>Done</button>
            </section>
        );
    }

    const card = queue[index];
    const isRetry = retried.has(card.id) && queue.indexOf(card) !== index;
    // A retry at the end of the round is always recall
    const spot = isRetry ? null : spots.get(card.id) ?? null;

    function done(missed: string) {
        recordResult(card.id, missed === "", missed);
        if (!isRetry) setFirstTry({ right: firstTry.right + (missed === "" ? 1 : 0), total: firstTry.total + 1 });
        if (missed === "") celebrate("small");
        // Missed: once more at the end of this round
        if (missed !== "" && !retried.has(card.id)) {
            setRetried(new Set([...retried, card.id]));
            setQueue([...queue, card]);
        }
        setIndex(index + 1);
    }

    return (
        <section className="card practice">
            <div className="practice-top muted small">
                <span>{index + 1} of {queue.length}</span>
                <button className="link-button small muted" onClick={onDone}>Stop</button>
            </div>
            {spot ? <SpotIt key={index} question={spot} onDone={done} /> : <Recall key={index} card={card} onDone={done} />}
        </section>
    );
}

const PART_NAMES: Record<keyof RecallParts, string> = { ingredients: "Ingredients", amounts: "Amounts", glass: "Glass", garnish: "Garnish" };

// Name only -> say it -> flip -> tap what you got right
function Recall({ card, onDone }: { card: Card; onDone: (missed: string) => void }) {
    const [flipped, setFlipped] = useState(false);
    const [got, setGot] = useState<RecallParts>({ ingredients: false, amounts: false, glass: false, garnish: false });
    const parts = partsOf(card);
    const allRight = parts.every((p) => got[p]);
    const noneRight = parts.every((p) => !got[p]);

    if (!flipped) {
        return (
            <button className="recall-front" onClick={() => setFlipped(true)}>
                <span className="build-kicker muted">FROM MEMORY</span>
                <span className="recall-name">{card.name}</span>
                <span className="recall-hint muted">Say the build: what goes in, how much, the glass and the garnish. In your head or out loud.</span>
                <span className="recall-tap">Tap to check</span>
            </button>
        );
    }

    return (
        <div className="recall-back">
            <h2 className="practice-name">{card.name}</h2>
            <SpecLines card={card} />
            <p className="build-step">What did you get right?</p>
            <div className="part-grid">
                {parts.map((p) => (
                    <button key={p} type="button" className={"part-toggle" + (got[p] ? " on" : "")} aria-pressed={got[p]}
                        onClick={() => setGot({ ...got, [p]: !got[p] })}>
                        <span className="part-box" aria-hidden="true">{got[p] ? "✓" : ""}</span>{PART_NAMES[p]}
                    </button>
                ))}
            </div>
            <button className="build-check" onClick={() => onDone(recallMissed(card, got))}>
                {allRight ? "Got it all" : noneRight ? "Missed it" : "Save"}
            </button>
        </div>
    );
}

// A known drink with one thing wrong: tap the wrong line
function SpotIt({ question, onDone }: { question: SpotQuestion; onDone: (missed: string) => void }) {
    const [tapped, setTapped] = useState<number | null>(null);
    const right = tapped === question.wrong;
    return (
        <div className="spot-it">
            <p className="build-kicker muted small">ONE THING IS OFF. TAP IT.</p>
            <h2 className="build-name">{question.card.name}</h2>
            <div className="spot-rows">
                {question.rows.map((row, i) => (
                    <button key={i} type="button" disabled={tapped !== null}
                        className={"spot-row" + (tapped !== null && i === question.wrong ? " wrong-line" : "") + (tapped === i && !right ? " picked" : "")}
                        onClick={() => setTapped(i)}>{row}</button>
                ))}
            </div>
            {tapped !== null && (
                <div className="spot-result">
                    <p className={right ? "practice-right" : "practice-wrong"}><strong>{right ? "✓ Good eye." : "That one's right."}</strong> {question.fix}.</p>
                    <SpecLines card={question.card} />
                    <button className="build-check" autoFocus onClick={() => onDone(right ? "" : "spot the mistake")}>Next</button>
                </div>
            )}
        </div>
    );
}

// The real spec, with the family it belongs to
function SpecLines({ card }: { card: Card }) {
    const family = drinkFamily(card);
    return (
        <>
            <ul className="spec-build">
                {card.lines.map((l, i) => <li key={i}><span className="spec-amount">{l.amount}</span> {l.name}</li>)}
            </ul>
            <div className="spec-meta">
                {card.glass && <span><span className="field-label">Glass</span> {card.glass}</span>}
                {card.garnish && <span><span className="field-label">Garnish</span> {card.garnish}</span>}
            </div>
            {family && <p className="family-line small"><strong>{family.name}:</strong> {family.pattern}</p>}
            {card.directions && <p className="small muted">{card.directions}</p>}
        </>
    );
}


// ===== Team (managers) =====

export function TeamTraining() {
    const db = useDb();
    const session = useSession();
    const names = useMemberNames();
    const menus = visibleMenus(db);
    const [menuId, setMenuId] = useState<string>(menus[0]?.id ?? "all");
    const cards = studyCards(db, menuId === "all" ? null : menuId, true);
    const ids = cards.map((c) => c.id);
    const people = [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();

    if (session.mode !== "ready") {
        return <section className="card"><p className="muted">Sign in and invite your team to see everyone's training here.</p></section>;
    }

    const rows = people.map(([userId, name]) => {
        const progress = progressOn(ids, userId, db);
        const off = menuId === "all" ? null : signOffOf(userId, menuId, db);
        const ready = menuId !== "all" && readyForSignOff(userId, menuId, ids, db);
        const behind = !off && progress.learned < progress.total && (progress.lastAt === "" || progress.lastAt < weekAgo);
        return { userId, name, progress, off, ready, behind };
    });
    const readyCount = rows.filter((r) => r.ready).length;
    const changes = recentChanges(ids, db);
    const missed = mostMissed(ids, db);
    const menuName = menus.find((m) => m.id === menuId)?.name ?? "this menu";

    function confirmSignOff(userId: string, name: string) {
        if (!confirm("Did you watch " + name.split(" ")[0] + " make a few drinks from " + menuName + "? Sign them off?")) return;
        signOff(userId, menuId);
        toast(name.split(" ")[0] + " is signed off", { sub: menuName });
    }

    return (
        <div className="team-training">
            <div className="chip-row menu-chips" role="tablist">
                {menus.map((m) => <button key={m.id} role="tab" aria-selected={menuId === m.id} className={"pick-chip" + (menuId === m.id ? " on" : "")} onClick={() => setMenuId(m.id)}>{m.name}</button>)}
                <button role="tab" aria-selected={menuId === "all"} className={"pick-chip" + (menuId === "all" ? " on" : "")} onClick={() => setMenuId("all")}>Every cocktail</button>
            </div>

            {readyCount > 0 && (
                <div className="signoff-banner">
                    <strong>{readyCount} ready for sign-off</strong>
                    <span className="small">They know every drink in the app. Watch them make a few, then tap Sign off.</span>
                </div>
            )}

            <section className="card team-list">
                {rows.length === 0 && <p className="muted">No one on the team yet.</p>}
                {rows.map((r) => (
                    <div key={r.userId} className="team-row">
                        <span className={"team-face" + (r.progress.learned > 0 ? " on" : "")}>{initials(r.name)}</span>
                        <div className="team-main">
                            <div className="team-name">
                                {r.name}
                                {!r.off && <span className="muted small"> · {r.progress.learned} of {r.progress.total}</span>}
                                {r.off && <span className="team-signed small"> ✓ Signed off</span>}
                            </div>
                            <Bar learned={r.off ? r.progress.total : r.progress.learned} total={r.progress.total} behind={r.behind} />
                        </div>
                        {r.ready ? (
                            <button className="small-button" onClick={() => confirmSignOff(r.userId, r.name)}>Sign off</button>
                        ) : r.off ? (
                            <button className="link-button small muted" title="Undo the sign-off" onClick={() => undoSignOff(r.userId, menuId)}>{new Date(r.off.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</button>
                        ) : (
                            <span className={"small " + (r.behind ? "team-behind" : "muted")}>{ago(r.progress.lastAt)}</span>
                        )}
                    </div>
                ))}
            </section>

            {changes.length > 0 && (
                <section className="card">
                    <h2 className="card-title">Spec changes</h2>
                    {changes.map((recipe) => {
                        const spec = currentSpec(recipe, db);
                        const learnedIt = people.filter(([id]) => cardOf(recipe.id, id, db)?.learnedSpec);
                        const caughtUp = learnedIt.filter(([id]) => cardOf(recipe.id, id, db)?.learnedSpec === spec).length;
                        return (
                            <div key={recipe.id} className="change-row">
                                <span><strong>{recipe.name}</strong> <span className="muted small">{specChanges(recipe.specStamp!.previous, spec).slice(0, 2).join(" · ")}</span></span>
                                <span className={"small " + (caughtUp < learnedIt.length ? "team-behind" : "muted")}>{learnedIt.length === 0 ? "new" : caughtUp + " of " + learnedIt.length + " heard"}</span>
                            </div>
                        );
                    })}
                </section>
            )}

            {missed.length > 0 && (
                <section className="card">
                    <h2 className="card-title">Most missed</h2>
                    {missed.map((m) => (
                        <div key={m.recipe.id} className="change-row">
                            <span>{m.recipe.name}{m.what && <span className="muted small"> · {m.what}</span>}</span>
                            <span className="team-behind small">{m.misses} {m.misses === 1 ? "miss" : "misses"}</span>
                        </div>
                    ))}
                    <p className="muted small">Worth a quick walk-through at pre-shift.</p>
                </section>
            )}
        </div>
    );
}


// ===== Staff Home: your training =====

export function YourTraining() {
    const db = useDb();
    const myId = useSession().userId;
    const all = studyCards(db, null, true);
    const menus = visibleMenus(db).slice(0, 3);
    const queue = practiceQueue(all);
    const relearn = all
        .map((c) => ({ card: c, recipe: findById(db.recipes, c.id)!, mine: cardOf(c.id, undefined, db) }))
        .filter((x) => x.recipe && needsRelearn(x.mine, x.recipe, db));

    if (all.length === 0) return null;

    return (
        <section className="card your-training" aria-label="Your training">
            {relearn.map(({ card, recipe, mine }) => (
                <div key={card.id} className="relearn-row">
                    <span>
                        <span className="relearn-kicker">SPEC CHANGE</span>
                        <strong>{card.name}</strong>
                        <span className="muted small"> {specChanges(mine!.learnedSpec, currentSpec(recipe, db)).slice(0, 2).join(" · ")}</span>
                    </span>
                    <button className="heard-small" onClick={() => hearSpec(card.id)}>Heard!</button>
                </div>
            ))}
            <div className="your-training-head">
                <h2>Your training</h2>
                <Link to="/training" className="small">See all</Link>
            </div>
            {menus.map((menu) => {
                const ids = studyCards(db, menu.id, true).map((c) => c.id);
                if (ids.length === 0) return null;
                const p = progressOn(ids, undefined, db);
                const off = signOffOf(myId, menu.id, db);
                return (
                    <div key={menu.id} className="your-menu">
                        <div className="your-menu-line small">
                            <span>{menu.name}</span>
                            {off ? <span className="team-signed">✓ Signed off</span> : <span className="muted">{p.learned} of {p.total}</span>}
                        </div>
                        <Bar learned={off ? p.total : p.learned} total={p.total} />
                    </div>
                );
            })}
            {queue.length > 0 && <Link to="/training?practice=1" className="practice-button">{practiceLabel(queue.length)}</Link>}
        </section>
    );
}
