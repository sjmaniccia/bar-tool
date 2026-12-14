// ===== measures.ts =====
// Which measurements Agave shows: US (oz, cups, lb, °F) or metric (ml, g, °C).
// US unless someone switches it (Settings > Measurements). Each person picks their own, saved on
// this device like the language. The math is in data/measure.ts.

import { useSyncExternalStore } from "react";

export type Measures = "us" | "metric";

const KEY = "agave.measures";
const listeners = new Set<() => void>();
let current: Measures | null = null;        // null = not looked up yet

export function measures(): Measures {
    if (current === null) {
        try {
            current = localStorage.getItem(KEY) === "metric" ? "metric" : "us";
        } catch {
            current = "us";         // storage blocked, or a test
        }
    }
    return current;
}

export function setMeasures(next: Measures) {
    current = next;
    try {
        localStorage.setItem(KEY, next);
    } catch {
        // FIXME: tell the person their choice won't be remembered
    }
    for (const listener of listeners) listener();
}

export function useMeasures(): Measures {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, measures);
}
