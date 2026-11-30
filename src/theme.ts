// ===== theme.ts =====
// How Agave looks: follow the phone (System, the default), or always Light, or always Dark.
//     IF the person picked Light or Dark -> use it (saved in this browser)
//     ELSE follow the phone or computer setting, and keep following it when it changes
//         (phones switch to dark at sunset)

import { syncStatusBar } from "./native";

export type Theme = "light" | "dark";
export type Appearance = "system" | Theme;

export const APPEARANCES: { id: Appearance; label: string }[] = [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" }
];

const KEY = "agave.theme";

// What the person picked ("system" if they never picked one)
export function savedAppearance(): Appearance {
    try {
        const value = localStorage.getItem(KEY);
        return value === "light" || value === "dark" ? value : "system";
    } catch {
        return "system";   // storage can be blocked (private mode, etc.)
    }
}

// What the device prefers
function deviceTheme(): Theme {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// The theme showing right now
export function currentTheme(): Theme {
    const picked = savedAppearance();
    return picked === "system" ? deviceTheme() : picked;
}

// Tell the stylesheet which colors to use (no data-theme = the stylesheet follows the device)
function apply(appearance: Appearance) {
    if (appearance === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = appearance;
    syncStatusBar(currentTheme() === "dark");
}

// Run once at startup so a saved choice shows before the first draw,
// and keep the status bar in step when the device switches while on System
export function applySavedTheme() {
    apply(savedAppearance());
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
        if (savedAppearance() === "system") syncStatusBar(deviceTheme() === "dark");
    });
}

// Pick System, Light or Dark, and remember it
export function setAppearance(appearance: Appearance) {
    try {
        if (appearance === "system") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, appearance);
    } catch {
        // FIXME: tell the person their choice won't be remembered
    }
    apply(appearance);
}
