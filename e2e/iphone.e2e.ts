// ===== iphone.e2e.ts =====
// What only an iPhone has, faked closely enough to test on every page:
//
//     THE NOTCH AND HOME BAR   the app runs edge to edge (capacitor.config.ts), so the status bar and
//                              Dynamic Island cover the top 59 px and the home bar the bottom 34.
//                              The stylesheet makes room with env(safe-area-inset-...); a browser says 0
//                              for those, so here they're swapped for the iPhone 15's real sizes.
//                              Nothing you can tap may sit under either one.
//     THE BIGGEST TEXT         the iPhone app follows the text size in iPhone Settings, up to double
//                              (textSize.ts). Every page has to fit at double.
//
// FIXME: the keyboard, the camera and the microphone still need a real phone.

import { expect, test, type Page } from "@playwright/test";
import { openAgave } from "./app";
import { layoutProblems } from "./measure";
import { PAGES } from "./pageList";

// Too wide at double text, found when this test was first written. The words are what sticks out.
// FIXME: fix these in the app (the regular iPhone ones first), and take each one out as it's done
const KNOWN_BIG: Record<string, string[]> = {
    "/recipes/r-margarita": ["Price$12.00"],                  // every iPhone
    "/hub/stock": ["Products"],                               // every iPhone
    "/hub/numbers": ["Menu engineering"],                     // every iPhone
    "/feedback": ["What kind of feedback", "Your message", "Email it"],   // every iPhone
    "/": ["Agave⌄"],                                          // the rest: the smallest iPhone only
    "/inventory": ["Counts"],
    "/week": ["Pour cost"],
    "/menu-engineering": ["Plowhorses"],
    "/account/appearance": ["Appearance"],
    "/upgrade": ["$24.99/mo"]
};

const TOP = 59;         // the iPhone 15's status bar and Dynamic Island
const BOTTOM = 34;      // its home bar

test.beforeEach(({ hasTouch }, info) => {
    test.skip(!hasTouch || !info.project.name.startsWith("iPhone"), "iPhones only");
});

// Give the stylesheet the iPhone's notch and home bar sizes
async function fakeNotch(page: Page) {
    await page.route("**/*.css", async (route) => {
        const response = await route.fetch();
        const css = (await response.text())
            .replaceAll("env(safe-area-inset-top)", TOP + "px")
            .replaceAll("env(safe-area-inset-bottom)", BOTTOM + "px")
            .replace(/env\(safe-area-inset-(left|right)\)/g, "0px");
        await route.fulfill({ response, body: css });
    });
}

// Things to tap that sit under the status bar (top) or the home bar (bottom)
async function underTheNotch(page: Page): Promise<string[]> {
    return page.evaluate(({ top, bottom }) => {
        const height = window.innerHeight;
        const found: string[] = [];
        // Stuck to the screen (the tabs, a bar at the bottom): it never scrolls out from under the home bar.
        // Inside a box that scrolls on its own (a sheet, the cook view), it scrolls clear, so it's fine
        const scrolls = (el: Element) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight;
        const stuck = (el: Element) => {
            for (let up: Element | null = el; up; up = up.parentElement) {
                if (up !== el && scrolls(up)) return false;
                if (/fixed|sticky/.test(getComputedStyle(up).position)) return true;
            }
            return false;
        };
        // The part of it showing: a box that scrolls on its own hides what's scrolled past
        const showing = (el: Element) => {
            const box = el.getBoundingClientRect();
            let top = box.top, end = box.bottom;
            for (let up = el.parentElement; up; up = up.parentElement) {
                if (!scrolls(up)) continue;
                const frame = up.getBoundingClientRect();
                top = Math.max(top, frame.top);
                end = Math.min(end, frame.bottom);
            }
            return { top, bottom: end, height: end - top };
        };
        for (const el of document.querySelectorAll("button, a[href], input, select, textarea, summary")) {
            if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            const box = showing(el);
            if (el.getBoundingClientRect().width <= 1 || box.height <= 1) continue;
            const name = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40);
            if (box.top < top) found.push("under the status bar: " + name);
            if (box.bottom > height - bottom && box.top < height && stuck(el)) found.push("under the home bar: " + name);
        }
        return [...new Set(found)];
    }, { top: TOP, bottom: BOTTOM });
}

for (const path of PAGES) {
    test.describe(path, () => {
        test("clear of the notch and the home bar", async ({ page }) => {
            await fakeNotch(page);
            await openAgave(page, path);
            expect(await underTheNotch(page), "at the top of " + path).toEqual([]);
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            expect(await underTheNotch(page).then((found) => found.filter((f) => f.includes("home bar"))), "scrolled to the end of " + path).toEqual([]);
        });

        test("fits with the iPhone's biggest text", async ({ page }) => {
            await openAgave(page, path);
            await page.evaluate(() => document.documentElement.style.setProperty("--text-scale", "2"));
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            const found = (await layoutProblems(page, false)).filter((problem) => problem.startsWith("sideways"));
            expect(found.filter((problem) => !(KNOWN_BIG[path] ?? []).some((known) => problem.includes(known)))).toEqual([]);
        });
    });
}

test("sheets and the opened menu clear the home bar and the status bar", async ({ page }) => {
    await fakeNotch(page);
    await openAgave(page, "/");
    await page.getByRole("button", { name: /^Call it/ }).click();
    await page.locator(".callit-chip.add").click();
    await expect(page.getByRole("dialog", { name: "What's happening?" })).toBeVisible();
    await page.getByRole("dialog").evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight));
    expect(await underTheNotch(page)).toEqual([]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "All pages" }).click();
    const menu = page.getByRole("navigation", { name: "All pages" });
    expect((await menu.boundingBox())!.y).toBeGreaterThanOrEqual(TOP);
});
