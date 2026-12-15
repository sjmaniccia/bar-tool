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
import { t } from "../language";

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
                toast(t("Couldn't send to {place}", { place: places.find((p) => p.id === id)?.name ?? t("a location") }), { tone: "warn", sub: t("Check the connection and try again.") });
            }
        }
        setSending(false);
        if (sent > 0) {
            toast(t("{name} sent", { name: recipeName }), { sub: sent === 1 ? t("to {place}", { place: places.find((p) => picked.has(p.id))!.name }) : t("to {n} locations", { n: sent }), sound: "tick" });
            onClose();
        }
    }

    return (
        <Sheet title={t("Send {name}", { name: recipeName })} onClose={onClose}>
            <div className="send-places">
                <p className="muted small">{t("The same build at your other locations. Each location keeps its own price and products.")}</p>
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
                                        {plan === undefined ? <span className="muted">{t("Checking…")}</span>
                                            : plan === "error" ? <span className="bad-text">{t("Couldn't reach it.")}</span>
                                            : <PlanText plan={plan} />}
                                    </p>
                                )}
                            </li>
                        );
                    })}
                </ul>
                <button disabled={picked.size === 0 || sending || [...picked].some((id) => !plans.has(id) || plans.get(id) === "error")} onClick={send}>
                    {sending ? t("Sending…") : picked.size > 1 ? t("Send to {n} locations", { n: picked.size }) : t("Send")}
                </button>
            </div>
        </Sheet>
    );
}

// "Replaces Daiquiri there (keeps its price). Adds Simple Syrup. New ingredients: Lime juice."
function PlanText({ plan }: { plan: CopyPlan }) {
    const parts: string[] = [];
    if (plan.updated.length > 0) parts.push(t("Replaces {names} there (keeps its price)", { names: plan.updated.join(", ") }));
    if (plan.added.length > 0) parts.push(t("Adds {names}", { names: plan.added.join(", ") }));
    if (plan.newIngredients.length > 0) parts.push(t("New ingredients there: {names} (add their products to cost them)", { names: plan.newIngredients.join(", ") }));
    return <>{parts.join(". ") + "."}</>;
}
