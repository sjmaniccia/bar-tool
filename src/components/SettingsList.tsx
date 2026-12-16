// ===== SettingsList.tsx =====
// The pieces the Settings pages are built from (pages/Account.tsx, pages/PlaceSettings.tsx),
// the way a phone's own Settings app looks:
//     Group      a rounded block of rows, with a small caption above it
//     Row        icon, title, the current value on the right, and › when it opens something
//     RoleTag    Owner (purple), Manager (green), Staff (gray): a role is per location
//     Avatar     their picture, or their initials on a colored circle
//     ScreenTop  "‹ Settings" back link and the screen's title

import type { ReactNode } from "react";
import { Link } from "react-router";
import { initialsOf } from "../cloud/profile";
import type { Role } from "../cloud/sync";
import { t } from "../language";

// Stroke icons (24 x 24), drawn the same way as the rest of the app
export const ICONS = {
    place: "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5",
    book: "M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z M6 18a2 2 0 0 1 2-2h11 M10 8h5",
    plus: "M12 5v14 M5 12h14",
    mail: "M3.5 6.5h17v11h-17z M3.5 7l8.5 6l8.5-6",
    bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z M10 21h4",
    sound: "M4 9.5h3.5L12 6v12l-4.5-3.5H4z M15.5 9a4 4 0 0 1 0 6 M18 6.5a7.5 7.5 0 0 1 0 11",
    moon: "M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z",
    globe: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M3 12h18 M12 3c5 5 5 13 0 18 M12 3c-5 5-5 13 0 18",
    ruler: "M3 8.5h18v7H3z M7 8.5v3 M11 8.5v4 M15 8.5v3 M19 8.5v4",
    help: "M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18 M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6 M12 17h.01",
    pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
    people: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5 M16 5a3 3 0 0 1 0 6 M18 14c2 .7 3.5 3 3.5 6",
    plug: "M9 3v4 M15 3v4 M7 7h10v4a5 5 0 0 1-10 0z M12 16v5",
    eye: "M2.5 12s3.5-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5",
    export: "M12 3v12 M7 10l5 5l5-5 M4 17v3h16v-3",
    handover: "M4 8h13l-3-3 M20 16H7l3 3",
    user: "M12 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7",
    open: "M5 12h14 M13 6l6 6l-6 6",
    restore: "M4 12a8 8 0 1 0 2.3-5.6 M4 4v4h4",
    phone: "M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
    pencil: "M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4",
    palette: "M12 3a9 9 0 0 0 0 18c1.1 0 1.7-.8 1.7-1.7c0-.5-.2-.9-.5-1.2c-.3-.3-.5-.7-.5-1.2c0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z M7.5 11.5h.01 M10 7.5h.01 M14.5 7.5h.01 M17 11h.01",
    star: "M12 3l2.6 5.6l6 .7l-4.5 4.1l1.2 6L12 16.4L6.7 19.4l1.2-6L3.4 9.3l6-.7z",
    trash: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6",
    camera: "M4 8h3l2-2.5h6L17 8h3v11H4z M12 10.5a3 3 0 1 0 0 6a3 3 0 1 0 0-6"
};

export function SvgIcon({ d, size = 20 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d} />
        </svg>
    );
}

export function Group({ caption, children }: { caption?: string; children: ReactNode }) {
    return (
        <section className="settings-group">
            {caption && <h2 className="settings-caption">{caption}</h2>}
            <div className="settings-rows">{children}</div>
        </section>
    );
}

// A row: a link (to), a button (onClick), or just information (neither)
//     choice = one of a few options (Appearance): a ✓ instead of ›
export function Row({ icon, title, sub, value, to, onClick, tone, choice, children }: {
    icon?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; to?: string; onClick?: () => void;
    tone?: "accent" | "danger" | "muted"; choice?: boolean; children?: ReactNode;
}) {
    const inside = (
        <>
            {icon && <span className="settings-icon"><SvgIcon d={icon} size={19} /></span>}
            <span className="settings-text">
                <span className="settings-title">{title}</span>
                {sub && <span className="settings-sub">{sub}</span>}
            </span>
            {value !== undefined && <span className="settings-value">{value}</span>}
            {children}
            {(to || onClick) && !tone && !choice && <span className="settings-chevron" aria-hidden="true">›</span>}
        </>
    );
    const className = "settings-row" + (tone ? " " + tone : "");
    if (to) return <Link to={to} className={className}>{inside}</Link>;
    if (onClick) return <button type="button" className={className} onClick={onClick}>{inside}</button>;
    return <div className={className}>{inside}</div>;
}

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", staff: "Staff" };

// A GM is a manager with gm on (gm.sql): tagged "GM", in the owner's purple family
export function RoleTag({ role, gm = false }: { role: Role; gm?: boolean }) {
    const isGm = role === "manager" && gm;
    return <span className={"role-tag " + (isGm ? "gm" : role)}>{isGm ? "GM" : t(ROLE_LABEL[role])}</span>;
}

export function Avatar({ url, name, email = "", size = 44 }: { url: string; name: string; email?: string; size?: number }) {
    const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
    if (url) return <img className="avatar" src={url} alt="" style={style} referrerPolicy="no-referrer" />;
    return <span className="avatar initials" style={style} aria-hidden="true">{initialsOf(name, email)}</span>;
}

export function ScreenTop({ title, back = "/account", backLabel = t("Settings") }: { title?: string; back?: string; backLabel?: string }) {
    return (
        <div className="screen-top">
            <Link to={back} className="screen-back">‹ {backLabel}</Link>
            {title && <h1>{title}</h1>}
        </div>
    );
}

// The quiet text links at the bottom of a screen: Sign out, Leave, Delete
export function QuietAction({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
    return <button type="button" className={"quiet-action" + (danger ? " danger" : "")} onClick={onClick}>{children}</button>;
}
