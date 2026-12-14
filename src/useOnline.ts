// ===== useOnline.ts =====
// Is there a signal right now? Follows it as it comes and goes.

import { useSyncExternalStore } from "react";

export function useOnline(): boolean {
    return useSyncExternalStore((update) => {
        window.addEventListener("online", update);
        window.addEventListener("offline", update);
        return () => {
            window.removeEventListener("online", update);
            window.removeEventListener("offline", update);
        };
    }, () => navigator.onLine);
}
