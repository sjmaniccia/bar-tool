// ===== BoldIcon.tsx =====
// Agave's bold icons: solid shapes with holes cut out (or thick round strokes), few parts,
// nothing thinner than a pencil line at phone size. Solid icons are quicker to recognize, and
// these carry the brand's weight: the tabs, Invite, Scan and the search button use them.
//
//     <BoldIcon name="home" />            24px, the text color
//     <BoldIcon name="scan" size={22} />  the camera with a plus (a gap cut around the plus)
//
// Every path is drawn on a 24 × 24 grid. Each string in a shape is one <path>; holes inside a
// path are cut with even-odd filling.

import { useId } from "react";

export type BoldName = "home" | "recipes" | "stock" | "numbers" | "team" | "training" | "tonight" | "invite" | "search" | "scan";

const SHAPES: Record<Exclude<BoldName, "search" | "scan">, string[]> = {
    home: ["M2.8 10.3L12 2.6l9.2 7.7V20a1.5 1.5 0 0 1-1.5 1.5H15v-6.5H9v6.5H4.3A1.5 1.5 0 0 1 2.8 20z"],
    recipes: ["M3.5 3.5h17L12 13z M10.7 12h2.6v7h3.2v2.5h-9V19h3.2z"],
    stock: ["M9.3 1.5h5.4v4.2l2.8 3.9V21a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 21V9.6l2.8-3.9z M9 12h6v4.5H9z"],
    numbers: [
        "M4.2 11h2.6A1.2 1.2 0 0 1 8 12.2V20a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 20v-7.8A1.2 1.2 0 0 1 4.2 11z",
        "M10.7 3h2.6a1.2 1.2 0 0 1 1.2 1.2V20a1.2 1.2 0 0 1-1.2 1.2h-2.6A1.2 1.2 0 0 1 9.5 20V4.2A1.2 1.2 0 0 1 10.7 3z",
        "M17.2 14h2.6a1.2 1.2 0 0 1 1.2 1.2V20a1.2 1.2 0 0 1-1.2 1.2h-2.6A1.2 1.2 0 0 1 16 20v-4.8a1.2 1.2 0 0 1 1.2-1.2z"
    ],
    team: [
        "M9 2.5a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M1.5 20.5c0-4.1 3.4-7.5 7.5-7.5s7.5 3.4 7.5 7.5v1h-15z",
        "M17.5 4a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 1 1 0-6.4z M17.8 13c2.7.3 4.7 2.6 4.7 5.4v2.6h-4.4v-.5c0-2.9-1-5.5-2.7-7.3.7-.1 1.5-.2 2.4-.2z"
    ],
    training: ["M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4z M7 8.5h10V11H7z M7 13.5h6V16H7z"],
    tonight: [
        "M4.5 5h15A1.5 1.5 0 0 1 21 6.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-13A1.5 1.5 0 0 1 4.5 5z M5.5 10.5h13v8h-13z",
        "M7 2.5h2.6v4H7z M14.4 2.5H17v4h-2.6z",
        "M7.5 13h3.5v3.5H7.5z"
    ],
    invite: ["M9 3a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M1.5 20.5c0-4.1 3.4-7.5 7.5-7.5s7.5 3.4 7.5 7.5v.5h-15z M18.2 7.5h2.3v2.8h2.8v2.3h-2.8v2.8h-2.3v-2.8h-2.8v-2.3h2.8z"]
};

// The camera, and the plus on its top right corner (9 wide, 3 thick)
const CAMERA = "M1.5 10a2.5 2.5 0 0 1 2.5-2.5h2.8L8.5 5h6l1.7 2.5H19A2.5 2.5 0 0 1 21.5 10v9A2.5 2.5 0 0 1 19 21.5H4A2.5 2.5 0 0 1 1.5 19z M11.5 10.3a4 4 0 1 0 0 8a4 4 0 1 0 0-8z";
const PLUS = "M17.5 0.5h3v3h3v3h-3v3h-3v-3h-3v-3h3z";

export default function BoldIcon({ name, size = 24 }: { name: BoldName; size?: number }) {
    const id = "cut" + useId().replace(/:/g, "");
    if (name === "search") {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
                <path d="M10.5 3.5a7 7 0 1 1 0 14a7 7 0 1 1 0-14 M16 16l4.5 4.5" />
            </svg>
        );
    }
    if (name === "scan") {
        // A round gap cut out of the camera around the plus, so the two read apart when small
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
                <defs>
                    <mask id={id}>
                        <rect width="24" height="24" fill="#fff" />
                        <circle cx="19" cy="5" r="6" fill="#000" />
                    </mask>
                </defs>
                <path d={CAMERA} fill="currentColor" fillRule="evenodd" mask={"url(#" + id + ")"} />
                <path d={PLUS} fill="currentColor" />
            </svg>
        );
    }
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {SHAPES[name].map((d, i) => <path key={i} d={d} fillRule="evenodd" />)}
        </svg>
    );
}
