// ===== useKeepAwake.ts =====
// Keeps the screen from going to sleep while a recipe is open full screen.
//     IN the iPhone app   the keep-awake plugin (the phone's own setting, always works)
//     ON the web          the browser's Wake Lock (Chrome, Edge, Safari 16.4+)
//     ELSE                say so, so nobody is surprised when the screen dims
// The web lock drops when the tab is hidden, so it's asked for again when the page comes back.

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

export type Awake = "on" | "unsupported" | "trying";

interface Sentinel { release: () => Promise<void> }

export function useKeepAwake(): Awake {
    const [state, setState] = useState<Awake>("trying");

    useEffect(() => {
        let stopped = false;
        let lock: Sentinel | null = null;

        // Native app: the plugin
        if (Capacitor.isNativePlatform()) {
            import("@capacitor-community/keep-awake").then(({ KeepAwake }) =>
                KeepAwake.keepAwake().then(() => !stopped && setState("on"))
            ).catch(() => !stopped && setState("unsupported"));
            return () => {
                stopped = true;
                import("@capacitor-community/keep-awake").then(({ KeepAwake }) => KeepAwake.allowSleep()).catch(() => {});
            };
        }

        // Web: Wake Lock, asked for again whenever the page is visible again
        const wake = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } }).wakeLock;
        if (!wake) {
            setState("unsupported");
            return;
        }
        async function ask() {
            if (document.visibilityState !== "visible" || stopped) return;
            try {
                lock = await wake!.request("screen");
                if (stopped) lock.release().catch(() => {});
                else setState("on");
            } catch {
                if (!stopped) setState("unsupported");
            }
        }
        ask();
        document.addEventListener("visibilitychange", ask);
        return () => {
            stopped = true;
            document.removeEventListener("visibilitychange", ask);
            lock?.release().catch(() => {});
        };
    }, []);

    return state;
}
