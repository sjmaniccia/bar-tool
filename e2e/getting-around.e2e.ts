// ===== getting-around.e2e.ts =====
// The things people do all shift, on every screen size (playwright.config.ts): moving between
// sections, opening a recipe, finding something with Call it, opening and closing a sheet.
//
//     iPhone, iPad mini        -> tabs at the bottom, and the round Call it button
//     iPad (either way), Web   -> the menu down the side

import { expect, test, type Locator } from "@playwright/test";
import { hasTabs, openAgave } from "./app";

const THUMB = 44;       // Apple's size for something easy to tap

async function boxOf(thing: Locator) {
    const box = await thing.boundingBox();
    expect(box, "it's on the screen").not.toBeNull();
    return box!;
}

test("the right menu for the screen", async ({ page }) => {
    await openAgave(page, "/");
    const tabs = page.getByRole("navigation", { name: "Main menu" });
    const side = page.getByRole("navigation", { name: "Sections" });
    await expect(tabs).toBeVisible({ visible: hasTabs(page) });
    await expect(side).toBeVisible({ visible: !hasTabs(page) });
    // Without an account the tabs are a manager's, so the fourth is Team (phoneTabs in Layout.tsx).
    // The side menu has room for both Team and Numbers
    for (const section of ["Home", "Team", "Recipes", "Stock", ...(hasTabs(page) ? [] : ["Numbers"])]) {
        await expect((hasTabs(page) ? tabs : side).getByRole("link", { name: section, exact: true })).toBeInViewport({ ratio: 1 });
    }
});

test("Home is four big tiles, all on the first screen", async ({ page }) => {
    await openAgave(page, "/");
    const tiles = page.getByRole("navigation", { name: "Shortcuts" }).locator(".home-tile");
    await expect(tiles).toHaveCount(4);
    for (const tile of await tiles.all()) {
        await expect(tile).toBeInViewport({ ratio: 1 });
        expect((await boxOf(tile)).height).toBeGreaterThanOrEqual(THUMB * 2);
    }
});

test("the buttons used most are easy to tap", async ({ page, hasTouch }) => {
    test.skip(!hasTouch, "touch screens only");
    await openAgave(page, "/");
    const buttons = hasTabs(page)
        ? [...await page.locator(".tab-link").all(), page.locator(".tab-add")]
        : [page.locator(".sidebar-add")];
    for (const button of buttons) {
        const box = await boxOf(button);
        expect.soft(Math.min(box.width, box.height), await button.innerText() || "Call it").toBeGreaterThanOrEqual(THUMB);
    }
});

test("from Home to a recipe and back", async ({ page }) => {
    await openAgave(page, "/");
    await page.getByRole("navigation", { name: "Shortcuts" }).getByRole("link", { name: /Recipes/ }).click();
    if (page.url().includes("/hub/")) await page.locator("main").getByRole("link", { name: /All recipes/ }).click();
    await expect(page).toHaveURL(/#\/recipes$/);
    await page.locator("main").getByRole("link", { name: /Margarita/ }).first().click();
    await expect(page).toHaveURL(/#\/recipes\/r-margarita$/);
    await expect(page.locator("main")).toContainText("Margarita");
    await page.goBack();
    await expect(page).toHaveURL(/#\/recipes$/);
});

test("Stock opens, and shows where you are", async ({ page }) => {
    await openAgave(page, "/");
    const menu = page.getByRole("navigation", { name: hasTabs(page) ? "Main menu" : "Sections" });
    await menu.getByRole("link", { name: "Stock", exact: true }).click();
    await expect(page).toHaveURL(hasTabs(page) ? /#\/hub\/stock$/ : /#\/inventory$/);
    await expect(menu.getByRole("link", { name: "Stock", exact: true })).toHaveClass(/active|in-section/);
});

test("the logo opens every page", async ({ page }) => {
    await openAgave(page, "/");
    await page.getByRole("button", { name: "All pages" }).click();
    const all = page.getByRole("navigation", { name: "All pages" });
    await all.getByRole("link", { name: "Vendors" }).click();
    await expect(page).toHaveURL(/#\/vendors$/);
    await expect(all).toBeHidden();
});

test("the profile menu drops down in front of Home", async ({ page }) => {
    await openAgave(page, "/");
    await page.getByRole("button", { name: "Profile and settings" }).click();
    const menu = page.locator(".account-menu");
    await expect(menu).toBeVisible();
    // FOR EACH spot down the middle of the menu -> the thing on top there is the menu, not a tile
    const covered = await menu.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const spots: number[] = [];
        for (let y = box.top + 4; y < Math.min(box.bottom, window.innerHeight); y += 10) {
            if (!el.contains(document.elementFromPoint(box.left + box.width / 2, y))) spots.push(Math.round(y));
        }
        return spots;
    });
    expect(covered).toEqual([]);
});

test("Call it finds a recipe", async ({ page }) => {
    await openAgave(page, "/");
    test.skip(!hasTabs(page), "Call it is only on screens with tabs");
    await page.getByRole("button", { name: /^Call it/ }).click();
    const box = page.locator(".callit-box input");
    await expect(box).toBeFocused();                // the keyboard comes up by itself
    await box.fill("margar");
    await page.locator(".callit-hit", { hasText: "Margarita" }).first().click();
    await expect(page).toHaveURL(/#\/recipes\/r-margarita$/);
});

test("a sheet fits the screen, and a tap outside closes it", async ({ page }) => {
    await openAgave(page, "/");
    if (hasTabs(page)) {
        await page.getByRole("button", { name: /^Call it/ }).click();
        await page.locator(".callit-chip.add").click();
    } else {
        await page.getByRole("button", { name: "Add or scan" }).click();
    }
    const sheet = page.getByRole("dialog", { name: "What's happening?" });
    await expect(sheet).toBeVisible();
    const box = await boxOf(sheet);
    const screen = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThan(0);               // some room above, to tap out of it
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    const gapBelow = screen.height - (box.y + box.height);
    if (hasTabs(page)) expect(Math.abs(gapBelow)).toBeLessThanOrEqual(1);      // up from the bottom, by your thumb
    else expect(Math.abs(gapBelow - box.y)).toBeLessThanOrEqual(2);            // in the middle
    await page.mouse.click(screen.width / 2, box.y / 2);
    await expect(sheet).toBeHidden();
});

// The floating tabs sit on top of the page, so the end of a list needs room to scroll clear of them
for (const path of ["/recipes", "/products", "/inventory/c-1", "/waste", "/account"]) {
    test("the tabs don't cover the end of " + path, async ({ page }) => {
        await openAgave(page, path);
        test.skip(!hasTabs(page), "no floating tabs on this screen");
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const tabsTop = (await boxOf(page.locator(".tab-capsule"))).y;
        const end = await page.locator("main.content > *").last().evaluate((el) => el.getBoundingClientRect().bottom);
        expect(end).toBeLessThanOrEqual(tabsTop);
    });
}

test("picking Dark turns it dark, and it stays after a reload", async ({ page }) => {
    await openAgave(page, "/account/appearance");
    const color = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const light = await color();
    await page.locator("main").getByText("Dark", { exact: true }).click();
    await expect.poll(color).not.toBe(light);
    const dark = await color();
    await page.reload();
    await expect(page.locator("main.content")).not.toBeEmpty();
    expect(await color()).toBe(dark);
});
