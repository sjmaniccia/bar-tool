// ===== HeaderArt.tsx =====
// The pictures behind header boxes, one per section. One flat style for all of them: things standing
// on a shelf along the bottom, one tone (the box's muted color), lines cut out in the box's own color,
// the odd accent in green. The header box fades them out toward the words, the right edge and the top.
//     ArtTape         Prep         tape strips: what to make, and how many batches ("x2")
//     ArtBackBar      Products     the back bar's bottles, a pineapple and citrus in front
//     ArtDelivery     Invoices     cases on a hand truck, the invoice taped on in green
//     ArtMenuPages    Menus        a stack of menus: Cocktails in front, Brunch and Wine behind
//     ArtMortar       Ingredients  a mortar and pestle, green mint sticking out
//     ArtInventory    Inventory    the stockroom rack, a count sheet hanging off it
//     ArtRecipes      Recipes      the recipe box, one green card pulled out
//     ArtGap          Orders       the back bar with a dashed gap where a bottle goes
//     ArtTruck        Vendors      a box truck
//     ArtSpill        Waste        a broken glass, a bottle knocked over, its last drop falling
//     ArtNumbers      Numbers      a week of sales as bars, a trend line over them
//     ArtSales        Sales        the ticket rail over finished drinks, dollar signs rising
//     ArtFaces        Team         everyone's initials in circles
//     ArtEventDay     Events       the next event's date page, tickets, an Admit One in front
//     ArtFlashCards   Training     a stack of books, a graduation cap on top
//     ArtGears        Settings     gears that really mesh, turning slowly together
// The ones that use the location's data (Prep, Team, Events) are wrapped in SectionArt.tsx.

import { useId } from "react";
import { t } from "../language";

const fit = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

// Prep: masking-tape labels tumbling down the box, big and small, each with what to make
// and how many batches ("x2"). Today's prep list first, then a varied set of examples so a short
// list never reads as the same two things over and over.
const PREP_EXAMPLES = [
    { name: "Honey syrup", batches: 2 }, { name: "Orgeat", batches: 1 }, { name: "Grapefruit", batches: 3 },
    { name: "Ginger syrup", batches: 2 }, { name: "Pickled onion", batches: 1 }, { name: "Cold brew", batches: 4 },
    { name: "Grenadine", batches: 1 }, { name: "Salsa verde", batches: 2 }, { name: "Demerara", batches: 2 },
    { name: "Lemon juice", batches: 3 }, { name: "Oleo", batches: 1 }, { name: "Falernum", batches: 1 }
];

export function ArtTape({ items }: { items: { name: string; batches: number }[] }) {
    // IF today's list has fewer than 8 different things, fill in with examples it doesn't have
    const clean = (t: string) => t.replace(/\s*\(Example\)$/, "").toLowerCase();
    const have = new Set(items.map((item) => clean(item.name)));
    const extra = PREP_EXAMPLES.filter((item) => !have.has(item.name.toLowerCase()));
    const base = [...items, ...extra].slice(0, Math.max(items.length, 12));
    // Where each strip lands: across the right of the box, top to bottom, a few running off the edges
    const SPOTS = [
        { x: 112, y: -6, k: 0.62, turn: -9 }, { x: 186, y: 8, k: 0.8, turn: 7 },
        { x: 64, y: 22, k: 0.95, turn: -4 }, { x: 150, y: 44, k: 0.55, turn: 14 },
        { x: 206, y: 58, k: 0.7, turn: -12 }, { x: 96, y: 72, k: 1.1, turn: 3 },
        { x: 40, y: 104, k: 0.6, turn: -15 }, { x: 166, y: 102, k: 0.85, turn: -6 },
        { x: 120, y: 132, k: 0.7, turn: 10 }, { x: 214, y: 136, k: 0.95, turn: 4 },
        { x: 52, y: 150, k: 0.9, turn: -3 }, { x: 160, y: 160, k: 0.58, turn: -10 }
    ];
    const strip = (w: number) => "M0 3 L4 0 L7 4 L10 0 L" + (w - 10) + " 1 L" + (w - 6) + " 0 L" + (w - 3) + " 4 L" + w + " 1 L" + (w - 2) + " 10 L" + w + " 18 L" + (w - 4) + " 30 L" + (w - 9) + " 34 L12 33 L8 34 L4 30 L0 34 L2 20 L0 12 z";
    return (
        <svg className="art art-tape" viewBox="0 0 280 175" aria-hidden="true">
            {SPOTS.map((spot, i) => {
                const item = base[i % base.length];
                const label = fit(item.name.replace(/\s*\(Example\)$/, ""), 12);
                const w = 46 + label.length * 9.5;
                return (
                    <g key={i} transform={"translate(" + (spot.x - w * spot.k / 2) + " " + spot.y + ") rotate(" + spot.turn + ") scale(" + spot.k + ")"}>
                        <path className="art-tape-strip" d={strip(w)} />
                        <text className="art-tape-text" x="10" y="24">{label}</text>
                        <text className="art-tape-count" x={w - 8} y="24" textAnchor="end">{"x" + Math.max(1, item.batches)}</text>
                    </g>
                );
            })}
        </svg>
    );
}

