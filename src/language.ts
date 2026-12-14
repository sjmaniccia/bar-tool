// ===== language.ts =====
// Which language Agave speaks: English, or one of those in languages/. Each person picks their own (Settings > Language),
// saved on this device like light and dark mode.
//
// The first time Agave opens, before signing in, it asks (components/Gate.tsx).
//
//     IF the person picked one -> use it
//     ELSE IF the phone is set to one Agave has -> that one
//     ELSE English
//
//     t("Round done")                          -> "¡Ronda terminada!"
//     t("{n} of {total} learned", { n, total }) -> "Te sabes 3 de 8"
//
// The English words ARE the key, so the screens still read normally in the code. A phrase that isn't
// translated yet shows in English, so nothing ever breaks or goes blank.
// To fix a translation or add a language: languages/index.ts.
//
// Only translate what's SHOWN, never what's SAVED: a bar can have several languages at once, so
// saved data (what someone missed in training, a recipe's type) stays in English.

import { useSyncExternalStore } from "react";
import { PACKS, type Language } from "./languages";
import type { LanguagePack } from "./languages/pack";

export type { Language };

const isLanguage = (id: string): id is Language => id === "en" || Object.hasOwn(PACKS, id);

// Each one in its own language, so people can find theirs
export const LANGUAGES: { id: Language; label: string }[] = [
    { id: "en", label: "English" },
    ...(Object.keys(PACKS) as (keyof typeof PACKS)[]).map((id) => ({ id, label: PACKS[id].label }))
];

// "Language / Idioma": the one heading that's in every language at once
export const LANGUAGE_TITLE = ["Language", ...Object.values(PACKS).map((pack) => pack.wordForLanguage)].join(" / ");

const KEY = "agave.language";
const listeners = new Set<() => void>();
let current: Language | null = null;        // null = not looked up yet

// What they picked before, or what the phone is set to
function firstLanguage(): Language {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved !== null && isLanguage(saved)) return saved;
    } catch {
        // storage can be blocked (private mode): go by the phone
    }
    // Only in a browser: tests and scripts are always English
    if (typeof document === "undefined") return "en";
    const phone = (navigator.language ?? "").split(/[-_]/)[0].toLowerCase();       // "es-US" -> "es"
    return isLanguage(phone) ? phone : "en";
}

export function language(): Language {
    current ??= firstLanguage();
    return current;
}

// The words, units and dates for the language in use (null = English, which needs none)
export function languagePack(): LanguagePack | null {
    const now = language();
    return now === "en" ? null : PACKS[now];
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

// Ask again: the "Language" link on the sign-in screen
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
//     LOOK UP the translation (none yet -> keep the English), THEN fill in the {blanks}
export function t(text: string, values: Record<string, string | number> = {}): string {
    const phrases = languagePack()?.phrases ?? {};
    const words = Object.hasOwn(phrases, text) ? phrases[text] : text;
    return words.replace(/\{(\w+)\}/g, (blank, name: string) => String(values[name] ?? blank));
}

// For dates: "14 dic" instead of "Dec 14" (undefined = however the device writes them)
export function dateStyle(): string | undefined {
    return languagePack()?.dates;
}
