// ===== motion.ts =====
// Reads how long an animation takes from the stylesheet, so the speeds live in one place
// (the --motion- variables at the top of styles.css).

// "160ms" or ".16s" -> 160. The built stylesheet may write it either way.
//     IF it can't be read -> 0, so a pop-up closes at once and never gets stuck open
export function milliseconds(time: string): number {
    const found = /^\s*(\d*\.?\d+)(ms|s)\s*$/.exec(time);
    if (found === null) return 0;
    return Math.round(Number(found[1]) * (found[2] === "s" ? 1000 : 1));
}