// Training: a stack of books on the shelf, a graduation cap on top, its tassel hanging off the side
export function ArtFlashCards() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(200 160) scale(1.32) translate(-200 -160)">
                {/* one more book standing on the shelf, leaning on the stack */}
                <g transform="translate(147 160) rotate(6)">
                    <path d="M-15 -66a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v66h-15z" />
                    <path className="art-front-crease" d="M-12 -56h9 M-12 -12h9" />
                </g>
                {/* the books, biggest at the bottom, each a little off from the one under it */}
                <path d="M148 142a2 2 0 0 1 2-2h98a2 2 0 0 1 2 2v18h-102z" />
                <path className="art-front-crease" d="M160 140v20 M238 145h8 M238 150h8 M238 155h8" />
                <path d="M158 124a2 2 0 0 1 2-2h82a2 2 0 0 1 2 2v16h-86z" />
                <path className="art-front-crease" d="M232 122v18 M164 127h6 M164 131h6 M164 135h6" />
                <path d="M152 108a2 2 0 0 1 2-2h88a2 2 0 0 1 2 2v14h-92z" />
                <path className="art-front-crease" d="M164 106v16 M234 110h6 M234 114h6 M234 118h6" />
                {/* the cap: band, then the board, then the tassel */}
                <path d="M182 106v-12q20 7 40 0v12z" />
                <path d="M156 88l46-15 46 15-46 15z" />
                <path className="art-front-line" d="M202 88l34 6v16" />
                <path d="M233 108h6l2 12h-10z" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Events: a tear-off date page for the next event, the day cut out of it, two tickets tucked
// behind, and an "Admit one" ticket lying across the front
export function ArtEventDay({ next }: { next: { name: string; month: string; day: string }; others: string[] }) {
    const ticket = "M0 4a4 4 0 0 1 4-4H84a6 6 0 0 0 12 0H108a4 4 0 0 1 4 4V40a4 4 0 0 1-4 4H96a6 6 0 0 0-12 0H4a4 4 0 0 1-4-4z";
    // The front one: a half-circle bitten out of each end
    const admit = "M4 0H136a4 4 0 0 1 4 4V18a8 8 0 0 0 0 16V48a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V34a8 8 0 0 0 0-16V4a4 4 0 0 1 4-4z";
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                <g transform="translate(108 40) rotate(-14)">
                    <path d={ticket} />
                    <path className="art-front-crease" d="M90 7v30 M12 16h44 M12 26h30" />
                </g>
                <g transform="translate(116 90) rotate(9) scale(0.72)">
                    <path d={ticket} />
                    <path className="art-front-crease" d="M90 7v30 M12 16h44 M12 26h30" />
                </g>
                <g transform="translate(222 58) rotate(13)">
                    <path d={ticket} />
                    <path className="art-front-crease" d="M90 7v30 M12 16h44 M12 26h30" />
                </g>
                <g transform="translate(160 16) rotate(4)">
                    <path d="M0 8a8 8 0 0 1 8-8h80a8 8 0 0 1 8 8v100a8 8 0 0 1-8 8h-80a8 8 0 0 1-8-8z" />
                    <path className="art-front-crease" d="M0 28h96" />
                    <circle className="art-cut" cx="26" cy="9" r="3.5" />
                    <circle className="art-cut" cx="70" cy="9" r="3.5" />
                    <text className="art-cut art-cut-month" x="48" y="23" textAnchor="middle">{next.month}</text>
                    <text className="art-cut art-cut-day" x="48" y="84" textAnchor="middle">{next.day}</text>
                    <path className="art-front-crease" d="M30 100h36" />
                </g>
                <g transform="translate(128 126) rotate(-5) scale(0.82)">
                    <path d={admit} />
                    <path className="art-front-crease art-perf" d="M114 6v40" />
                    <path className="art-front-crease" d="M14 8h92v36h-92z" />
                    <text className="art-cut art-cut-admit" x="60" y="31" textAnchor="middle">{t("ADMIT ONE")}</text>
                </g>
            </g>
        </svg>
    );
}


