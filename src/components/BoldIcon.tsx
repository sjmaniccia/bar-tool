// ===== BoldIcon.tsx =====
// Agave's bold icons: solid shapes with holes cut out (or thick round strokes), few parts,
// nothing thinner than a pencil line at phone size. Solid icons are quicker to recognize, and
// these carry the brand's weight: the tabs, Invite, Scan and the search button use them.
//
//     <BoldIcon name="home" />            24px, the text color
//     <BoldIcon name="scan" size={22} />  lines of writing inside a frame
//
// Every path is drawn on a 24 × 24 grid. Each string in a shape is one <path>; holes inside a
// path are cut with even-odd filling.

export type BoldName = "home" | "recipes" | "stock" | "numbers" | "team" | "training" | "tonight" | "invite" | "menus" | "add" | "search" | "scan"
    | "events" | "prep" | "inventory" | "orders" | "invoices" | "sales" | "mix" | "cards" | "quiz" | "selling";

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
    menus: ["M6.5 2h11A1.5 1.5 0 0 1 19 3.5v17a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.5v-17A1.5 1.5 0 0 1 6.5 2z M8 6h8v2.4H8z M8 10.8h8v2.4H8z M8 15.6h5V18H8z"],
    add: ["M10.2 3.5h3.6v6.7h6.7v3.6h-6.7v6.7h-3.6v-6.7H3.5v-3.6h6.7z"],
    events: ["M12 2.2l3 6.2 6.8.9-5 4.7 1.2 6.8-6-3.3-6 3.3 1.2-6.8-5-4.7 6.8-.9z"],
    prep: ["M9.8 3h4.4v2.2H19v2.3H5V5.2h4.8z M2.5 9.2h19v2.6H20V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7.2H2.5z"],
    inventory: ["M9 2h6a1 1 0 0 1 1 1v1h2.5A1.5 1.5 0 0 1 20 5.5v15a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20.5v-15A1.5 1.5 0 0 1 5.5 4H8V3a1 1 0 0 1 1-1z M10.7 17.7l6-6-1.8-1.8-4.2 4.2-1.8-1.8-1.8 1.8z"],
    orders: [
        "M1.5 2.8h3.4a1.2 1.2 0 0 1 1.2 1L6.5 6h15l-2 9.3a1.2 1.2 0 0 1-1.2.9H7.8a1.2 1.2 0 0 1-1.2-1L4.1 5.4H1.5z",
        "M8.9 18a2 2 0 1 1 0 4a2 2 0 1 1 0-4z M17 18a2 2 0 1 1 0 4a2 2 0 1 1 0-4z"
    ],
    invoices: ["M5 2h14v20l-3.5-2.2L12 22l-3.5-2.2L5 22z M8 6.5h8v2.4H8z M8 11.5h8v2.4H8z"],
    sales: ["M3 5.5h18A1.5 1.5 0 0 1 22.5 7v10a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 17V7A1.5 1.5 0 0 1 3 5.5z M12 8.7a3.3 3.3 0 1 1 0 6.6a3.3 3.3 0 1 1 0-6.6z"],
    mix: ["M3 3h8v8H3z M13 3h8v8h-8z M3 13h8v8H3z M13 13h8v8h-8z"],
    cards: ["M8 2.5h11A1.5 1.5 0 0 1 20.5 4v12H18V5H8z", "M5 6.5h10A1.5 1.5 0 0 1 16.5 8v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20V8A1.5 1.5 0 0 1 5 6.5z"],
    quiz: ["M12 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20z M10.8 16.9l6.5-6.5-1.9-1.9-4.6 4.6-2.2-2.2-1.9 1.9z"],
    selling: ["M4.5 3h15A1.5 1.5 0 0 1 21 4.5v11a1.5 1.5 0 0 1-1.5 1.5H11l-5 4.5V17H4.5A1.5 1.5 0 0 1 3 15.5v-11A1.5 1.5 0 0 1 4.5 3z M7 7.3h10v2.3H7z M7 11.2h6v2.3H7z"],
    invite: ["M9 3a4 4 0 1 1 0 8a4 4 0 1 1 0-8z M1.5 20.5c0-4.1 3.4-7.5 7.5-7.5s7.5 3.4 7.5 7.5v.5h-15z M18.2 7.5h2.3v2.8h2.8v2.3h-2.8v2.8h-2.3v-2.8h-2.8v-2.3h2.8z"]
};

export default function BoldIcon({ name, size = 24 }: { name: BoldName; size?: number }) {
    if (name === "search") {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
                <path d="M10.5 3.5a7 7 0 1 1 0 14a7 7 0 1 1 0-14 M16 16l4.5 4.5" />
            </svg>
        );
    }
    if (name === "scan") {
        // The same frame and writing as LineIcon's SCAN_ICON, heavier (so one line fewer)
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.5 7.5V5A2.5 2.5 0 0 1 5 2.5h2.5 M16.5 2.5H19A2.5 2.5 0 0 1 21.5 5v2.5 M21.5 16.5V19a2.5 2.5 0 0 1-2.5 2.5h-2.5 M7.5 21.5H5A2.5 2.5 0 0 1 2.5 19v-2.5 M8 9.5h8 M8 14.5h5" />
            </svg>
        );
    }
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {SHAPES[name].map((d, i) => <path key={i} d={d} fillRule="evenodd" />)}
        </svg>
    );
}
