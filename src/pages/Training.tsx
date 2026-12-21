// ===== Training.tsx =====
// Staff learn the house specs from the bar's own recipes.
//     The front: four tiles, a way to study each (and the team's progress, for managers)
//     Inside one: pick what to study, one menu or every cocktail
//     PRACTICE     say each drink's build from memory, flip, tap what you got right; drinks with a
//                  near-twin sometimes ask you to spot the mistake. Saved, so what you miss comes
//                  back and what you know waits (components/TrainingParts.tsx, data/practice.ts)
//     SELLING      servers: say how you'd sell each drink or dish, flip, tick what you covered
//                  (description, allergens, a pairing); missed ones come back (data/selling.ts)
//     FLASHCARDS   tap to flip, then "Heard!" or "Again" (missed cards come back at the end)
//     QUIZ         10 multiple-choice questions, score at the end, review what was missed
//     TEAM         managers: everyone's progress, sign-offs, spec changes, most missed
//
//     #/training?mode=quiz    one of them (an address of its own, so the phone's Back works)
//     #/training?practice=1   opens straight into a practice round (from Home)

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { PracticeSession, TeamTraining, studyCards } from "../components/TrainingParts";
import { practiceLabel, practiceQueue, progressOn } from "../data/practice";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { staffCanSeeId, visibleMenus } from "../data/visibility";
import { buildQuiz, cardsFor, notedProducts, shuffle, specWhat, type Card, type Question } from "../data/training";
import { sellCards } from "../data/selling";
import SellPractice from "../components/SellPractice";
import PageTop from "../components/PageTop";
import { BigTile, QuietLines } from "../components/Tiles";
import Phrase from "../components/Phrase";
import { smoothly } from "../smooth";
import { dateStyle, t } from "../language";

type Mode = "practice" | "selling" | "cards" | "quiz" | "team";
const MODES: Record<Mode, string> = { practice: "Practice", selling: "Selling", cards: "Flashcards", quiz: "Quiz", team: "Your team" };