// Team: everyone's initials, cut out of flat circles, all one size, clustered on the right
// clear of the words. Shows up to five; more than that and the fifth says how many more.
export function ArtFaces({ names }: { names: string[] }) {
    const all = names.length > 0 ? names : ["Sam Rivera", "Jess Park", "Ana Cruz", "Leo Hart"];
    const SPOTS = [[214, 62], [160, 50], [244, 122], [272, 56], [196, 6]];
    const initials = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
    const R = 30;
    return (
        <svg className="art art-spike art-team" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                {SPOTS.slice(0, Math.min(all.length, SPOTS.length)).map(([cx, cy], i) => {
                    const label = i === SPOTS.length - 1 && all.length > SPOTS.length ? "+" + (all.length - i) : initials(all[i]);
                    return (
                        <g key={i}>
                            <circle cx={cx} cy={cy} r={R} />
                            <text className="art-cut art-cut-initials" x={cx} y={cy + 9} textAnchor="middle">{label}</text>
                        </g>
                    );
                })}
            </g>
        </svg>
    );
}

// Settings: gears that really mesh. All the same tooth size, each one's center exactly the sum of
// the two pitch radii from its neighbor's, its teeth set into the neighbor's gaps, and each turning
// the opposite way at the speed its tooth count says. Still with Reduce Motion.
interface Gear { teeth: number; x: number; y: number; turn: number; spin: number }
const MODULE = 4;                                         // pitch diameter per tooth: same for all, so they mesh
const pitch = (teeth: number) => (MODULE * teeth) / 2;

// Lay the gears out: each new one sits against the one before it, in a given direction
function train(first: { teeth: number; x: number; y: number }, next: { teeth: number; angle: number }[]): Gear[] {
    const gears: Gear[] = [{ ...first, turn: 0, spin: 1 }];
    for (const n of next) {
        const prev = gears[gears.length - 1];
        const dist = pitch(prev.teeth) + pitch(n.teeth);
        const a = (n.angle * Math.PI) / 180;
        const x = prev.x + Math.cos(a) * dist;
        const y = prev.y + Math.sin(a) * dist;
        // Turn it so a gap faces the neighbor's tooth along the line between centers
        const turn = -(prev.teeth / n.teeth) * (prev.turn - n.angle) + n.angle + 180 + 180 / n.teeth;
        gears.push({ teeth: n.teeth, x, y, turn, spin: -prev.spin * (prev.teeth / n.teeth) });
    }
    return gears;
}

