// ===== ConfirmRole.tsx =====
// "Make Marco a manager?" — a second tap before anyone gets more than staff access.
// Used for: the Manager tab on the invite card (links and codes), an email invite as a manager,
// and moving someone up to manager, GM or owner on the Team page.
//     WHO     "Marco", or null for an invite ("anyone who opens this link")
//     LEVEL   manager (or the location's word for it, like "Shift lead"), GM or owner
// Says plainly what they'll be able to see and do, so a wrong tap is caught here, not later.

import Sheet from "./Sheet";
import { t } from "../language";
import { aLevel, type Level, type ManagerTitle } from "../cloud/roles";

function can(level: "owner" | "gm" | "manager", title: ManagerTitle): string[] {
    const manager = t(title).toLowerCase();
    return {
        manager: [
            t("See costs, invoices, orders and sales"),
            t("Do counts, change recipes, and fix or remove waste entries"),
            t("Draft orders for the GM to send"),
            t("Invite and remove staff")
        ],
        gm: [
            t("Everything a {manager} can do", { manager }),
            t("Send orders to vendors and set menu prices"),
            t("Hire and remove {manager}s and staff", { manager }),
            t("Connect Toast, Square and 7shifts")
        ],
        owner: [
            t("Everything the GM can do"),
            t("Make or remove GMs and owners"),
            t("Rename, hand over or delete the location, and manage billing")
        ]
    }[level];
}

export default function ConfirmRole({ who, level, title = "Manager", place, onConfirm, onCancel }: {
    who: string | null; level: Level; title?: ManagerTitle; place: string; onConfirm: () => void; onCancel: () => void;
}) {
    if (level === "staff") return null;
    const a = aLevel(level, title);
    return (
        <Sheet title={who ? t("Make {name} {role}?", { name: who, role: a }) : t("Invite {role}?", { role: a })} onClose={onCancel}>
            <p className="confirm-role-lead">
                {who ? t("{name} will be able to:", { name: who }) : t("Anyone who opens this link or types this code joins {place} as {role}, and can:", { place, role: a })}
            </p>
            <ul className="confirm-role-list">
                {can(level, title).map((line) => <li key={line}>{line}</li>)}
            </ul>
            {!who && <p className="muted small">{t("Only send it to someone you'd hand the keys to. You can turn the link off any time.")}</p>}
            <div className="button-row">
                <button onClick={onConfirm}>{who ? t("Yes, make them {role}", { role: a }) : t("Yes, invite {role}", { role: a })}</button>
                <button className="secondary" onClick={onCancel}>{who ? t("Cancel") : t("Keep it staff")}</button>
            </div>
        </Sheet>
    );
}
