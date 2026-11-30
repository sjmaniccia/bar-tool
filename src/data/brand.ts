// ===== brand.ts =====
// A place's own look: its color and its logo, chosen by an owner or manager and seen by
// everyone in the place (saved on the place, so it syncs like anything else).
//
//     COLOR   one of eight presets, each with a light and a dark version picked so text on it
//             stays readable (a free color picker would let someone choose an unreadable yellow)
//     LOGO    a picture, shrunk to 512px and kept as PNG so a transparent logo stays transparent
//     APPLY   applyBrand(color) swaps Agave's green for the place's color everywhere:
//             buttons, links, the selected tab, the header mark

import type { Database } from "./types";

// FIXME: a paid feature. Off until the paywall is built; then turn it on for paying places only
//        (placeBrand checks this, so the header, Home, specs and the Settings row all stay Agave's)
export const BRANDING_ON = false;
import { commit, db } from "./storage";

export interface BrandColor {
    id: string;
    label: string;
    light: { accent: string; hover: string; soft: string; softText: string };
    dark: { accent: string; hover: string; soft: string; softText: string; onAccent: string };
}

export const BRAND_COLORS: BrandColor[] = [
    { id: "agave", label: "Agave green",
        light: { accent: "#2f6b4f", hover: "#255a41", soft: "#e8f1ec", softText: "#2f6b4f" },
        dark: { accent: "#6fbf95", hover: "#86cca6", soft: "#1f3329", softText: "#8fd3ae", onAccent: "#0e1a14" } },
    { id: "copper", label: "Copper",
        light: { accent: "#a4502a", hover: "#8a4222", soft: "#f8ebe4", softText: "#8a4222" },
        dark: { accent: "#e0936b", hover: "#eaa985", soft: "#3a261c", softText: "#f0b896", onAccent: "#22130b" } },
    { id: "burgundy", label: "Burgundy",
        light: { accent: "#8a2c3b", hover: "#74232f", soft: "#f7e6e9", softText: "#74232f" },
        dark: { accent: "#e08a98", hover: "#eaa3ae", soft: "#3a1f24", softText: "#f0b3bd", onAccent: "#2a0d12" } },
    { id: "navy", label: "Navy",
        light: { accent: "#24518f", hover: "#1c4277", soft: "#e5edf8", softText: "#1c4277" },
        dark: { accent: "#7fa9e6", hover: "#99bcef", soft: "#1c2a40", softText: "#a9c6f2", onAccent: "#0b1628" } },
    { id: "teal", label: "Teal",
        light: { accent: "#127068", hover: "#0e5c55", soft: "#e0f2f0", softText: "#0e5c55" },
        dark: { accent: "#5cc4b8", hover: "#7dd2c8", soft: "#173533", softText: "#8fdcd2", onAccent: "#06201d" } },
    { id: "plum", label: "Plum",
        light: { accent: "#6b3a8a", hover: "#5a2f74", soft: "#f0e8f6", softText: "#5a2f74" },
        dark: { accent: "#b892d6", hover: "#c8a9e0", soft: "#2c2236", softText: "#d2b8e8", onAccent: "#1d1027" } },
    { id: "gold", label: "Gold",
        light: { accent: "#8a6410", hover: "#74530c", soft: "#f8f0dc", softText: "#74530c" },
        dark: { accent: "#e0b552", hover: "#e8c472", soft: "#3a3018", softText: "#f0cf85", onAccent: "#241a04" } },
    { id: "charcoal", label: "Charcoal",
        light: { accent: "#33373a", hover: "#222528", soft: "#ececea", softText: "#33373a" },
        dark: { accent: "#c9cdd0", hover: "#dadddf", soft: "#2a2d2f", softText: "#e0e3e5", onAccent: "#141617" } }
];

const ROW_ID = "place";

export interface PlaceBrand {
    color: string;      // a BRAND_COLORS id ("agave" = Agave's own green)
    logo: string;       // the logo's address, "" = none (the Agave mark shows)
}

// What shows: the saved look, or Agave's own while branding is off
export function placeBrand(data: Database = db): PlaceBrand {
    return BRANDING_ON ? savedBrand(data) : { color: "agave", logo: "" };
}

// What's saved on the place, whether or not it's showing
export function savedBrand(data: Database = db): PlaceBrand {
    const row = data.placeSettings.find((s) => s.id === ROW_ID);
    const color = BRAND_COLORS.some((c) => c.id === row?.brandColor) ? row!.brandColor! : "agave";
    return { color, logo: row?.logo ?? "" };
}

export function setPlaceBrand(part: Partial<PlaceBrand>) {
    let row = db.placeSettings.find((s) => s.id === ROW_ID);
    if (!row) {
        row = { id: ROW_ID, recipesOnly: false };
        db.placeSettings.push(row);
    }
    if (part.color !== undefined) row.brandColor = part.color;
    if (part.logo !== undefined) row.logo = part.logo;
    commit();
}

// The CSS that swaps Agave's green for a place's color, in light and dark ("" for Agave's own)
export function brandCss(colorId: string): string {
    const brand = BRAND_COLORS.find((c) => c.id === colorId);
    if (!brand || brand.id === "agave") return "";
    const { light, dark } = brand;
    const lightVars = `--accent: ${light.accent}; --accent-hover: ${light.hover}; --on-accent: #ffffff; --accent-soft: ${light.soft}; --accent-soft-text: ${light.softText}; `
        + `--nav-active-text: ${light.accent}; --link: ${light.accent}; --gilt: ${light.accent}; --gilt-text: ${light.accent}; --green: ${light.accent}; --topbar-accent: ${light.accent};`;
    const darkVars = `--accent: ${dark.accent}; --accent-hover: ${dark.hover}; --on-accent: ${dark.onAccent}; --accent-soft: ${dark.soft}; --accent-soft-text: ${dark.softText}; `
        + `--nav-active-text: ${dark.softText}; --link: ${dark.softText}; --gilt: ${dark.accent}; --gilt-text: ${dark.softText}; --green: ${dark.softText}; --topbar-accent: ${dark.accent};`;
    return `:root { ${lightVars} }\n:root[data-theme="dark"] { ${darkVars} }\n`
        + `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${darkVars} } }`;
}

// Put a place's color on the page (or take it off)
export function applyBrand(colorId: string) {
    if (typeof document === "undefined") return;
    let style = document.getElementById("place-brand") as HTMLStyleElement | null;
    const css = brandCss(colorId);
    if (css === "") {
        style?.remove();
        return;
    }
    if (!style) {
        style = document.createElement("style");
        style.id = "place-brand";
        document.head.appendChild(style);
    }
    style.textContent = css;
}