// A gear's outline: teeth as little trapezoids around the pitch circle, an axle hole, spokes cut out
export function gearPath(teeth: number): string {
    const rp = pitch(teeth);
    const ra = rp + MODULE * 0.9;      // tooth tips
    const rr = rp - MODULE * 1.1;      // between teeth
    const pts: string[] = [];
    for (let i = 0; i < teeth; i++) {
        const t = (i / teeth) * Math.PI * 2;
        const w = Math.PI / teeth;
        for (const [r, a] of [[rr, t - w * 0.62], [ra, t - w * 0.3], [ra, t + w * 0.3], [rr, t + w * 0.62]] as [number, number][]) {
            pts.push((Math.cos(a) * r).toFixed(2) + " " + (Math.sin(a) * r).toFixed(2));
        }
    }
    const hub = rp * 0.28;
    const ring = rr - 4;
    let holes = "";
    if (teeth >= 14) {
        // four windows between the hub and the rim
        for (let k = 0; k < 4; k++) {
            const a0 = (k / 4) * Math.PI * 2 + 0.22;
            const a1 = a0 + Math.PI / 2 - 0.44;
            const r0 = hub + 5;
            holes += " M" + (Math.cos(a0) * r0).toFixed(2) + " " + (Math.sin(a0) * r0).toFixed(2) +
                " L" + (Math.cos(a0) * ring).toFixed(2) + " " + (Math.sin(a0) * ring).toFixed(2) +
                " A" + ring.toFixed(2) + " " + ring.toFixed(2) + " 0 0 1 " + (Math.cos(a1) * ring).toFixed(2) + " " + (Math.sin(a1) * ring).toFixed(2) +
                " L" + (Math.cos(a1) * r0).toFixed(2) + " " + (Math.sin(a1) * r0).toFixed(2) +
                " A" + r0.toFixed(2) + " " + r0.toFixed(2) + " 0 0 0 " + (Math.cos(a0) * r0).toFixed(2) + " " + (Math.sin(a0) * r0).toFixed(2) + " Z";
        }
    }
    const axle = Math.max(3, hub * 0.45);
    return "M" + pts.join(" L") + " Z" + holes + " M" + axle + " 0 A" + axle + " " + axle + " 0 1 0 " + -axle + " 0 A" + axle + " " + axle + " 0 1 0 " + axle + " 0 Z";
}

export const GEARS = train({ teeth: 16, x: 150, y: 40 }, [
    { teeth: 22, angle: 15 },      // the big one, right of it
    { teeth: 12, angle: 80 },      // down below the big one, past the end of the words
    { teeth: 10, angle: -20 }      // and a small one running off the right edge
]);

export function ArtGears() {
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const SECONDS = 26;            // one turn of the big gear
    return (
        <svg className="art art-gears" viewBox="0 0 280 175" aria-hidden="true">
            {GEARS.map((g, i) => (
                <g key={i} transform={"translate(" + g.x.toFixed(2) + " " + g.y.toFixed(2) + ")"}>
                    <g transform={"rotate(" + g.turn.toFixed(2) + ")"}>
                        <path className={"art-gear g" + (i % 3)} d={gearPath(g.teeth)} fillRule="evenodd">
                            {!still && (
                                <animateTransform attributeName="transform" type="rotate" from="0" to={g.spin > 0 ? "360" : "-360"}
                                    dur={(SECONDS / Math.abs(g.spin)).toFixed(3) + "s"} repeatCount="indefinite" />
                            )}
                        </path>
                    </g>
                </g>
            ))}
        </svg>
    );
}

