import { beforeEach, describe, expect, test } from "vitest";
import { db, emptyData, replaceAll } from "./storage";
import { BRAND_COLORS, brandCss, placeBrand, savedBrand, setPlaceBrand } from "./brand";

// Relative luminance and contrast, the WCAG way, to check every preset stays readable
function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

describe("a place's color and logo", () => {
    beforeEach(() => replaceAll(emptyData()));

    test("a new place is Agave green with no logo", () => {
        expect(placeBrand(db, true)).toEqual({ color: "agave", logo: "" });
        expect(brandCss("agave")).toBe("");
    });

    test("choosing a color and a logo saves them on the place", () => {
        setPlaceBrand({ color: "copper", logo: "https://example.com/logo.png" });
        expect(savedBrand(db)).toEqual({ color: "copper", logo: "https://example.com/logo.png" });
        expect(brandCss("copper")).toContain("--accent: #a4502a");
    });

    test("an unknown color falls back to Agave green", () => {
        setPlaceBrand({ color: "neon-yellow" });
        expect(savedBrand(db).color).toBe("agave");
    });

    test("on Free everyone sees Agave's own look; on Pro, the place's (and it's kept either way)", () => {
        setPlaceBrand({ color: "copper", logo: "https://example.com/logo.png" });
        expect(placeBrand(db, false)).toEqual({ color: "agave", logo: "" });
        expect(placeBrand(db, true)).toEqual({ color: "copper", logo: "https://example.com/logo.png" });
    });

    test("every color keeps buttons, links and tinted text readable, light and dark", () => {
        for (const c of BRAND_COLORS) {
            expect(contrast(c.light.accent, "#ffffff"), c.id + " button text, light").toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.light.accent, "#fafaf8"), c.id + " links, light").toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.light.softText, c.light.soft), c.id + " tinted note, light").toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.dark.onAccent, c.dark.accent), c.id + " button text, dark").toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.dark.softText, "#121413"), c.id + " links, dark").toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.dark.softText, c.dark.soft), c.id + " tinted note, dark").toBeGreaterThanOrEqual(4.5);
        }
    });
});
