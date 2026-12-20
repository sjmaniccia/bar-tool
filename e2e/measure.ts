// ===== measure.ts =====
// Looks over the page that's open and lists what's wrong with it, in plain words.
// Each problem starts with its rule, so known ones can be matched (KNOWN in pages.e2e.ts):
//     sideways    the page scrolls sideways, or something to tap is cut off at the edge
//     heading     there isn't exactly one main heading
//     tap size    something to tap is under 24 px (the accessibility minimum)      touch screens
//     zoom        a text box under 16 px, so an iPhone zooms in when it's tapped    touch screens

import type { Page } from "@playwright/test";

export async function layoutProblems(page: Page, touch: boolean): Promise<string[]> {
    return page.evaluate((touch) => {
        const problems = new Set<string>();
        const width = document.documentElement.clientWidth;
        const shown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const name = (el: Element) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName).trim().slice(0, 40);

        // A strip that scrolls sideways on its own (a wide table, a row of chips) may run past the edge
        function inScroller(el: Element): boolean {
            for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
                if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth) return true;
            }
            return false;
        }

        // Too wide: name the widest thing sticking out, so it's easy to find
        if (document.documentElement.scrollWidth > width) {
            let widest: Element | null = null;
            for (const el of document.body.querySelectorAll("*")) {
                if (el.getBoundingClientRect().right > (widest?.getBoundingClientRect().right ?? width)) widest = el;
            }
            const culprit = widest ? " (" + widest.tagName.toLowerCase() + "." + [...widest.classList].join(".") + " \"" + name(widest).slice(0, 30) + "\")" : "";
            problems.add("sideways: the page is " + document.documentElement.scrollWidth + " wide on a " + width + " screen" + culprit);
        }

        const headings = [...document.querySelectorAll("h1")].filter(shown).length;
        if (headings !== 1) problems.add("heading: " + headings + " main headings");

        for (const el of document.querySelectorAll("button, a[href], input, select, textarea, summary")) {
            const box = el.getBoundingClientRect();
            if (!shown(el) || box.width <= 1 || box.height <= 1) continue;        // hidden, or a hidden box behind a label
            if ((box.left < -1 || box.right > width + 1) && !inScroller(el)) problems.add("sideways: cut off: " + name(el));
            if (!touch) continue;

            // Links inside a sentence are as tall as the sentence, so they don't count
            const button = el.matches("button, a, summary") && getComputedStyle(el).display !== "inline";
            if (button && Math.min(box.width, box.height) < 23.5) problems.add("tap size: " + name(el) + " (" + Math.round(box.width) + "x" + Math.round(box.height) + ")");

            const typed = el.matches("select, textarea, input:not([type=checkbox], [type=radio], [type=file], [type=range], [type=color])");
            if (typed && parseFloat(getComputedStyle(el).fontSize) < 16) problems.add("zoom: " + name(el));
        }
        return [...problems];
    }, touch);
}
