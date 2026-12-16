// ===== smooth.ts =====
// Makes changes glide instead of jump, using the phone's own page animations (View Transitions).
// It takes a picture of the screen, makes the change, and fades the new screen in over the picture.
//
//     smoothPages(router)     every page in the app, set up once in main.tsx:
//                             going deeper slides in from the right, coming back from the left,
//                             and moving sideways (tab to tab) just fades (data/motion.ts pageMove)
//     smoothly(() => ...)     a change inside a page: picking a filter, taking a line off a list
//
// How it looks and how fast is in styles.css under "Motion".
//     Reduce Motion on, or an older iPhone (before iOS 18) -> the change just happens

import { flushSync } from "react-dom";
import type { createHashRouter } from "react-router";
import { pageMove } from "./data/motion";

type Router = ReturnType<typeof createHashRouter>;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function smoothPages(router: Router) {
    const go = router.navigate.bind(router) as (to: unknown, options?: object) => Promise<void>;
    router.navigate = ((to: unknown, options?: { replace?: boolean; viewTransition?: boolean }) => {
        // Back and forward (a number) play the same animation in reverse by themselves
        if (typeof to === "number") return go(to);
        // IF it's the same page with a new filter, or a quiet redirect -> nothing to animate
        const path = typeof to === "string" ? to.split(/[?#]/)[0] : (to as { pathname?: string } | null)?.pathname ?? "";
        const moves = path !== "" && path !== router.state.location.pathname && options?.replace !== true && !calm();
        // Links send viewTransition: undefined, so it goes last or theirs would win
        return go(to, { ...options, viewTransition: options?.viewTransition ?? moves });
    }) as Router["navigate"];

    // Just before each animation: which way is this going?
    //     worked out from the last page we saw: going back, the router names the two pages the other way around
    let last = router.state.location.pathname;
    router.subscribe((state, { viewTransitionOpts }) => {
        const next = state.location.pathname;
        if (viewTransitionOpts) setMove(pageMove(last, next));
        last = next;
    });
}

export function smoothly(change: () => void) {
    if (typeof document.startViewTransition !== "function" || calm()) return change();
    setMove("across");
    const playing = document.startViewTransition(() => flushSync(change));
    // Cut short by the next one: fine, the change itself is already made
    playing.ready.catch(() => {});
    playing.finished.catch(() => {});
}

function setMove(move: string) {
    document.documentElement.dataset.move = move;
}
