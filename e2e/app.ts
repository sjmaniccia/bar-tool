// ===== app.ts =====
// Opens Agave for the design tests: the small made-up bar from data/sampleData.ts, in English,
// on a fixed day, with no account. Nothing leaves this computer.

import { expect, type Page } from "@playwright/test";
import { sampleData } from "../src/data/sampleData";

const TODAY = new Date("2026-11-16T15:00:00");      // the day after the sample bar's last count

export interface Look { theme?: "light" | "dark"; text?: "default" | "larger"; language?: "en" | "es" }

// Open a page ("/recipes") and wait until it's drawn. Returns a list that fills with crashes, if any
export async function openAgave(page: Page, path: string, { theme = "light", text = "default", language = "en" }: Look = {}): Promise<string[]> {
    const crashes: string[] = [];
    page.on("pageerror", (error) => {
        // Browsers say this when a box is measured mid-resize. It's harmless
        if (!error.message.includes("ResizeObserver")) crashes.push(error.message);
    });
    await page.clock.setFixedTime(TODAY);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });      // nothing sliding while we measure
    await page.route((url) => url.protocol.startsWith("http") && url.hostname !== "localhost", (route) => route.abort());
    await page.addInitScript(({ data, size, words }) => {
        // IF this tab was already set up -> keep what the test changed (a reload must not undo it)
        if (sessionStorage.getItem("uxTest")) return;
        sessionStorage.setItem("uxTest", "1");
        localStorage.setItem("barTool.data.v3", data);
        localStorage.setItem("agave.language", words);
        localStorage.setItem("agave.textSize", size);
    }, { data: JSON.stringify(sampleData()), size: text, words: language });
    await page.goto("/#" + path);
    await expect(page.locator("main.content")).not.toBeEmpty();
    // Wait for Agave's own font. Measured in the stand-in font, words are narrower and too-wide things slip by
    await page.evaluate(() => Promise.all(["400", "500", "600", "700"].map((weight) => document.fonts.load(weight + ' 1em "DM Sans"'))));
    return crashes;
}

// Agave has two layouts: tabs at the bottom up to 800 wide, a menu down the side past that
//     (the same 800 as in src/styles.css)
export function hasTabs(page: Page): boolean {
    return page.viewportSize()!.width <= 800;
}
