// ===== PageTop.tsx =====
// The top of every page: plain, like Home's hello. No box, no picture, and at most two buttons.
//
//     ← Stock                              back to the section's tiles (data/upFrom.ts; phones only,
//     Invoices                  (+) (⋯)        a computer has the menu down the side)
//     1 to approve · $283.00
//     ( Approve )                          main: one worded button, when the page has a next step
//
//     sub     something live worth knowing, or what the page is for while it's still empty
//     add     the +: goes somewhere, does something, or opens a short list of ways to add
//     more    everything used less often (sort, print, export, archive, delete), behind ⋯

import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useSession } from "../cloud/session";
import { useRecipesOnly } from "../data/place";
import { upFrom } from "../data/upFrom";
import { t } from "../language";
import Presence from "./Presence";
import Sheet from "./Sheet";

export interface AddButton { label: string; to?: string; onClick?: () => void; ways?: ReactNode }

export default function PageTop({ title, sub, back, add, main, more }: {
    title: ReactNode;
    sub?: ReactNode;
    back?: { to: string; label: string } | null;     // not given: worked out from the address
    add?: AddButton | null;
    main?: ReactNode;
    more?: ReactNode;
}) {
    return (
        <>
            {back && <Link to={back.to} className="back no-print">← {t(back.label)}</Link>}
            {back === undefined && <SectionBack />}
            <header className="page-header">
                <div className="page-words">
                    {typeof title === "string" ? <h1>{title}</h1> : title}
                    {sub && <div className="page-sub">{sub}</div>}
                </div>
                {main && <div className="page-main no-print">{main}</div>}
                {(add || more) && (
                    <div className="page-tools no-print">
                        {add && <Add {...add} />}
                        {more && <MoreButton title={typeof title === "string" ? title : undefined}>{more}</MoreButton>}
                    </div>
                )}
            </header>
        </>
    );
}

// "← Stock": nothing on a page that isn't a section's list
export function SectionBack() {
    const path = useLocation().pathname;
    const staff = useSession().place?.role === "staff";
    const section = upFrom(path, { staff, book: useRecipesOnly() });
    return section && <Link to={section.to} className="back to-section no-print">← {t(section.label)}</Link>;
}

function Add({ label, to, onClick, ways }: AddButton) {
    const [open, setOpen] = useState(false);
    const look = "icon-circle new-circle solid";
    if (to) return <Link to={to} className={look} aria-label={label} title={label}>+</Link>;
    return (
        <>
            <button className={look} aria-label={label} title={label} onClick={() => ways ? setOpen(true) : onClick?.()}>+</button>
            <Presence>{open && <Choices title={label} onClose={() => setOpen(false)}>{ways}</Choices>}</Presence>
        </>
    );
}

// The ⋯ button and the sheet behind it
export function MoreButton({ title, children }: { title?: string; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button className="icon-circle no-print" aria-label={t("More")} title={t("More")} onClick={() => setOpen(true)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
            </button>
            <Presence>{open && <Choices title={title ?? t("More")} onClose={() => setOpen(false)}>{children}</Choices>}</Presence>
        </>
    );
}

// A sheet of choices. Picking one closes it; a switch or a drop-down leaves it open
function Choices({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    return (
        <Sheet title={title} onClose={onClose}>
            <div className="more-actions" onClick={(e) => { if ((e.target as HTMLElement).closest("button, a")) onClose(); }}>{children}</div>
        </Sheet>
    );
}
