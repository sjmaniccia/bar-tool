// ===== offline.e2e.ts =====
// Walk-in coolers have no Wi-Fi. Once Agave has been opened, it has to open again with no internet,
// with everything still there, and anything changed offline still there after a reload.
// (public/sw.js saves the app; the data is on the device already.)
// Web and iPhone sizes only: the offline copy works the same on every screen.
// FIXME: with an account, changes made offline should go up when the internet's back. That needs a test server.

import { expect, test } from "@playwright/test";
import { openAgave } from "./app";

test.use({ serviceWorkers: "allow" });

test("opens with no internet, and keeps what was changed", async ({ page, context }, info) => {
    test.skip(!["Web", "iPhone"].includes(info.project.name), "the same on every screen");
    await openAgave(page, "/");
    // Wait until the offline copy is saved
    await page.evaluate(async () => {
        const worker = await navigator.serviceWorker.ready;
        await new Promise((done) => worker.active?.state === "activated" ? done(null) : worker.active?.addEventListener("statechange", done));
    });
    await page.reload();                    // once more, so every file goes through the worker and is saved
    await expect(page.locator("main.content")).not.toBeEmpty();

    await context.setOffline(true);
    await page.goto("/#/waste");
    await expect(page.locator("h1")).toBeVisible();
    // Change something offline: a note for tonight
    await page.goto("/#/tonight");
    await page.getByRole("textbox", { name: "Pre-shift note" }).fill("Offline test: limes are low");
    await page.getByRole("textbox", { name: "Pre-shift note" }).press("Enter");
    await expect(page.locator("main")).toContainText("Offline test: limes are low");

    await page.reload();                    // still offline
    await expect(page.locator("main")).toContainText("Offline test: limes are low");
    await expect(page.locator("main")).not.toContainText("Something went wrong");
    await context.setOffline(false);
});
