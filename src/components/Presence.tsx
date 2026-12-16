// ===== Presence.tsx =====
// Lets menus, sheets and folding sections animate out. React takes something off the screen the
// moment it closes, so there'd be nothing left to animate. Wrap it, and the last thing shown
// stays just long enough to leave:
//
//     <Presence>{open && <Sheet ... />}</Presence>
//
//     OPEN      show it. Its own CSS animation plays it in
//     CLOSED    mark it data-leaving (the CSS plays it out) and inert, so a second tap on
//               "Save" does nothing, THEN take it off after --motion-out
//     ALREADY OPEN when the page loaded -> data-still: it's just there, with no animation
//
// How things move is all in styles.css under "Motion". Nothing here knows about looks.

import { useEffect, useState, type ReactNode } from "react";
import { milliseconds } from "../data/motion";

function timeToLeave(): number {
    return milliseconds(getComputedStyle(document.documentElement).getPropertyValue("--motion-out"));
}

export default function Presence({ children }: { children: ReactNode }) {
    const open = Boolean(children);
    const [last, setLast] = useState<ReactNode>(children);      // what to keep showing on the way out
    const [still, setStill] = useState(open);
    if (open && last !== children) setLast(children);
    if (!open && still) setStill(false);

    useEffect(() => {
        if (open) return;
        const timer = setTimeout(() => setLast(null), timeToLeave());
        return () => clearTimeout(timer);       // opened again before it was gone
    }, [open]);

    if (!open && !last) return null;
    return (
        <div className="presence" data-leaving={open ? undefined : ""} data-still={still ? "" : undefined} inert={!open}>
            {open ? children : last}
        </div>
    );
}

// A section that unfolds inside a page: what's under it slides down instead of jumping
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
    return <Presence>{open && <div className="fold"><div className="fold-inner">{children}</div></div>}</Presence>;
}
