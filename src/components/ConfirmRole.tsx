// ===== ConfirmRole.tsx =====
// "Make Marco a manager?" — a second tap before anyone gets more than staff access.
// Used for: the Manager tab on the invite card (links and codes), an email invite as a manager,
// and changing someone's role to manager or owner on the Team page.
//     WHO     "Marco", or null for an invite ("anyone who opens this link")
//     ROLE    manager or owner (staff never asks)
// Says plainly what they'll be able to see and do, so a wrong tap is caught here, not later.

import Sheet from "./Sheet";
import type { Role } from "../cloud/sync";

const CAN: Record<"manager" | "owner", string[]> = {
    manager: [
        "See costs, invoices, orders and sales",
        "Change recipes, products and prices",
        "Do counts, and fix or remove waste entries",
        "Invite and remove staff"
    ],
    owner: [
        "Everything a manager can do",
        "Make or remove managers and owners",
        "Rename, hand over or delete the location, and manage billing"
    ]
};

export default function ConfirmRole({ who, role, place, onConfirm, onCancel }: {
    who: string | null; role: Role; place: string; onConfirm: () => void; onCancel: () => void;
}) {
    if (role === "staff") return null;
    const title = who ? "Make " + who + " " + (role === "owner" ? "an owner" : "a manager") + "?" : "Invite " + (role === "owner" ? "an owner" : "a manager") + "?";
    return (
        <Sheet title={title} onClose={onCancel}>
            <p className="confirm-role-lead">
                {who
                    ? who + " will be able to:"
                    : "Anyone who opens this link or types this code joins " + place + " as " + (role === "owner" ? "an owner" : "a manager") + ", and can:"}
            </p>
            <ul className="confirm-role-list">
                {CAN[role].map((line) => <li key={line}>{line}</li>)}
            </ul>
            {!who && <p className="muted small">Only send it to someone you'd hand the keys to. You can turn the link off any time.</p>}
            <div className="button-row">
                <button onClick={onConfirm}>{who ? "Yes, make them " + (role === "owner" ? "an owner" : "a manager") : "Yes, invite a manager"}</button>
                <button className="secondary" onClick={onCancel}>{who ? "Cancel" : "Keep it staff"}</button>
            </div>
        </Sheet>
    );
}
