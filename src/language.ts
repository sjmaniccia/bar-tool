// ===== language.ts =====
// Which language Agave speaks: English or Spanish. Each person picks their own (Settings > Language),
// saved on this device like light and dark mode.
//
// The first time Agave opens, before signing in, it asks (components/Gate.tsx).
//
//     IF the person picked one -> use it
//     ELSE IF the phone is set to Spanish -> Spanish
//     ELSE English
//
//     t("Round done")                          -> "¡Ronda terminada!"
//     t("{n} of {total} learned", { n, total }) -> "Te sabes 3 de 8"
//
// The English words ARE the key, so the screens still read normally in the code. A phrase with no
// Spanish yet shows in English, so nothing ever breaks or goes blank. The Spanish is in spanish.ts.
//
// Only translate what's SHOWN, never what's SAVED: a bar can have both languages at once, so
// saved data (what someone missed in training, a recipe's type) stays in English.

import { useSyncExternalStore } from "react";
import { SPANISH } from "./spanish";

export type Language = "en" | "es";

// Each one in its own language, so people can find theirs
export const LANGUAGES: { id: Language; label: string }[] = [
    { id: "en", label: "English" },
    { id: "es", label: "Español" }
];

const KEY = "agave.language";
const listeners = new Set<() => void>();
let current: Language | null = null;        // null = not looked up yet

// What they picked before, or what the phone is set to
function firstLanguage(): Language {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved === "en" || saved === "es") return saved;
    } catch {
        // storage can be blocked (private mode): go by the phone
    }
    // Only in a browser: tests and scripts are always English
    if (typeof document === "undefined") return "en";
    return /^es\b/i.test(navigator.language ?? "") ? "es" : "en";
}

export function language(): Language {
    current ??= firstLanguage();
    return current;
}

// Run once at startup: tells screen readers (and the browser's own translator) what language this is
export function applyLanguage() {
    if (typeof document !== "undefined") document.documentElement.lang = language();
}

// Pick a language and remember it. Everything on screen redraws (components/Gate.tsx)
export function setLanguage(next: Language) {
    current = next;
    asking = false;
    try {
        localStorage.setItem(KEY, next);
    } catch {
        // FIXME: tell the person their choice won't be remembered
    }
    applyLanguage();
    for (const listener of listeners) listener();
}

// Has this person picked a language on this device? (no = ask before the sign-in screen)
let asking: boolean | null = null;
function notPicked(): boolean {
    if (asking === null) {
        try {
            asking = localStorage.getItem(KEY) === null;
        } catch {
            asking = false;         // storage blocked: it would ask every single time, so go by the phone
        }
    }
    return asking;
}

export function useAskLanguage(): boolean {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, notPicked);
}

// Ask again: the "Language / Idioma" link on the sign-in screen
export function askLanguage() {
    asking = true;
    for (const listener of listeners) listener();
}

export function useLanguage(): Language {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, language);
}

// The words to show
//     LOOK UP the Spanish (none yet -> keep the English), THEN fill in the {blanks}
export function t(text: string, values: Record<string, string | number> = {}): string {
    const words = language() === "es" ? (Object.hasOwn(SPANISH, text) ? SPANISH[text] : text) : text;
    return words.replace(/\{(\w+)\}/g, (blank, name: string) => String(values[name] ?? blank));
}

// For dates: "14 dic" instead of "Dec 14" (undefined = however the device writes them)
export function dateStyle(): string | undefined {
    return language() === "es" ? "es-MX" : undefined;
}
