// ===== SendToPlaces.tsx =====
// "Send to another location" on a recipe: pick your other locations, see what it will do there, send.
// Sending again later updates it there (their price and who-sees-it stay theirs), and their staff
// see "spec changed", so one spec stays the same at every location.

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import { useSession } from "../cloud/session";
import { placesIManage, previewSend, sendRecipe } from "../cloud/places";
import type { CopyPlan } from "../data/placeCopy";
import { toast } from "../feedback";

// The share icon: a box with an arrow out of it
export const SEND_ICON = "M12 3v12 M7 8l5-5 5 5 M5 13v7h14v-7";

export function useOtherPlaces() {
    const session = useSession();
    return session.mode === "ready" ? placesIManage(session.places).filter((b) => b.id !== session.place?.id) : [];
}

export default function SendToPlaces({ recipeId, recipeName, onClose }: { recipeId: string; recipeName: string; onClose: () => void }) {
    const places = useOtherPlaces();
    const [picked, setPicked] = useState<Set<string>>(new Set(places.length === 1 ? [places[0].id] : []));
    const [plans, setPlans] = useState<Map<string, CopyPlan | "error">>(new Map());
    const [sending, setSending] = useState(false);

    // Work out what it would do at each picked place
    useEffect(() => {
        for (const id of picked) {
            if (plans.has(id)) continue;
            previewSend(recipeId, id)
                .then((plan) => setPlans((old) => new Map(old).set(id, plan)))
                .catch(() => setPlans((old) => new Map(old).set(id, "error")));
        }
    }, [picked, recipeId, plans]);

    function toggle(id: string) {
        const next = new Set(picked);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setPicked(next);
    }

    async function send() {
        setSending(true);
        let sent = 0;
        for (const id of picked) {
            try {
                await sendRecipe(recipeId, id);
                sent++;
            } catch {
                toast("Couldn't send to " + (places.find((p) => p.id === id)?.name ?? "a location"), { tone: "warn", sub: "Check the connection and try again." });
            }
        }
        setSending(false);
        if (sent > 0) {
            toast(recipeName + " sent", { sub: sent === 1 ? "to " + places.find((p) => picked.has(p.id))!.name : "to " + sent + " locations", sound: "tick" });
            onClose();
        }
    }

    return (
        <Sheet title={"Send " + recipeName} onClose={onClose}>
            <div className="send-places">
                <p className="muted small">The same build at your other locations. Each location keeps its own price and products.</p>
                <ul className="send-list">
                    {places.map((place) => {
                        const plan = plans.get(place.id);
                        const on = picked.has(place.id);
                        return (
                            <li key={place.id}>
                                <label className="check-line">
                                    <input type="checkbox" checked={on} onChange={() => toggle(place.id)} />
                                    <strong>{place.name}</strong>
                                </label>
                                {on && (
                                    <p className="send-what small">
                                        {plan === undefined ? <span className="muted">Checking…</span>
                                            : plan === "error" ? <span className="bad-text">Couldn't reach it.</span>
                                            : <PlanText plan={plan} />}
                                    </p>
                                )}
                            </li>
                        );
                    })}
                </ul>
                <button disabled={picked.size === 0 || sending || [...picked].some((id) => !plans.has(id) || plans.get(id) === "error")} onClick={send}>
                    {sending ? "Sending…" : picked.size > 1 ? "Send to " + picked.size + " locations" : "Send"}
                </button>
            </div>
        </Sheet>
    );
}

// "Replaces Daiquiri there (keeps its price). Adds Simple Syrup. New ingredients: Lime juice."
function PlanText({ plan }: { plan: CopyPlan }) {
    const parts: string[] = [];
    if (plan.updated.length > 0) parts.push("Replaces " + plan.updated.join(", ") + " there (keeps its price)");
    if (plan.added.length > 0) parts.push("Adds " + plan.added.join(", "));
    if (plan.newIngredients.length > 0) parts.push("New ingredients there: " + plan.newIngredients.join(", ") + " (add their products to cost them)");
    return <>{parts.join(". ") + "."}</>;
}
