// ===== TonightCrew.tsx =====
// Who's working tonight, from 7shifts, on Home under the pre-shift notes:
//     ( J ) Jess M.  Bartender · 4pm–close     ( D ) Dani  Server · 5–11pm
// Shows nothing at all until 7shifts is connected (Team page), so Tonight stays uncluttered.
// IF the location is on Free -> the owner sees one quiet row about it (components/Pro.tsx)
// Asked for once every few minutes at most (the schedule rarely changes mid-shift).

import { usePlan } from "../cloud/plan";
import { ProInline } from "./Pro";
import { useEffect, useState } from "react";
import { useSession } from "../cloud/session";
import { crewOn, timeLabel, type CrewMember } from "../cloud/schedule";
import { businessDay } from "../data/tonight";
import { t } from "../language";

const FRESH_MS = 5 * 60 * 1000;
let cache: { key: string; at: number; crew: CrewMember[] | null } | null = null;

export default function TonightCrew() {
    const session = useSession();
    const pro = usePlan().isPro;         // 7shifts is Agave Pro (data/plans.ts)
    const placeId = session.mode === "ready" && pro ? session.place?.id ?? null : null;
    const day = businessDay();
    const key = placeId + "|" + day;
    const [crew, setCrew] = useState<CrewMember[] | null>(cache?.key === key ? cache.crew : null);

    useEffect(() => {
        if (!placeId) return;
        if (cache?.key === key && Date.now() - cache.at < FRESH_MS) return;
        let stopped = false;
        crewOn(placeId, day).then((found) => {
            cache = { key, at: Date.now(), crew: found };
            if (!stopped) setCrew(found);
        }).catch(() => { /* not connected, or 7shifts is down: show nothing */ });
        return () => { stopped = true; };
    }, [placeId, day, key]);

    if (!pro && session.place?.role === "owner" && !session.place.recipeBook) return <ProInline feature="schedule" />;
    if (!crew || crew.length === 0) return null;
    const me = session.email.toLowerCase();
    return (
        <section className="crew-card" aria-label={t("On tonight")}>
            <span className="section-label">{t("On tonight")}</span>
            <ul className="crew-list">
                {crew.map((c, i) => (
                    <li key={i} className={"crew-member" + (c.email && c.email === me ? " me" : "")}>
                        <span className="crew-avatar" aria-hidden="true">{c.name.charAt(0)}</span>
                        <span className="crew-text">
                            <strong>{c.name}</strong>
                            <span className="muted small">{c.role ? c.role + " · " : ""}{timeLabel(c.start)}–{c.close ? t("close") : timeLabel(c.end)}</span>
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
