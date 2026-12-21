// ===== TrainingParts.tsx =====
// The parts of training that remember (data/practice.ts):
//
//     PracticeSession   a short round, saved as you go; a missed drink comes back once at the end
//     Recall            the drink's name only: say the build, flip, tap the parts you got right
//     SpotIt            a known drink with a near-twin, one line wrong: tap it
//     TeamTraining      managers: everyone's progress on a menu, who's ready for sign-off,
//                       spec changes and who's heard them, what the team keeps missing
//     SpecStamper       on managers' devices, keeps each recipe's spec stamp current

import { useEffect, useState } from "react";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { useMemberNames } from "../cloud/names";
import { cardsFor, specWhat, type Card } from "../data/training";
import { draftChanged } from "../data/draft";
import { staffCanSeeId, visibleMenus } from "../data/visibility";
import {
    cardOf, currentSpec, drinkFamily, partsOf, recallMissed, spotQuestion, shouldSpot, missedText, mostMissed, practiceQueue,
    progressOn, readyForSignOff, recentChanges, recordResult, signOff, signOffOf, specChanges, stampSpecs, undoSignOff,
    type RecallParts, type SpotQuestion
} from "../data/practice";
import { toast, celebrate } from "../feedback";
import { useRecipesOnly } from "../data/place";
import type { Database } from "../data/types";
import { dateStyle, t } from "../language";

// The drinks someone studies for one menu (or every cocktail), only what staff may see
export function studyCards(db: Database, menuId: string | null, staff: boolean): Card[] {
    return cardsFor(menuId).filter((c) => c.lines.length > 0 && (!staff || staffCanSeeId(db, c.id)));
}

