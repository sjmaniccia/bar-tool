// ===== StaffSwitch.tsx =====
// "Staff can see it" / "Managers only": the same switch on recipes, menus and Classics.
// It sits in its own box on the page, with an eye or a lock, so it's easy to spot on any screen.

import { t } from "../language";

export default function StaffSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
    return (
        <label className="switch-line staff-switch no-print">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={on ? "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" : "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3"} />
            </svg>
            <span className="staff-switch-words">{t(on ? "Staff can see it" : "Managers only")}</span>
            <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
            <span className="switch" aria-hidden="true" />
        </label>
    );
}
