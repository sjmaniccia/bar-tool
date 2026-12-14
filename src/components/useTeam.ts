// ===== useTeam.ts =====
// How many people are in this location, and how many invites nobody has taken yet,
// so asking people to join can be loud while the team is small and quiet once it isn't.
//
//     joined    people in the location (null until it's loaded, or when it doesn't apply)
//     waiting   emailed invites not taken yet

import { useEffect, useState } from "react";
import { listInvites, listMembers } from "../cloud/team";

// The team is "small" until this many people are in: the Invite button keeps its label till then
export const SMALL_TEAM = 3;

// refresh: anything that changes when it's worth checking again (the page you're on)
export function useTeam(placeId: string | null, enabled: boolean, refresh = ""): { joined: number | null; waiting: number } {
    const [team, setTeam] = useState<{ joined: number | null; waiting: number }>({ joined: null, waiting: 0 });
    useEffect(() => {
        if (!enabled || !placeId) { setTeam({ joined: null, waiting: 0 }); return; }
        let gone = false;
        // Load both; fresh again whenever the app comes back to the front
        const load = () => void Promise.all([listMembers(placeId), listInvites(placeId)])
            .then(([members, invites]) => !gone && setTeam({ joined: members.length, waiting: invites.length }))
            .catch(() => {});
        load();
        const again = () => document.visibilityState === "visible" && load();
        document.addEventListener("visibilitychange", again);
        return () => { gone = true; document.removeEventListener("visibilitychange", again); };
    }, [placeId, enabled, refresh]);
    return team;
}