export default function Training() {
    const db = useDb();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const [menuId, setMenuId] = useState<string>("all");
    const asked = params.get("tab") === "team" ? "team" : params.get("mode");
    const mode = asked !== null && asked in MODES ? asked as Mode : null;       // null = the front
    const [practicing, setPracticing] = useState(params.get("practice") === "1");
    // A new key restarts the deck or quiz (React redraws it from scratch)
    const [round, setRound] = useState(0);

    const staff = useSession().place?.role === "staff";
    // Staff study only what's shared with them
    const cards = cardsFor(menuId === "all" ? null : menuId).filter((c) => c.lines.length > 0 && (!staff || staffCanSeeId(db, c.id)));
    const signedIn = useSession().mode === "ready";
    const selling = mode === "selling" ? sellCards(menuId === "all" ? null : menuId, staff) : [];

    function stopPracticing() {
        setPracticing(false);
        setRound(round + 1);
        if (params.get("practice")) void navigate("/training", { replace: true });
    }

    // A practice round takes the whole page
    if (practicing && cards.length > 0) {
        return (
            <div className="page">
                <PracticeSession key={round} cards={studyCards(db, menuId === "all" ? null : menuId, staff)} onDone={stopPracticing} />
            </div>
        );
    }

    if (mode === null) {
        const due = practiceQueue(studyCards(db, null, staff)).length;
        return (
            <div className="page hub-page">
                <PageTop title={t("Training")} />
                <nav className="home-tiles" aria-label={t("Training")}>
                    <BigTile main to="/training?mode=practice" icon="training" label={t("Practice")} sub={due === 0 ? t("Builds from memory") : t(due === 1 ? "Practice {n} drink" : "Practice {n} drinks", { n: due })} />
                    <BigTile to="/training?mode=selling" icon="selling" label={t("Selling")} sub={t("What to say at the table")} />
                    <BigTile to="/training?mode=cards" icon="cards" label={t("Flashcards")} sub={t("Tap to flip")} />
                    <BigTile to="/training?mode=quiz" icon="quiz" label={t("Quiz")} sub={t("10 questions")} />
                </nav>
                {!staff && signedIn && <QuietLines lines={[{ to: "/training?mode=team", label: t("Your team"), sub: t("Progress and sign-offs") }]} />}
            </div>
        );
    }

    return (
        <div className="page">
            <PageTop title={t(MODES[mode])} back={{ to: "/training", label: "Training" }} />

            {mode !== "team" && (
                <label className="form-field training-study">
                    <span>{t("Study")}</span>
                    <select value={menuId} onChange={(e) => { setMenuId(e.target.value); setRound(round + 1); }}>
                        <option value="all">{mode === "selling" ? t("Everything we sell") : t("Every cocktail")}</option>
                        {visibleMenus(db, staff).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                </label>
            )}

            {mode === "team" ? (
                <TeamTraining />
            ) : mode === "selling" ? (
                selling.length === 0
                    ? <section className="card"><p className="muted"><Phrase text="Nothing on a menu yet. Give recipes a menu price or put them on a [menu]." links={["/menus"]} /></p></section>
                    : <SellPractice key={round} cards={selling} canEdit={!staff} onRestart={() => setRound(round + 1)} />
            ) : cards.length === 0 ? (
                <section className="card">
                    <p className="muted">{staff ? t("Nothing to study yet. Your manager adds the recipes.") : <Phrase text="No cocktails with a build to study yet. Add some [recipes], or start from the [classics]." links={["/recipes", "/menus/classics"]} />}</p>
                </section>
            ) : mode === "practice" ? (
                <PracticeStart cards={cards} onStart={() => smoothly(() => setPracticing(true))} />
            ) : mode === "cards" ? (
                <Flashcards key={round} cards={cards} onRestart={() => setRound(round + 1)} />
            ) : (
                <Quiz key={round} cards={cards} withProducts={menuId === "all"} staff={staff} onRestart={() => setRound(round + 1)} />
            )}

            {mode === "quiz" && menuId === "all" && notedProducts(staff).length >= 2 && (
                <p className="muted small"><Phrase text="The quiz also asks about products with [tasting notes]." links={["/products"]} /></p>
            )}
        </div>
    );
}


// ===== Flashcards =====

// The deck is a queue: "Heard!" drops the card, "Again" moves it to the back
function Flashcards({ cards, onRestart }: { cards: Card[]; onRestart: () => void }) {
    const [queue, setQueue] = useState(() => shuffle(cards));
    const [flipped, setFlipped] = useState(false);
    const [known, setKnown] = useState(0);

    if (queue.length === 0) {
        return (
            <section className="card training-done">
                <h2>{t("Deck done")}</h2>
                <p>{t("You went through all {n} cards.", { n: cards.length })}</p>
                <button onClick={onRestart}>{t("Go again")}</button>
            </section>
        );
    }

    const card = queue[0];

    function next(gotIt: boolean) {
        setFlipped(false);
        if (gotIt) setKnown(known + 1);
        setQueue(gotIt ? queue.slice(1) : [...queue.slice(1), card]);
    }

    return (
        <div className="flash">
            <div className="flash-progress muted small">{t("{n} of {total} learned", { n: known, total: cards.length })} · {t("{n} to go", { n: queue.length })}</div>
            <button className={"flashcard" + (flipped ? " flipped" : "")} onClick={() => setFlipped(!flipped)}
                aria-label={flipped ? t("Show the front") : t("Show the spec")}>
                {!flipped ? (
                    <div className="flash-front">
                        <h2>{card.name}</h2>
                        {card.glass && <p className="muted">{card.glass}</p>}
                        <p className="muted small">{t("Say the build, then tap to check")}</p>
                    </div>
                ) : (
                    <div className="flash-back">
                        <h2>{card.name}</h2>
                        <SpecDetails card={card} />
                    </div>
                )}
            </button>
            {flipped && (
                <div className="button-row flash-buttons">
                    <button className="secondary" onClick={() => next(false)}>{t("Again")}</button>
                    <button onClick={() => next(true)}>{t("Heard!")}</button>
                </div>
            )}
        </div>
    );
}

function SpecDetails({ card }: { card: Card }) {
    return (
        <>
            <ul className="spec-build">
                {card.lines.map((l, i) => <li key={i}><span className="spec-amount">{l.amount}</span> {specWhat(l)}</li>)}
            </ul>
            <div className="spec-meta">
                {card.glass && <span><span className="field-label">{t("Glass")}</span> {card.glass}</span>}
                {card.garnish && <span><span className="field-label">{t("Garnish")}</span> {card.garnish}</span>}
            </div>
            {card.directions && <p className="small">{card.directions}</p>}
        </>
    );
}


// ===== Quiz =====

function Quiz({ cards, withProducts, staff, onRestart }: { cards: Card[]; withProducts: boolean; staff: boolean; onRestart: () => void }) {
    // Built once when the quiz starts (not on every redraw, or the questions would reshuffle)
    const [questions] = useState(() => buildQuiz(cards, withProducts, 10, Math.random, staff));
    const [index, setIndex] = useState(0);
    const [picked, setPicked] = useState<number | null>(null);
    const [missed, setMissed] = useState<Question[]>([]);

    if (questions.length === 0) {
        return <section className="card"><p className="muted">{t("Add a couple more recipes to make a quiz.")}</p></section>;
    }

    if (index >= questions.length) {
        const score = questions.length - missed.length;
        return (
            <section className="card training-done">
                <h2>{t("{n} of {total}", { n: score, total: questions.length })}</h2>
                <p>{score === questions.length ? t("Perfect. You know the menu.") : t("Here's what to go over:")}</p>
                {missed.length > 0 && (
                    <ul className="missed-list">
                        {missed.map((q, i) => <li key={i}>{q.prompt} <strong>{q.choices[q.answer]}</strong></li>)}
                    </ul>
                )}
                <button onClick={onRestart}>{t("New quiz")}</button>
            </section>
        );
    }

    const q = questions[index];
    const card = cards.find((c) => c.id === q.cardId) ?? null;

    function pick(choice: number) {
        if (picked !== null) return;
        setPicked(choice);
        if (choice !== q.answer) setMissed([...missed, q]);
    }

    function next() {
        setPicked(null);
        setIndex(index + 1);
    }

    return (
        <section className="card quiz">
            <div className="flash-progress muted small">{t("Question {n} of {total}", { n: index + 1, total: questions.length })}</div>
            <h2>{q.prompt}</h2>
            {q.detail.length > 0 && (
                <ul className="quiz-detail">
                    {q.detail.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
            )}
            <div className="quiz-choices">
                {q.choices.map((choice, i) => {
                    // After answering: the right one turns green, a wrong pick turns red
                    let state = "";
                    if (picked !== null && i === q.answer) state = " right";
                    else if (picked === i) state = " wrong";
                    return (
                        <button key={i} className={"quiz-choice" + state} disabled={picked !== null && state === ""} onClick={() => pick(i)}>
                            {choice}
                        </button>
                    );
                })}
            </div>
            {picked !== null && (
                <div className="quiz-feedback">
                    <p><strong>{picked === q.answer ? t("Right.") : t("Not quite.")}</strong></p>
                    {card && <div className="quiz-card"><h3>{card.name}</h3><SpecDetails card={card} /></div>}
                    <button onClick={next}>{index + 1 === questions.length ? t("See score") : t("Next")}</button>
                </div>
            )}
        </section>
    );
}


// ===== Practice: where you stand, and the button =====

function PracticeStart({ cards, onStart }: { cards: Card[]; onStart: () => void }) {
    useDb();    // redraw when progress changes
    const progress = progressOn(cards.map((c) => c.id));
    const queue = practiceQueue(cards);
    const pct = progress.total === 0 ? 0 : Math.round(100 * progress.learned / progress.total);
    return (
        <section className="card practice-start">
            <div className="practice-start-line">
                <strong>{t("{n} of {total} learned", { n: progress.learned, total: progress.total })}</strong>
                <span className="muted small">{progress.lastAt ? t("Last practiced {date}", { date: new Date(progress.lastAt).toLocaleDateString(dateStyle(), { month: "short", day: "numeric" }) }) : t("Not started")}</span>
            </div>
            <div className="progress-track"><div className="progress-fill" style={{ width: pct + "%" }} /></div>
            <p className="muted small">{t("See a drink's name, say the build from memory, then flip and check. Drinks you miss come back tomorrow; ones you know wait a few days.")}</p>
            {queue.length > 0 ? (
                <button onClick={onStart}>{practiceLabel(queue.length)}</button>
            ) : (
                <p className="small">{t("Nothing due today. New drinks and anything you miss show up here.")}</p>
            )}
        </section>
    );
}
