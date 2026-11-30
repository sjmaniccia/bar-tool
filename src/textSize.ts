// ===== textSize.ts =====
// How big Agave's text is: the phone's own text size, times Agave's setting.
//
//     PHONE    in the iPhone app, the size picked in iPhone Settings > Display & Brightness >
//              Text Size (or Accessibility > Larger Text) is followed automatically.
//              Read by measuring a hidden "-apple-system-body" word (17px at the normal size).
//              Browsers apply their own zoom instead, so there it's 1.
//     AGAVE    Default, Large or Larger (Settings > Appearance), saved on this device
//     RESULT   --text-scale on the page; every font size in styles.css is relative to it

import { isNative } from "./native";

export type TextSize = "default" | "large" | "larger";

export const TEXT_SIZES: { id: TextSize; label: string; scale: number }[] = [
    { id: "default", label: "Default", scale: 1 },
    { id: "large", label: "Large", scale: 1.15 },
    { id: "larger", label: "Larger", scale: 1.3 }
];

const KEY = "agave.textSize";
const IOS_BODY = 17;        // the iPhone's body text at its normal size
const MAX_PHONE = 2;        // Apple asks apps to handle at least double size; past that, layouts break

export function savedTextSize(): TextSize {
    try {
        const value = localStorage.getItem(KEY);
        return value === "large" || value === "larger" ? value : "default";
    } catch {
        return "default";
    }
}

// The phone's text size as a multiple of normal (1 = normal)
function phoneScale(): number {
    if (!isNative || typeof CSS === "undefined" || !CSS.supports("font", "-apple-system-body")) return 1;
    const probe = document.createElement("span");
    probe.style.cssText = "font: -apple-system-body; position: absolute; visibility: hidden;";
    probe.textContent = "Aa";
    document.body.appendChild(probe);
    const size = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    if (!Number.isFinite(size) || size <= 0) return 1;
    return Math.min(MAX_PHONE, Math.max(0.8, size / IOS_BODY));
}

function apply() {
    const mine = TEXT_SIZES.find((t) => t.id === savedTextSize())?.scale ?? 1;
    const scale = Math.round(phoneScale() * mine * 1000) / 1000;
    document.documentElement.style.setProperty("--text-scale", String(scale));
}

// Run once at startup, and again whenever the app comes back (they may have changed it in Settings)
export function applyTextSize() {
    apply();
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") apply();
    });
}

export function setTextSize(size: TextSize) {
    try {
        if (size === "default") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, size);
    } catch {
        // FIXME: tell the person their choice won't be remembered
    }
    apply();
}
