// ===== StaffSwitch.tsx =====
// "Staff can see it" / "Managers only": the same switch on recipes, menus and Classics.

import { t } from "../language";

export default function StaffSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
    return (
        <label className="switch-line">
            <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
            <span className="switch" aria-hidden="true" />
            <span>{t(on ? "Staff can see it" : "Managers only")}</span>
        </label>
    );
}
