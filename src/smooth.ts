// ===== smooth.ts =====
// Makes changes glide instead of jump, using the phone's own page animations (View Transitions).
// It takes a picture of the screen, makes the change, and fades the new screen in over the picture.
//
//     smoothPages(router)     every page in the app, set up once in main.tsx:
//                             going deeper slides in from the right, coming back from the left,
//                             and moving sideways (tab to tab) just fades (data/motion.ts pageMove)
//     smoothly(() => ...)     a change inside a page: picking a filter, taking a line off a list
//
//     keepTaps()              a tap while something is still gliding isn't lost (main.tsx, once)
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

// While the phone plays an animation, what's on screen is a picture, so a quick tap on Home or Back
// would land on nothing. So:
//     WHEN a finger lifts on the picture, without having moved (not a scroll)
//         finish the animation now, then press the button that's really there
//         IF the phone presses it by itself too -> only count one
export function keepTaps() {
    if (typeof document.startViewTransition !== "function") return;
    let playing: ViewTransition | null = null;
    const start = document.startViewTransition.bind(document);
    // Remember the one that's playing, whoever started it (the router starts its own)
    document.startViewTransition = ((change) => {
        const mine = start(change);
        playing = mine;
        const over = () => { if (playing === mine) playing = null; };
        mine.finished.then(over, over);
        return mine;
    }) as typeof document.startViewTransition;

    const onPicture = (e: Event) => e.target === document.documentElement;
    let down: { x: number; y: number } | null = null;
    let waiting = false;        // about to press it ourselves
    let pressedAt = -Infinity;  // when we last did

    window.addEventListener("pointerdown", (e) => { down = playing && e.isPrimary && onPicture(e) ? { x: e.clientX, y: e.clientY } : null; }, true);
    window.addEventListener("pointercancel", () => { down = null; }, true);
    window.addEventListener("pointerup", (e) => {
        const spot = down;
        down = null;
        if (!spot || Math.hypot(e.clientX - spot.x, e.clientY - spot.y) > 10) return;
        waiting = true;
        const press = () => {
            if (!waiting) return;
            waiting = false;
            pressedAt = performance.now();
            document.elementFromPoint(spot.x, spot.y)?.closest<HTMLElement>("a, button, label")?.click();
        };
        if (!playing) return void requestAnimationFrame(press);
        playing.skipTransition();
        // "finished" comes a moment before the real page can be touched again: wait one frame
        const next = () => requestAnimationFrame(press);
        playing.finished.then(next, next);
    }, true);
    window.addEventListener("click", (e) => {
        if (!e.isTrusted || onPicture(e)) return;
        if (waiting) waiting = false;
        else if (performance.now() - pressedAt < 350) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);
}

function setMove(move: string) {
    document.documentElement.dataset.move = move;
}
