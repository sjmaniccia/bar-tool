// ===== SaveBar.tsx =====
// "Unsaved changes · Discard · Save" at the bottom of a recipe, and the question before leaving one.
//     Nobody else sees a change until Save (data/draft.ts).
//
//     LEAVING (a link, Back, another location) with changes  -> Save / Discard / Keep editing
//     OPENING a recipe with changes from before              -> the same question
//     SAVING one that somebody else changed meanwhile        -> Save mine / Use theirs / Keep editing

import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router";
import { usePriceChanged } from "../../cloud/roles";
import { useSession } from "../../cloud/session";
import { changedElsewhere, closeDraft, discardDraft, openDraft, saveDraft } from "../../data/draft";
import { useDb } from "../../data/storage";
import type { Recipe } from "../../data/types";
import { toast } from "../../feedback";
import { t } from "../../language";
import Presence from "../Presence";
import Sheet from "../Sheet";
import { anythingUnsaved, dropTyping, finishTyping, leaveTheBox, setAsker, stillTyping } from "./unsaved";

type Question = "leaving" | "before" | "changed";

//     onSaved      saved, and staying on the page
//     onDiscard    start every box over with the saved words
export default function SaveBar({ recipe, onSaved, onDiscard }: { recipe: Recipe; onSaved?: () => void; onDiscard: () => void }) {
    useDb();
    const session = useSession();
    const priceChanged = usePriceChanged();      // a manager changing it: the GM and owner hear (price-alerts.sql)
    const owner = session.mode === "ready" && session.place ? session.userId + "/" + session.place.id : "here/demo";
    const [question, setQuestion] = useState<Question | null>(null);
    const [saving, setSaving] = useState(false);
    const answer = useRef<((ok: boolean) => void) | null>(null);      // who asked okToLeave()

    useEffect(() => {
        setQuestion(openDraft(owner, recipe.id) ? "before" : null);
        return closeDraft;
    }, [owner, recipe.id]);

    // Links and Back. The same recipe with its form open (?edit=1) isn't leaving
    const blocker = useBlocker(({ currentLocation, nextLocation }) => {
        if (currentLocation.pathname === nextLocation.pathname) return false;
        leaveTheBox();
        return anythingUnsaved();
    });

    useEffect(() => {
        setAsker(() => new Promise((resolve) => {
            answer.current?.(false);
            answer.current = resolve;
            setQuestion("leaving");
        }));
        return () => {
            setAsker(null);
            answer.current?.(false);
            answer.current = null;
        };
    }, []);

    // Closing the browser tab: changes are kept on this device, but not words still in an open box
    useEffect(() => {
        const closing = (e: BeforeUnloadEvent) => { if (stillTyping()) e.preventDefault(); };
        window.addEventListener("beforeunload", closing);
        return () => window.removeEventListener("beforeunload", closing);
    }, []);

    // Answered. go: saved or discarded, so carry on to wherever they were headed
    function done(go: boolean) {
        setQuestion(null);
        if (blocker.state === "blocked") {
            if (go) blocker.proceed();
            else blocker.reset();
        }
        answer.current?.(go);
        answer.current = null;
    }

    // FINISH anything half typed -> IF something needs fixing, stay
    // IF someone else changed it meanwhile -> ask first
    // ELSE save, and carry on
    async function save(overTheirs = false) {
        if (saving) return;
        setSaving(true);
        try {
            if (!(await finishTyping())) {
                toast(t("Something needs fixing first"), { sub: t("Look for the red message."), tone: "warn" });
                return done(false);
            }
            if (!overTheirs && changedElsewhere()) return setQuestion("changed");
            const { before, after } = saveDraft();
            dropTyping();
            toast(t("Recipe saved"), { sound: "tick" });
            priceChanged(before, after);
            if (blocker.state !== "blocked" && answer.current === null) onSaved?.();
            done(true);
        } finally {
            setSaving(false);
        }
    }

    function discard() {
        dropTyping();
        discardDraft();
        onDiscard();
        done(true);
    }

    const asking = question ?? (blocker.state === "blocked" ? "leaving" : null);
    const words = {
        leaving: [t("Save your changes?"), t("You changed {name}. Nobody else sees it until you save.", { name: recipe.name })],
        before: [t("You have unsaved changes"), t("They're from the last time you had {name} open on this device.", { name: recipe.name })],
        changed: [t("Someone else changed this recipe"), t("It was changed or deleted while you were editing. Saving yours replaces theirs.")]
    };

    return (
        <>
            {anythingUnsaved() && (
                <div className="pick-bar save-bar no-print" role="region" aria-label={t("Unsaved changes")}>
                    <strong>{t("Unsaved changes")}</strong>
                    <div className="button-row">
                        <button type="button" className="secondary" disabled={saving} onClick={() => { if (confirm(t("Discard your changes to {name}?", { name: recipe.name }))) discard(); }}>{t("Discard")}</button>
                        <button type="button" disabled={saving} onClick={() => void save()}>{saving ? t("Saving…") : t("Save")}</button>
                    </div>
                </div>
            )}
            <Presence>
                {asking !== null && (
                    <Sheet title={words[asking][0]} onClose={() => done(false)}>
                        <p>{words[asking][1]}</p>
                        <div className="more-actions">
                            <button type="button" disabled={saving} onClick={() => void save(asking === "changed")}>{asking === "changed" ? t("Save mine") : t("Save")}</button>
                            <button type="button" className="danger" disabled={saving} onClick={discard}>{asking === "changed" ? t("Use theirs") : t("Discard")}</button>
                            <button type="button" className="secondary" disabled={saving} onClick={() => done(false)}>{t("Keep editing")}</button>
                        </div>
                    </Sheet>
                )}
            </Presence>
        </>
    );
}
