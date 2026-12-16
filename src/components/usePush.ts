// ===== usePush.ts =====
// Are notifications on for this iPhone, and turning them on or off (cloud/push.ts).
// Used by Settings > Notifications and the offer under tonight's notes.

import { useEffect, useState } from "react";
import { forgetPush, pushState, turnOnPush, type PushState } from "../cloud/push";

export interface Push {
    state: PushState | null;        // null = still finding out
    busy: boolean;
    error: string;
    turnOn: () => Promise<void>;
    turnOff: () => Promise<void>;
}

export function usePush(): Push {
    const [state, setState] = useState<PushState | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => { void pushState().then(setState); }, []);

    // Do it, then ask the phone how things stand
    async function change(work: () => Promise<string | null>) {
        setBusy(true);
        setError("");
        const failed = await work();
        if (failed) setError(failed);
        setState(await pushState());
        setBusy(false);
    }

    return { state, busy, error, turnOn: () => change(turnOnPush), turnOff: () => change(forgetPush) };
}
