// ===== useSetupSteps.ts =====
// Where the open location is in getting set up (data/setup.ts), for Home's one line and pages/Setup.tsx.
//     The team step needs to know how many people there are, which comes from the server:
//     step is null until that and the plan are known (sales are Pro), so nobody is told to do something that's already done

import { useEffect, useState } from "react";
import { useDb } from "../data/storage";
import { usePlan } from "../cloud/plan";
import { useSession } from "../cloud/session";
import { listMembers } from "../cloud/team";
import { nextStep, setupSteps, useSetupPrefs, type Step } from "../data/setup";

export interface Setup {
    ready: boolean;             // the team's size and the plan are known
    steps: Step[];
    step: Step | null;          // the one to do next
    putOff: Step[];             // the ones they said "Later" to
    doneCount: number;
}

export function useSetupSteps(): Setup {
    const db = useDb();
    const session = useSession();
    const plan = usePlan();
    const prefs = useSetupPrefs(session.place?.id ?? "local");
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;

    // How many people are on the team (accounts only); undefined while loading
    const [teamSize, setTeamSize] = useState<number | null | undefined>(placeId === null ? null : undefined);
    useEffect(() => {
        if (placeId === null) {
            setTeamSize(null);
            return;
        }
        let current = true;
        setTeamSize(undefined);
        listMembers(placeId).then((m) => { if (current) setTeamSize(m.length); }).catch(() => { if (current) setTeamSize(1); });
        return () => { current = false; };
    }, [placeId]);

    const ready = teamSize !== undefined && plan.loaded;
    const steps = setupSteps(db, teamSize === undefined ? null : teamSize, plan.isPro);
    return {
        ready,
        steps,
        step: !ready ? null : nextStep(steps, prefs.later),
        putOff: steps.filter((s) => !s.done && prefs.later.includes(s.id)),
        doneCount: steps.filter((s) => s.done).length
    };
}
