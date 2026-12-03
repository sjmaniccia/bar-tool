// ===== SellPractice.tsx =====
// Practice selling, the way a server is asked on the floor:
//     FRONT   "A guest asks about the Paloma." Say what you'd say, out loud
//     BACK    the house line, what's in it, allergens, what goes with it
//     TICK    what you covered -> all of it: done; anything missed: it comes back at the end
// Same look as spec practice (Recall), so staff already know how it works.

import { useState } from "react";
import { Link } from "react-router";
import { shuffle } from "../data/training";
import { containsLine } from "../data/allergens";
import { formatMoney } from "../data/utils";
import { sellParts, type SellCard, type SellPart } from "../data/selling";

const PART_NAMES: Record<SellPart, string> = {
    describe: "Described it",
    allergens: "Knew the allergens",
    pairing: "Suggested a pairing"
};

const ASK: Record<SellCard["type"], string> = {
    Cocktail: "A guest points at it on the menu: \"What's that like?\"",
    Beer: "A guest asks: \"What kind of beer is that?\"",
    Dish: "A guest asks: \"Is that good? What's in it?\"",
    Prep: ""
};

export default function SellPractice({ cards, canEdit, onRestart }: { cards: SellCard[]; canEdit: boolean; onRestart: () => void }) {
    // Ready cards (with a selling line) shuffled, then the rest
    const [queue, setQueue] = useState(() => [...shuffle(cards.filter((c) => c.sellLine)), ...shuffle(cards.filter((c) => !c.sellLine))]);
    const [flipped, setFlipped] = useState(false);
    const [got, setGot] = useState<Set<SellPart>>(new Set());
    const [done, setDone] = useState(0);

    if (queue.length === 0) {
        return (
            <section className="card training-done">
                <h2>Nice selling</h2>
                <p>You went through all {cards.length}. Say them to a coworker before shift and they'll stick.</p>
                <button onClick={onRestart}>Go again</button>
            </section>
        );
    }

    const card = queue[0];
    const parts = sellParts(card);
    const all = parts.every((p) => got.has(p));

    function next() {
        setFlipped(false);
        setGot(new Set());
        if (all) {
            setDone(done + 1);
            setQueue(queue.slice(1));
        } else {
            setQueue([...queue.slice(1), card]);     // comes back at the end
        }
    }

    function toggle(part: SellPart) {
        const nextGot = new Set(got);
        if (nextGot.has(part)) nextGot.delete(part);
        else nextGot.add(part);
        setGot(nextGot);
    }

    return (
        <div className="flash sell">
            <div className="flash-progress muted small">{done} of {cards.length} done · {queue.length} to go</div>
            {!flipped ? (
                <button className="recall-front" onClick={() => setFlipped(true)}>
                    <span className="build-kicker muted">Sell it</span>
                    <span className="recall-name">{card.name}</span>
                    {card.price !== null && <span className="muted">{formatMoney(card.price)}</span>}
                    <span className="recall-hint muted">{ASK[card.type]} Say what you'd tell them, out loud{parts.length > 1 ? ", and what you'd suggest with it" : ""}.</span>
                    <span className="recall-tap">Tap to check</span>
                </button>
            ) : (
                <div className="recall-back">
                    <h2 className="practice-name">{card.name}</h2>
                    {card.sellLine
                        ? <blockquote className="sell-line">{card.sellLine}</blockquote>
                        : (
                            <p className="muted small">
                                No selling line yet{card.story ? ". Here's the story behind it:" : "."}
                                {canEdit && <> <Link to={"/recipes/" + card.id + "?edit=1"}>Write one</Link></>}
                            </p>
                        )}
                    {!card.sellLine && card.story && <p>{card.story}</p>}
                    {card.inIt.length > 0 && <p className="small"><span className="field-label">In it</span> {card.inIt.join(", ")}</p>}
                    {card.allergens.length > 0 && <p className="allergen-line small">{containsLine(card.allergens)}</p>}
                    {card.pairs.length > 0 && <p className="small"><span className="field-label">Goes with</span> {card.pairs.map((p) => p.name).join(", ")}</p>}
                    <p className="build-step">What did you cover?</p>
                    <div className="part-grid">
                        {parts.map((p) => (
                            <button key={p} type="button" className={"part-toggle" + (got.has(p) ? " on" : "")} aria-pressed={got.has(p)} onClick={() => toggle(p)}>
                                <span className="part-box" aria-hidden="true">{got.has(p) ? "✓" : ""}</span>{PART_NAMES[p]}
                            </button>
                        ))}
                    </div>
                    <button className="build-check" onClick={next}>{all ? "Got it all" : got.size === 0 ? "Again later" : "Practice again"}</button>
                </div>
            )}
        </div>
    );
}
