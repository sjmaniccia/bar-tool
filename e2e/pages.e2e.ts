// ===== pages.e2e.ts =====
// Every page, on every screen size (playwright.config.ts): does it fit, can you tap it, can you read it?
//
//     FOR EACH page
//         nothing crashes · no sideways scrolling · one main heading
//         buttons big enough to tap · text boxes that don't make iPhones zoom in (measure.ts)
//         enough contrast and proper labels, in light and dark (axe, the standard accessibility checker)
//         still fits with text set to Larger, and in Spanish (longer words)
//
// A new page goes in PAGES (pageList.ts). FIXME: these all run without an account. What staff, managers
// and owners each see needs signing in, and so does /team (without an account it's an empty page).

import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openAgave } from "./app";
import { layoutProblems } from "./measure";
import { onlyNew, PAGES } from "./pageList";

for (const path of PAGES) {
    test.describe(path, () => {
        for (const theme of ["light", "dark"] as const) {
            test(`fits and reads well, ${theme}`, async ({ page, hasTouch }) => {
                const crashes = await openAgave(page, path, { theme });
                const found = await layoutProblems(page, hasTouch);

                // Switched-off buttons are faded on purpose, so their contrast doesn't count
                const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude(".button.disabled").analyze();
                for (const rule of axe.violations) {
                    for (const node of rule.nodes) found.push(rule.id + ": " + node.target.join(" "));
                }

                expect(crashes, "crashes").toEqual([]);
                expect(onlyNew(path, found), "design problems on " + path).toEqual([]);
            });
        }

        test("still fits with Larger text", async ({ page }) => {
            await openAgave(page, path, { text: "larger" });
            const found = await layoutProblems(page, false);
            expect(onlyNew(path, found).filter((problem) => problem.startsWith("sideways"))).toEqual([]);
        });

        test("still fits in Spanish", async ({ page }) => {
            const crashes = await openAgave(page, path, { language: "es" });
            await expect(page.locator("html")).toHaveAttribute("lang", "es");
            const found = await layoutProblems(page, false);
            expect(crashes, "crashes").toEqual([]);
            expect(onlyNew(path, found).filter((problem) => problem.startsWith("sideways"))).toEqual([]);
        });
    });
}