// "3d ago", "today", "never"
function ago(iso: string): string {
    if (!iso) return t("never");
    const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    return days <= 0 ? t("today") : days === 1 ? t("yesterday") : t("{n}d ago", { n: days });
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
    const role = useSession().place?.role;
    const recipesOnly = useRecipesOnly();
    const editing = draftChanged();     // goes back to false on Save, and that's when to stamp
    useEffect(() => {
        if (role !== "staff" && !recipesOnly) stampSpecs();
    }, [db.recipes, db.recipeLines, db.ingredients, editing, role, recipesOnly]);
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
                <h2>{t("Nothing due right now")}</h2>
                <p className="muted">{t("You know everything that's due. New and missed drinks come back here, so check again tomorrow.")}</p>
                <button className="secondary" onClick={onDone}>{t("Back")}</button>
            </section>
        );
    }

    if (index >= queue.length) {
        return (
            <section className="card training-done">
                <h2>{t("Round done")}</h2>
                <p>{t("{n} of {total} right the first time.", { n: firstTry.right, total: firstTry.total })}</p>
                <p className="muted small">{t("Missed drinks come back tomorrow; the ones you know come back in a few days.")}</p>
                <button onClick={onDone}>{t("Done")}</button>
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
                <span>{t("{n} of {total}", { n: index + 1, total: queue.length })}</span>
                <button className="link-button small muted" onClick={onDone}>{t("Stop")}</button>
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
                <span className="build-kicker muted">{t("From memory")}</span>
                <span className="recall-name">{card.name}</span>
                <span className="recall-hint muted">{t("Say the build: what goes in, how much, the glass and the garnish. In your head or out loud.")}</span>
                <span className="recall-tap">{t("Tap to check")}</span>
            </button>
        );
    }

    return (
        <div className="recall-back">
            <h2 className="practice-name">{card.name}</h2>
            <SpecLines card={card} />
            <p className="build-step">{t("What did you get right?")}</p>
            <div className="part-grid">
                {parts.map((p) => (
                    <button key={p} type="button" className={"part-toggle" + (got[p] ? " on" : "")} aria-pressed={got[p]}
                        onClick={() => setGot({ ...got, [p]: !got[p] })}>
                        <span className="part-box" aria-hidden="true">{got[p] ? "✓" : ""}</span>{t(PART_NAMES[p])}
                    </button>
                ))}
            </div>
            <button className="build-check" onClick={() => onDone(recallMissed(card, got))}>
                {allRight ? t("Got it all") : noneRight ? t("Missed it") : t("Save")}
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
            <p className="build-kicker muted small">{t("ONE THING IS OFF. TAP IT.")}</p>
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
                    <p className={right ? "practice-right" : "practice-wrong"}><strong>{right ? t("✓ Good eye.") : t("That one's right.")}</strong> {question.fix}.</p>
                    <SpecLines card={question.card} />
                    <button className="build-check" autoFocus onClick={() => onDone(right ? "" : "spot the mistake")}>{t("Next")}</button>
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
                {card.lines.map((l, i) => <li key={i}><span className="spec-amount">{l.amount}</span> {specWhat(l)}</li>)}
            </ul>
            <div className="spec-meta">
                {card.glass && <span><span className="field-label">{t("Glass")}</span> {card.glass}</span>}
                {card.garnish && <span><span className="field-label">{t("Garnish")}</span> {card.garnish}</span>}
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
    const menus = visibleMenus(db, false);
    const [menuId, setMenuId] = useState<string>(menus[0]?.id ?? "all");
    const cards = studyCards(db, menuId === "all" ? null : menuId, true);
    const ids = cards.map((c) => c.id);
    const people = [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();

    if (session.mode !== "ready") {
        return <section className="card"><p className="muted">{t("Sign in and invite your team to see everyone's training here.")}</p></section>;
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
    const menuName = menus.find((m) => m.id === menuId)?.name ?? t("this menu");

    function confirmSignOff(userId: string, name: string) {
        if (!confirm(t("Did you watch {name} make a few drinks from {menu}? Sign them off?", { name: name.split(" ")[0], menu: menuName }))) return;
        signOff(userId, menuId);
        toast(t("{name} is signed off", { name: name.split(" ")[0] }), { sub: menuName });
    }

    return (
        <div className="team-training">
            <div className="chip-row menu-chips" role="tablist">
                {menus.map((m) => <button key={m.id} role="tab" aria-selected={menuId === m.id} className={"pick-chip" + (menuId === m.id ? " on" : "")} onClick={() => setMenuId(m.id)}>{m.name}</button>)}
                <button role="tab" aria-selected={menuId === "all"} className={"pick-chip" + (menuId === "all" ? " on" : "")} onClick={() => setMenuId("all")}>{t("Every cocktail")}</button>
            </div>

            {readyCount > 0 && (
                <div className="signoff-banner">
                    <strong>{t("{n} ready for sign-off", { n: readyCount })}</strong>
                    <span className="small">{t("They know every drink in the app. Watch them make a few, then tap Sign off.")}</span>
                </div>
            )}

            <section className="card team-list">
                {rows.length === 0 && <p className="muted">{t("No one on the team yet.")}</p>}
                {rows.map((r) => (
                    <div key={r.userId} className="team-row">
                        <span className={"team-face" + (r.progress.learned > 0 ? " on" : "")}>{initials(r.name)}</span>
                        <div className="team-main">
                            <div className="team-name">
                                {r.name}
                                {!r.off && <span className="muted small"> · {t("{n} of {total}", { n: r.progress.learned, total: r.progress.total })}</span>}
                                {r.off && <span className="team-signed small"> ✓ {t("Signed off")}</span>}
                            </div>
                            <Bar learned={r.off ? r.progress.total : r.progress.learned} total={r.progress.total} behind={r.behind} />
                        </div>
                        {r.ready ? (
                            <button className="small-button" onClick={() => confirmSignOff(r.userId, r.name)}>{t("Sign off")}</button>
                        ) : r.off ? (
                            <button className="link-button small muted" title={t("Undo the sign-off")} onClick={() => undoSignOff(r.userId, menuId)}>{new Date(r.off.at).toLocaleDateString(dateStyle(), { month: "short", day: "numeric" })}</button>
                        ) : (
                            <span className={"small " + (r.behind ? "team-behind" : "muted")}>{ago(r.progress.lastAt)}</span>
                        )}
                    </div>
                ))}
            </section>

            {changes.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("Spec changes")}</h2>
                    {changes.map((recipe) => {
                        const spec = currentSpec(recipe, db);
                        const learnedIt = people.filter(([id]) => cardOf(recipe.id, id, db)?.learnedSpec);
                        const caughtUp = learnedIt.filter(([id]) => cardOf(recipe.id, id, db)?.learnedSpec === spec).length;
                        return (
                            <div key={recipe.id} className="change-row">
                                <span><strong>{recipe.name}</strong> <span className="muted small">{specChanges(recipe.specStamp!.previous, spec).slice(0, 2).join(" · ")}</span></span>
                                <span className={"small " + (caughtUp < learnedIt.length ? "team-behind" : "muted")}>{learnedIt.length === 0 ? t("new") : t("{n} of {total} heard", { n: caughtUp, total: learnedIt.length })}</span>
                            </div>
                        );
                    })}
                </section>
            )}

            {missed.length > 0 && (
                <section className="card">
                    <h2 className="card-title">{t("Most missed")}</h2>
                    {missed.map((m) => (
                        <div key={m.recipe.id} className="change-row">
                            <span>{m.recipe.name}{m.what && <span className="muted small"> · {missedText(m.what)}</span>}</span>
                            <span className="team-behind small">{t(m.misses === 1 ? "{n} miss" : "{n} misses", { n: m.misses })}</span>
                        </div>
                    ))}
                    <p className="muted small">{t("Worth a quick walk-through at pre-shift.")}</p>
                </section>
            )}
        </div>
    );
}
