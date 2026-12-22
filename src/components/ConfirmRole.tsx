// ===== ConfirmRole.tsx =====
// "Make Marco a manager?" — a second tap before anyone gets more than staff access.
// Used for: a manager invite (the invite card, or by email), approving someone as a manager,
// and moving someone up to manager, GM or owner on the Team page.
//     WHO     "Marco", or their email IF they aren't in yet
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
    who: string; level: Level; title?: ManagerTitle; place: string; onConfirm: () => void; onCancel: () => void;
}) {
    if (level === "staff") return null;
    const a = aLevel(level, title);
    return (
        <Sheet title={t("Make {name} {role}?", { name: who, role: a })} onClose={onCancel}>
            <p className="confirm-role-lead">
                {t("At {place}, {name} will be able to:", { place, name: who })}
            </p>
            <ul className="confirm-role-list">
                {can(level, title).map((line) => <li key={line}>{line}</li>)}
            </ul>
            <div className="button-row">
                <button onClick={onConfirm}>{t("Yes, make them {role}", { role: a })}</button>
                <button className="secondary" onClick={onCancel}>{t("Cancel")}</button>
            </div>
        </Sheet>
    );
}
