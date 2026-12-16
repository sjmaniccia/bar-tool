// ===== useTeam.ts =====
// How many people are in this location (null until it's loaded, or when it doesn't apply),
// so asking people to join can be loud while the team is small and quiet once it isn't.

import { useEffect, useState } from "react";
import { listMembers } from "../cloud/team";

// The team is "small" until this many people are in: the Invite button keeps its label till then
export const SMALL_TEAM = 3;

// refresh: anything that changes when it's worth checking again (the page you're on)
export function useTeamSize(placeId: string | null, enabled: boolean, refresh = ""): number | null {
    const [joined, setJoined] = useState<number | null>(null);
    useEffect(() => {
        if (!enabled || !placeId) { setJoined(null); return; }
        let gone = false;
        // Fresh again whenever the app comes back to the front
        const load = () => void listMembers(placeId).then((members) => { if (!gone) setJoined(members.length); }).catch(() => {});
        load();
        const again = () => document.visibilityState === "visible" && load();
        document.addEventListener("visibilitychange", again);
        return () => { gone = true; document.removeEventListener("visibilitychange", again); };
    }, [placeId, enabled, refresh]);
    return joined;
}
