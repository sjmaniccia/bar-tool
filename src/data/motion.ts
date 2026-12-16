// ===== motion.ts =====
// The thinking behind how things move (the moving itself is in styles.css and smooth.ts):
//     milliseconds   how long an animation takes, read from the stylesheet so the speeds live
//                    in one place (the --motion- variables at the top of styles.css)
//     pageMove       which way a page change should slide

// "160ms" or ".16s" -> 160. The built stylesheet may write it either way.
//     IF it can't be read -> 0, so a pop-up closes at once and never gets stuck open
export function milliseconds(time: string): number {
    const found = /^\s*(\d*\.?\d+)(ms|s)\s*$/.exec(time);
    if (found === null) return 0;
    return Math.round(Number(found[1]) * (found[2] === "s" ? 1000 : 1));
}

// Which way a page change goes, from how deep each page is:
//     "in"      deeper: Home -> Recipes -> a recipe
//     "out"     back up
//     "across"  the same level: tab to tab, recipe to recipe
export function pageMove(from: string, to: string): "in" | "out" | "across" {
    const change = depthOf(to) - depthOf(from);
    return change > 0 ? "in" : change < 0 ? "out" : "across";
}

// Home is 0, what the tabs open is 1, a list is 2, one thing on it is 3...
const TAB_PAGES = ["/tonight", "/training", "/team", "/account"];

function depthOf(path: string): number {
    const parts = path.split("/").filter(Boolean);
    if (parts.length === 0) return 0;
    if (parts[0] === "hub" || TAB_PAGES.includes("/" + parts.join("/"))) return 1;
    return parts.length + 1;
}
