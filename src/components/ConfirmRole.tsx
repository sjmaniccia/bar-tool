// ===== ConfirmRole.tsx =====
// "Make Marco a manager?" — a second tap before anyone gets more than staff access.
// Used for: the Manager tab on the invite card (links and codes), an email invite as a manager,
// and moving someone up to manager, GM or owner on the Team page.
//     WHO     "Marco", or null for an invite ("anyone who opens this link")
//     LEVEL   manager (or the location's word for it, like "Shift lead"), GM or owner
// Says plainly what they'll be able to see and do, so a wrong tap is caught here, not later.

import Sheet from "./Sheet";
import { levelLabel, type Level, type ManagerTitle } from "../cloud/roles";

function can(level: "owner" | "gm" | "manager", title: ManagerTitle): string[] {
    return {
        manager: [
            "See costs, invoices, orders and sales",
            "Do counts, change recipes, and fix or remove waste entries",
            "Draft orders for the GM to send",
            "Invite and remove staff"
        ],
        gm: [
            "Everything a " + title.toLowerCase() + " can do",
            "Send orders to vendors and set menu prices",
            "Hire and remove " + title.toLowerCase() + "s and staff",
            "Connect Toast, Square and 7shifts"
        ],
        owner: [
            "Everything the GM can do",
            "Make or remove GMs and owners",
            "Rename, hand over or delete the location, and manage billing"
        ]
    }[level];
}

export default function ConfirmRole({ who, level, title = "Manager", place, onConfirm, onCancel }: {
    who: string | null; level: Level; title?: ManagerTitle; place: string; onConfirm: () => void; onCancel: () => void;
}) {
    if (level === "staff") return null;
    const word = levelLabel(level, title);
    const a = (level === "owner" ? "an " : "a ") + word.toLowerCase().replace("gm", "GM");
    return (
        <Sheet title={who ? "Make " + who + " " + a + "?" : "Invite " + a + "?"} onClose={onCancel}>
            <p className="confirm-role-lead">
                {who ? who + " will be able to:" : "Anyone who opens this link or types this code joins " + place + " as " + a + ", and can:"}
            </p>
            <ul className="confirm-role-list">
                {can(level, title).map((line) => <li key={line}>{line}</li>)}
            </ul>
            {!who && <p className="muted small">Only send it to someone you'd hand the keys to. You can turn the link off any time.</p>}
            <div className="button-row">
                <button onClick={onConfirm}>{who ? "Yes, make them " + a : "Yes, invite " + a}</button>
                <button className="secondary" onClick={onCancel}>{who ? "Cancel" : "Keep it staff"}</button>
            </div>
        </Sheet>
    );
}