// Products: the back bar. Four bottles of different shapes on a shelf, a bitters bottle in front, and
// to their right, grouped together on the shelf: a pineapple for height, an orange, a lemon, a lime and a cut one.
export function ArtBackBar() {
    const id = "bb" + useId().replace(/:/g, "");
    const BOTTLES = [
        { d: "M8 0h8v14l6 10v62H2V24l6-10z", h: 1, left: 2, right: 22 },                      // a tall gin bottle
        { d: "M9 0h6v20c6 2 9 8 9 14v52H0V34c0-6 3-12 9-14z", h: 0.9, left: 0, right: 24 },   // round shoulders
        { d: "M8 0h8v22l4 6v58H4V28l4-6z", h: 0.82, left: 4, right: 20 },                     // whiskey, square
        { d: "M10 0h4v30c5 4 8 9 8 16v40H2V46c0-7 3-12 8-16z", h: 1.05, left: 2, right: 22 }  // long neck
    ];
    // Side by side with the same gap between each, measured from each bottle's real edges
    const GAP = 7;
    const placed = BOTTLES.reduce<{ x: number; at: number[] }>((acc, b) => {
        const k = b.h * 1.55;
        return { x: acc.x + (b.right - b.left) * k + GAP, at: [...acc.at, acc.x - b.left * k] };
    }, { x: 60, at: [] }).at;
    const spokes = (cx: number, cy: number, r: number) => Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return "M" + cx + " " + cy + "L" + (cx + Math.cos(a) * r).toFixed(1) + " " + (cy + Math.sin(a) * r).toFixed(1);
    }).join(" ");
    return (
        <svg className="art art-backbar" viewBox="0 0 280 175" aria-hidden="true">
            {BOTTLES.map((b, i) => {
                const k = b.h * 1.55;
                return (
                    <g key={i} transform={"translate(" + placed[i].toFixed(1) + " " + (160 - 86 * k) + ") scale(" + k + ")"}>
                        <path className="art-bottles-bottle" d={b.d} />
                    </g>
                );
            })}
            {/* a bitters bottle in front of the bottles: round shoulders, a short neck, the dasher cap */}
            <g className="art-front" transform="translate(126 118)">
                <path d="M7 0h8v6H7z" />
                <path d="M8.5 6h5v6c5 1 8 5 8 10v20H0V22c0-5 3-9 8.5-10z" />
            </g>
            {/* the fruit, together, everything resting on the shelf (y = 160): a pineapple at the back for
                height, an orange, a lemon, then limes in front, one cut */}
            <g className="art-fruit-group" transform="translate(0 3)">
            <clipPath id={id + "pine"}><ellipse cx="256" cy="133" rx="18" ry="27" /></clipPath>
            <path className="art-pine-crown" transform="translate(-5 0)" d="M256 108c-2-14-8-24-16-30 9 2 14 8 16 14 1-12 5-22 12-28-2 10-3 20-2 30 4-9 10-15 18-17-7 8-12 18-14 31z" />
            <ellipse className="art-pine" cx="256" cy="133" rx="18" ry="27" />
            <path className="art-pine-hatch" clipPath={"url(#" + id + "pine)"}
                d="M226 112l60 48 M226 124l60 48 M226 100l60 48 M226 88l60 48 M226 136l60 48 M286 112l-60 48 M286 124l-60 48 M286 100l-60 48 M286 88l-60 48 M286 136l-60 48" />
            <circle className="art-orange" cx="216" cy="139" r="21" />
            <path className="art-orange-leaf" d="M216 118c3-8 11-11 17-9-3 7-10 10-17 9z" />
            <ellipse className="art-lemon" cx="242" cy="147" rx="18" ry="13" />
            <path className="art-lemon" d="M259 144l6-2-1 6z" />
            <circle className="art-lime-rind" cx="190" cy="148" r="12" />
            <circle className="art-lime-rind" cx="210" cy="149" r="14" />
            <circle className="art-lime-flesh" cx="210" cy="149" r="11" />
            <path className="art-lime-spokes" d={spokes(210, 149, 10)} />
            </g>
            {/* the shelf last, over the bottoms of the bottles and fruit, so everything sits on it */}
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Invoices: a delivery on a hand truck. The big case and an open one with bottles standing in it,
// the invoice taped to the big one, a small case waiting on the shelf.
// Every closed case gets the same lid: a band across the top, a seam down the middle.
function caseAt(x: number, top: number, w: number) {
    // RETURN the body, then the lid band and seam as a crease
    const body = `M${x} ${top}h${w}v${160 - top}h${-w}z`;
    const lid = `M${x} ${top + 8}h${w} M${x + w / 2} ${top}v8`;
    return { body, lid };
}

export function ArtDelivery() {
    const left = caseAt(122, 126, 38);
    const big = caseAt(162, 98, 70);
    return (
        <svg className="art art-spike" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(200 160) scale(1.32) translate(-200 -160)">
                {/* the hand truck's rail, behind the cases, running up past the top of the box */}
                <path className="art-dark" d="M231 20h6v136h-6z" />
                {/* the small case, waiting on the shelf */}
                <path d={left.body} />
                <path className="art-front-crease" d={left.lid} />
                {/* on the truck, up by the nose plate's height: the big case, the open one on top */}
                <g transform="translate(0 -4)">
                    <path d={big.body} />
                    <path className="art-front-crease" d={big.lid} />
                    <path d="M182 74v-8q0-4 3-6v-8h4v8q3 2 3 6v8z M192 74v-10q0-4 3-6v-10h4v10q3 2 3 6v10z M202 74v-6q0-4 3-6v-6h4v6q3 2 3 6v6z" />
                    <path d="M168 72h52v26h-52z" />
                    <path d="M168 72l-14-12 10-3 14 15z M220 72l14-12-10-3-14 15z" />
                    {/* the invoice, taped to the big case, in the accent green */}
                    <path className="art-accent" d="M174 116l28 1.5-1.5 28-28-1.5z" />
                    <path className="art-front-crease" d="M178 124l20 1 M177.6 131l20 1 M177.2 138l13 0.7" />
                </g>
                {/* the nose plate flat on the shelf, shorter than the case on it; the wheel on the shelf too */}
                <path className="art-dark" d="M176 156h60v4h-60z" />
                <circle cx="236" cy="152" r="8" />
                <circle className="art-cut" cx="236" cy="152" r="2.5" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}


// Menus: a stack of menu pages standing on the shelf, fanned a little; the front one shows its list
export function ArtMenuPages() {
    // [turn around the bottom middle, sideways shift]
    const BACK: [number, number][] = [[-13, -22], [11, 26], [-4, 4]];
    const sheet = "M-36 -104a3 3 0 0 1 3-3h66a3 3 0 0 1 3 3v104h-72z";
    const list = "M-22 -70h30 M18 -70h6 M-22 -58h24 M18 -58h6 M-22 -46h32 M18 -46h6 M-22 -30h26 M18 -30h6 M-22 -18h20 M18 -18h6";
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                {BACK.map(([turn, dx], i) => (
                    <g key={i} transform={"translate(" + (198 + dx) + " 160) rotate(" + turn + ")"}>
                        <path d={sheet} />
                        {/* the left one is brunch, the right one wine; the front menu hides the rest */}
                        {i === 0 && <text className="art-cut art-cut-name" x="-30" y="-84">Brunch</text>}
                        {i === 1 && <text className="art-cut art-cut-name" x="30" y="-84" textAnchor="end">{t("Wine")}</text>}
                    </g>
                ))}
                <g transform="translate(196 160) rotate(2)">
                    <path d={sheet} />
                    <text className="art-cut art-cut-name" x="0" y="-84" textAnchor="middle">{t("Cocktails")}</text>
                    <path className="art-front-crease" d={list} />
                </g>
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Ingredients: a mortar and pestle, mint sticking out of the bowl
export function ArtMortar() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(200 160) scale(1.2) translate(-200 -160)">
                {/* the mint, then the pestle leaning in, then the bowl in front */}
                <path className="art-accent" d="M180 106q-14-18-2-34q12 14 2 34z M188 104q2-22 20-28q2 18-20 28z" />
                <path className="art-front-crease" d="M180 104q-4-14-2-28 M189 102q8-12 18-24" />
                <path d="M210 108l26-46a5 5 0 0 1 9 4l-22 46z" />
                <path className="art-dark" d="M158 104h80v8h-80z" />
                <path d="M160 112h76q-4 32-30 38h-16q-26-6-30-38z" />
                <path d="M184 150h28v10h-28z" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}


// Orders: the back bar with a gap in it. Bottles standing, and a dashed outline where the
// one you need to order goes.
export function ArtGap() {
    const bottle = (x: number, h: number) => {
        // A bottle: body, shoulder, neck, standing on the shelf at x, h tall
        const top = 160 - h;
        return "M" + x + " 160V" + (top + 44) + "q0-14 12-20V" + top + "h10v" + 24 + "q12 6 12 20V160z";
    };
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                <path d={bottle(116, 108)} />
                <path d={bottle(154, 124)} />
                <path className="art-front-line art-gap" d={bottle(192, 116)} />
                <path d={bottle(230, 100)} />
                <path className="art-front-crease" d="M120 112h26 M158 96h26 M234 120h26" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Vendors: a box truck, side on, the shelf as the road
export function ArtTruck() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(200 160) scale(1.1) translate(-200 -160)">
                <path d="M132 64a4 4 0 0 1 4-4h78v86h-82z" />
                <path className="art-front-crease" d="M174 64v78 M144 72h20" />
                <path d="M216 86h22q8 0 12 10l8 20v30h-42z" />
                <path className="art-cut" d="M224 94h14q4 0 6 6l4 12h-24z" />
                <path d="M126 146h136v6h-136z" />
                <circle cx="160" cy="152" r="13" />
                <circle cx="236" cy="152" r="13" />
                <circle className="art-cut" cx="160" cy="152" r="4" />
                <circle className="art-cut" cx="236" cy="152" r="4" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Waste: a broken wine glass, and a bottle knocked over on its side, its last drop falling
export function ArtSpill() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(196 160) scale(1.25) translate(-196 -160)">
                {/* the broken wine glass: foot, stem, and what's left of the bowl */}
                <path d="M146 160q10-5 20 0z M154.5 157v-30h3v30z" />
                <path d="M140 102q16 2 32 0q-2 22-16 26q-14-4-16-26l6 8 5-10 6 9 5-8 6 7z" />
                {/* the bottle on its side, neck to the left */}
                <path d="M276 160v-34h-46q-12 0-18 10h-14v14h14q6 10 18 10z" />
                <path className="art-front-crease" d="M262 128v30" />
                {/* the last of the wine: a drop hanging off the lip, one falling below it */}
                <path className="art-wine" d="M197 147a2.6 2.6 0 0 0 0 5.2a2.6 2.6 0 0 0 0-5.2z" />
                <path className="art-wine" d="M196 153q3.2 4.4 0 6.6q-3.2-2.2 0-6.6z" />
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Numbers: a week of sales as a bar chart.
// Monday to Sunday, 0 to 100: slow early, busy at the weekend
const WEEK = [34, 30, 42, 50, 78, 96, 64];

// A bar for each day, a trend line with dots running over their tops, a dotted grid behind
export function ArtNumbers() {
    const x = (i: number) => 116 + i * 22;
    const y = (v: number) => 156 - v * 1.1;
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-chart">
                <path className="art-front-line art-grid" d="M100 46H280 M100 78H280 M100 110H280 M100 142H280" />
                {WEEK.map((v, i) => (
                    <path key={i} d={"M" + (x(i) - 8) + " " + (y(v) + 3) + "a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3V160h-16z"} />
                ))}
                <path className="art-front-line" d={"M" + WEEK.map((v, i) => x(i) + " " + (y(v) - 12)).join("L")} />
                {WEEK.map((v, i) => <circle key={i} className="art-dot" cx={x(i)} cy={y(v) - 12} r="3.2" />)}
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Sales: the ticket rail during a rush. Orders hanging off the rail, the drinks for them lined up
// on the shelf below, dollar signs rising out of the drinks like carbonation.
// Each ticket: [left, length, lines on it]
const TICKETS: [number, number, number][] = [[112, 48, 3], [146, 64, 5], [184, 40, 2], [218, 56, 4], [252, 44, 3]];
// Each bubble: [x, y, size], smaller and fainter as they rise
const BUBBLES: [number, number, number][] = [
    [141, 112, 13], [146, 96, 10], [138, 84, 8],
    [181, 118, 12], [186, 104, 9],
    [216, 98, 13], [221, 86, 10],
    [252, 106, 12], [258, 90, 9]
];

export function ArtSales() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                <path className="art-dark" d="M96 10h184v6h-184z" />
                {TICKETS.map(([x, len, lines], i) => (
                    <g key={i} transform={"rotate(" + (i % 2 ? 2 : -2) + " " + (x + 13) + " 16)"}>
                        <path d={"M" + x + " 14h26v" + len + "l-4.3 3-4.3-3-4.3 3-4.3-3-4.3 3-4.3-3z"} />
                        <path className="art-front-crease" d={Array.from({ length: lines }, (_, j) => "M" + (x + 4) + " " + (24 + j * 8) + "h" + (j % 3 === 2 ? 10 : 18)).join(" ")} />
                    </g>
                ))}
                {/* the drinks: a coupe, a rocks glass, a highball, a martini */}
                <path d="M126 122h30q-2 15-15 17q-13-2-15-17z M139.5 138h3v19h-3z M131 160q10-6 20 0z" />
                <path d="M166 126h30l-3 34h-24z" />
                <path className="art-front-crease" d="M172 138h14v14h-14z" />
                <path d="M204 104h24l-2 56h-20z" />
                <path className="art-front-line" d="M220 106l6-18" />
                <path d="M234 116h36l-18 22z M250.5 136h3v21h-3z M242 160q10-6 20 0z" />
                {BUBBLES.map(([x, y, size], i) => (
                    <text key={i} className="art-money" x={x} y={y} textAnchor="middle" style={{ fontSize: size + "px", opacity: 0.35 + size / 28 }}>$</text>
                ))}
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Inventory: the stockroom rack. Uprights, bottles on the top shelf, cases on the bottom,
// and a count sheet hanging off the left upright, three lines ticked and one to go.
export function ArtInventory() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front">
                {/* the uprights, the bottles and their shelf, the cases and theirs */}
                <path className="art-dark" d="M118 30h5v130h-5z M262 30h5v130h-5z" />
                <path d="M132 86V58q0-8 6-12V32h6v14q6 4 6 12v28z M156 86V52q0-8 6-12V24h6v16q6 4 6 12v34z M180 86V62q0-8 6-12V40h6v10q6 4 6 12v24z M204 86V56q0-8 6-12V30h6v14q6 4 6 12v30z M228 86V60q0-8 6-12V36h6v12q6 4 6 12v26z" />
                <path className="art-dark" d="M116 86h154v6h-154z" />
                <path d="M130 118h44v36h-44z M176 124h40v30h-40z M218 110h42v44h-42z" />
                <path className="art-front-crease" d="M130 126h44 M152 118v8 M176 132h40 M196 124v8 M218 118h42 M239 110v8" />
                <path className="art-dark" d="M116 154h154v6h-154z" />
                {/* the count sheet: its clip, the page, three lines ticked, one to go */}
                <g transform="translate(90 98) rotate(-3)">
                    <path className="art-dark" d="M16 0h10v6h-10z" />
                    <path d="M0 4h42v58h-42z" />
                    <path className="art-front-crease" d="M6 14l3 3 5-6 M18 14h18 M6 26l3 3 5-6 M18 26h18 M6 38l3 3 5-6 M18 38h14 M8 48h6v6h-6z M18 51h18" />
                </g>
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}

// Recipes: the recipe box. a file box of index cards with the lid standing open behind them, tabs
// sticking up, one card pulled out and leaning against the front with its build showing
export function ArtRecipes() {
    return (
        <svg className="art" viewBox="0 0 280 175" aria-hidden="true">
            <g className="art-front art-stack" transform="translate(196 160) scale(1.2) translate(-196 -160)">
                {/* the lid, open and standing up behind the cards */}
                <path className="art-dark" d="M150 64h96v46h-96z" />
                {/* the cards, their tabs at different spots */}
                <path d="M158 88h80v24h-80z" />
                <path d="M166 80h18v10h-18z M200 76h18v14h-18z M224 82h14v8h-14z" />
                <path className="art-front-crease" d="M158 96h80 M158 104h80" />
                {/* the box front */}
                <path d="M152 108h92v52h-92z" />
                <path className="art-front-crease" d="M188 126h20" />
                {/* the card pulled out, leaning on the box, in the accent */}
                <g transform="translate(116 160) rotate(-12)">
                    <path className="art-accent" d="M0 0v-52h62v52z" />
                    <text className="art-cut art-cut-card" x="6" y="-38">Gimlet</text>
                    <path className="art-front-crease" d="M6 -31h50 M6 -23h28 M46 -23h10 M6 -15h24 M46 -15h10 M6 -7h30 M48 -7h8" />
                </g>
            </g>
            <rect className="art-bottles-shelf solid" x="0" y="160" width="280" height="6" rx="2" />
        </svg>
    );
}
