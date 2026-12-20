// ===== recipe-save.e2e.ts =====
// The recipe page: ingredients first, then directions, then details and costs.
// Changes wait for Save, and leaving with some asks what to do with them.

import { expect, test, type Page } from "@playwright/test";
import { openAgave } from "./app";

const MARGARITA = "/recipes/r-margarita";
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("barTool.data.v3")!) as { recipes: { id: string; name: string; glass: string; staffCanSee?: boolean }[] }).recipes.find((r) => r.id === "r-margarita")!);
const bar = (page: Page) => page.getByRole("region", { name: "Unsaved changes" });
const asks = (page: Page) => page.getByRole("dialog");

async function rename(page: Page, name: string) {
    await page.getByRole("textbox", { name: "Recipe name" }).fill(name);
    await page.getByRole("textbox", { name: "Recipe name" }).press("Enter");
    await expect(bar(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => { await openAgave(page, MARGARITA); });

test("ingredients, directions, details, then costs", async ({ page }) => {
    const top = async (what: string) => (await page.locator(what).first().boundingBox())!.y;
    const order = [await top(".spec-build"), await top(".spec .directions"), await top(".spec-meta"), await top(".cost-strip")];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0], "ingredients are on the first screen").toBeLessThan(page.viewportSize()!.height * 0.75);
});

test("nothing is saved until Save", async ({ page }) => {
    await expect(bar(page)).toHaveCount(0);
    await rename(page, "Marg");
    expect((await saved(page)).name).toBe("Margarita");
    await bar(page).getByRole("button", { name: "Save" }).click();
    await expect(bar(page)).toHaveCount(0);
    expect((await saved(page)).name).toBe("Marg");
});

test("All recipes asks: keep editing, then discard", async ({ page }) => {
    await rename(page, "Marg");
    await page.locator("a.back").click();
    await asks(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/r-margarita/);
    await expect(bar(page)).toBeVisible();
    await page.locator("a.back").click();
    await asks(page).getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
    expect((await saved(page)).name).toBe("Margarita");
});

test("All recipes asks: save", async ({ page }) => {
    await rename(page, "Marg");
    await page.locator("a.back").click();
    await asks(page).getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
    expect((await saved(page)).name).toBe("Marg");
});

test("no changes, no question", async ({ page }) => {
    await page.locator("a.back").click();
    await expect(page).toHaveURL(/#\/recipes$/);
    await expect(asks(page)).toHaveCount(0);
});

test("the browser's Back button asks too", async ({ page }) => {
    await page.locator("a.back").click();
    await expect(page).toHaveURL(/#\/recipes$/);
    await page.locator("main a[href='#/recipes/r-margarita']").first().click();
    await rename(page, "Marg");
    await page.goBack();
    await asks(page).getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
});

test("words still in Edit details are part of it", async ({ page }) => {
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByRole("textbox", { name: "Glass" }).fill("Boot");
    await page.locator("a.back").click();
    await asks(page).getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
    expect((await saved(page)).glass).toBe("Boot");
});

test("Discard empties Edit details, and later changes still ask", async ({ page }) => {
    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByRole("textbox", { name: "Glass" }).fill("Boot");
    await bar(page).getByRole("button", { name: "Discard" }).click();
    await expect(bar(page)).toHaveCount(0);
    await rename(page, "Marg");
    await page.locator("a.back").click();
    await expect(asks(page)).toBeVisible();
    expect((await saved(page)).glass).not.toBe("Boot");
});

test("Cancel in Edit details takes the Save bar away", async ({ page }) => {
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByRole("textbox", { name: "Glass" }).fill("Boot");
    await expect(bar(page)).toBeVisible();
    await page.locator(".edit-form").getByRole("button", { name: "Cancel" }).click();
    await expect(bar(page)).toHaveCount(0);
});

test("a mistake in a box stops the save and says so", async ({ page }) => {
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByRole("textbox", { name: "Makes", exact: true }).fill("lots");
    await page.locator("a.back").click();
    await asks(page).getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".edit-form .error")).toBeVisible();
    await expect(page).toHaveURL(/r-margarita/);
});

test("closed with changes: they're back next time, and it asks", async ({ page }) => {
    await rename(page, "Marg");
    await page.reload();
    await expect(asks(page)).toContainText("You have unsaved changes");
    await asks(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByRole("textbox", { name: "Recipe name" })).toHaveValue("Marg");
    expect((await saved(page)).name).toBe("Margarita");
});

test("Managers only doesn't wait", async ({ page }) => {
    await page.locator(".staff-switch").click();
    await expect(page.locator(".staff-switch")).toContainText("Managers only");
    await expect(bar(page)).toHaveCount(0);
    expect((await saved(page)).staffCanSee).toBe(false);
});

test("deleting one with changes doesn't ask to save it", async ({ page }) => {
    page.on("dialog", (dialog) => void dialog.accept());
    await rename(page, "Marg");
    await page.getByRole("button", { name: "More" }).first().click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
    await expect(asks(page)).toHaveCount(0);
});

test("the Save bar can be tapped", async ({ page }, info) => {
    await rename(page, "Marg");
    await bar(page).getByRole("button", { name: "Save" }).click({ trial: true });
    if (process.env.SHOTS) {
        await page.screenshot({ path: process.env.SHOTS + "/save-" + info.project.name.replace(/ /g, "-") + ".png" });
        await page.locator("a.back").click();
        await expect(asks(page)).toBeVisible();
        await page.screenshot({ path: process.env.SHOTS + "/ask-" + info.project.name.replace(/ /g, "-") + ".png" });
    }
});
