// ===== InviteCard.tsx =====
// Get people on the team in a minute: a QR code to scan off your phone, or a link to text.
//
//     ON open: get the place's working staff link (or make one), draw its QR code
//     Whoever uses a staff link asks to join, and someone approves them on the Team page
//     Owners and the GM can switch to a manager invite: type the person's email, say yes to
//     "Make them a manager?", then send it. It's for that one person, once, for 24 hours
//     "Text it": the phone's share sheet (Messages, WhatsApp...) or, on a computer, copy
//     "New link": turns the old one off right away (if the QR code got photographed somewhere)
//     Two buttons, nothing else to look at: "Show QR code" fills the screen with it (easy
//     for another phone's camera), tap anywhere to put it away; "Text a link" opens the
//     share sheet. The QR code is never shown until it's asked for.
//     "Type their number": opens Messages to that number with the invite already written
//     The CODE (KM7Q-2PXR) is the same invite in 8 characters, to say across the bar or type in
// Staff links work for 7 days and 50 people (migrations/..._lock_down_invites.sql).
// A shared recipe book: one kind of invite, by email (manager = can add recipes, change their own).

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { createPortal } from "react-dom";
import { t } from "../language";
import { BoldName } from "./Phrase";
import { plainError } from "../cloud/plainErrors";

function Icon({ d, size = 22 }: { d: string; size?: number }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
import { useSession } from "../cloud/session";
import { daysLeft, inviteText, managerLink, newStaffLink, showCode, staffLink, textLink, turnOffLink, type InviteLink } from "../cloud/team";
import type { Role } from "../cloud/sync";
import { useRecipesOnly } from "../data/place";
import ConfirmRole from "./ConfirmRole";
import { canRun, useManagerTitle } from "../cloud/roles";
import Presence from "./Presence";

export default function InviteCard({ compact = false }: { compact?: boolean }) {
    const session = useSession();
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;
    const hires = canRun(session.place);                       // owner or GM: can invite managers (gm.sql)
    const title = useManagerTitle();
    const recipesOnly = useRecipesOnly();
    const [chosen, setRole] = useState<Role>("staff");
    const [email, setEmail] = useState("");                  // who a manager invite is for
    const [askManager, setAskManager] = useState(false);     // a second tap before a manager invite is made
    const [busy, setBusy] = useState(false);
    const role: Role = recipesOnly ? "manager" : chosen;
    const [link, setLink] = useState<InviteLink | null>(null);
    const [qr, setQr] = useState("");
    const [error, setError] = useState("");
    const [copied, setCopied] = useState(false);
    const [full, setFull] = useState(false);
    const [typing, setTyping] = useState(false);
    const [number, setNumber] = useState("");
    const [codeCopied, setCodeCopied] = useState(false);

    // Staff: get (or make) the link. A manager invite waits for an email
    useEffect(() => {
        let current = true;
        setLink(null);
        setError("");
        if (!placeId || role !== "staff") return;
        void staffLink(placeId).then((result) => {
            if (!current) return;
            if (typeof result === "string") setError(plainError(result));
            else setLink(result);
        });
        return () => { current = false; };
    }, [placeId, role]);

    useEffect(() => {
        let current = true;
        setQr("");
        if (!link) return;
        void QRCode.toDataURL(link.url, { margin: 1, width: 720, color: { dark: "#1c1c1a", light: "#ffffff" } }).then((drawn) => current && setQr(drawn));
        return () => { current = false; };
    }, [link]);

    // Escape puts it back too
    useEffect(() => {
        if (!full) return;
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    }, [full]);

    if (!placeId) {
        return <p className="muted">{t("Sign in to invite your team. The demo stays on this device.")}</p>;
    }

    async function share() {
        if (!link) return;
        const text = inviteText(session.place?.name ?? t("our team"), link);
        if (navigator.share) {
            try {
                await navigator.share({ title: t("Join {place} on Agave", { place: session.place?.name ?? t("our team") }), text });
                return;
            } catch { /* closed the share sheet */ return; }
        }
        try {
            await navigator.clipboard.writeText(link.url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            prompt(t("Copy this link:"), link.url);
        }
    }

    // Messages, to the number they typed, with the invite written out
    function textTo(event: React.FormEvent) {
        event.preventDefault();
        if (!link || number.replace(/[^0-9]/g, "").length < 7) return;
        location.href = textLink(number, inviteText(session.place?.name ?? t("our team"), link));
        setNumber("");
        setTyping(false);
    }

    async function copyCode() {
        if (!link?.shortCode) return;
        try {
            await navigator.clipboard.writeText(showCode(link.shortCode));
            setCodeCopied(true);
            setTimeout(() => setCodeCopied(false), 2000);
        } catch { /* they can read it off the screen */ }
    }

    // Show what came back: the link, or what went wrong
    async function show(making: Promise<InviteLink | string>) {
        setBusy(true);
        const result = await making;
        setBusy(false);
        if (typeof result === "string") setError(plainError(result));
        else { setError(""); setLink(result); }
    }

    function fresh() {
        if (confirm(t("Make a new link? This turns off the old code right away."))) void show(newStaffLink(placeId!));
    }

    // The email is in: a manager gets "Make them a manager?" first
    function emailed(event: React.FormEvent) {
        event.preventDefault();
        if (recipesOnly) void show(managerLink(placeId!, email));
        else setAskManager(true);
    }

    async function turnOff() {
        const failed = await turnOffLink(link!);
        if (failed) setError(plainError(failed));
        else startOver();
    }

    function startOver() {
        setLink(null);
        setEmail("");
        setError("");
    }

    const days = link ? daysLeft(link.expiresAt) : 0;
    return (
        <div className={"invite-card" + (compact ? " compact" : "") + (role === "manager" && !recipesOnly ? " manager-link" : "")}>
            <Presence>
                {askManager && (
                    <ConfirmRole who={email.trim()} level="manager" title={title} place={session.place?.name ?? t("this location")}
                        onConfirm={() => { setAskManager(false); void show(managerLink(placeId, email)); }} onCancel={() => setAskManager(false)} />
                )}
            </Presence>
            {hires && !recipesOnly && (
                <div className="invite-roles" role="radiogroup" aria-label={t("They join as")}>
                    <button role="radio" disabled={busy} aria-checked={role === "staff"} className={role === "staff" ? "active" : ""} onClick={() => setRole("staff")}>{t("Staff")}</button>
                    <button role="radio" disabled={busy} aria-checked={role === "manager"} className={role === "manager" ? "active" : ""} onClick={() => setRole("manager")}>{t(title)}</button>
                </div>
            )}
            <p className="muted small invite-about">
                {recipesOnly
                    ? t("For one person, by email. They can add recipes and change their own; for anyone else's, they make their own version.")
                    : role === "staff"
                    ? t("They make an account and ask to join, and you approve them. Staff see recipes and specs, training, the prep list and logging waste. Never costs.")
                    : t("For one person, by email. They see costs, invoices, orders and sales.")}
            </p>
            {role === "manager" && !link && (
                <form className="invite-number" onSubmit={emailed}>
                    <input type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("Their email")} aria-label={t("Their email")} />
                    <button type="submit" disabled={busy || email.trim() === ""}>{busy ? t("One moment…") : t("Make invite")}</button>
                </form>
            )}
            {(role === "staff" || link) && <>
            <div className="invite-actions">
                <button type="button" className="invite-action" disabled={!qr} onClick={() => setFull(true)}>
                    <Icon d="M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2v2h-2z M14 18h2v2h-2z M18 18h2v2h-2z M6.5 6.5h1v1h-1z M16.5 6.5h1v1h-1z M6.5 16.5h1v1h-1z" size={26} />
                    <span><strong>{t("Show QR code")}</strong><span className="muted small">{t("They scan it with their camera")}</span></span>
                </button>
                <button type="button" className="invite-action" disabled={!link} onClick={() => void share()}>
                    <Icon d="M4 5h16v11H9l-5 4z" size={26} />
                    <span><strong>{copied ? t("Link copied") : t("Text a link")}</strong><span className="muted small">{t("Messages, email, anything")}</span></span>
                </button>
            </div>
            {typing ? (
                <form className="invite-number" onSubmit={textTo}>
                    <input type="tel" autoComplete="off" autoFocus value={number} onChange={(e) => setNumber(e.target.value)} placeholder={t("Their phone number")} aria-label={t("Their phone number")} />
                    <button type="submit" disabled={!link || number.replace(/[^0-9]/g, "").length < 7}>{t("Text it")}</button>
                    <button type="button" className="link-button small" onClick={() => setTyping(false)}>{t("Cancel")}</button>
                </form>
            ) : (
                <button type="button" className="link-button small invite-type-number" disabled={!link} onClick={() => setTyping(true)}>{t("Type their number instead")}</button>
            )}
            {link?.shortCode && (
                <div className="invite-code">
                    <span className="muted small">{t("Or they open Agave and type")}</span>
                    <button type="button" className="invite-code-value" onClick={() => void copyCode()} title={t("Copy the code")}>
                        {showCode(link.shortCode)}
                    </button>
                    {codeCopied && <span className="muted small">{t("Copied")}</span>}
                </div>
            )}
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            {link && role === "manager" && (
                <p className="muted small invite-foot">
                    {t("Only for {email}. Works once, for 24 hours.", { email: email.trim().toLowerCase() })}{" "}
                    <button className="link-button small" onClick={startOver}>{t("Invite someone else")}</button> ·{" "}
                    <button className="link-button small" onClick={() => void turnOff()}>{t("Turn it off")}</button>
                </p>
            )}
            {link && role === "staff" && (
                <p className="muted small invite-foot">
                    {t(days === 1 ? "Works for {n} more day" : "Works for {n} more days", { n: days })}{link.uses > 0 ? " · " + t("{n} used it", { n: link.uses }) : ""} ·{" "}
                    <button className="link-button small" disabled={busy} onClick={fresh}>{t("New link")}</button>
                </p>
            )}
            {createPortal(
                <Presence>{full && qr && <div className="qr-full" role="dialog" aria-modal="true" aria-label={t("QR code to join")} onClick={() => setFull(false)}>
                    <img src={qr} alt={t("QR code to join")} />
                    <strong>{t("Join {place}", { place: session.place?.name ?? "" })}</strong>
                    <span>{t("Point your phone's camera here")}</span>
                    {link?.shortCode && <span className="qr-code-text"><BoldName text={t("or type {code}")} name={showCode(link.shortCode)} /></span>}
                    <button type="button" className="secondary">{t("Done")}</button>
                </div>}</Presence>,
                document.body
            )}
        </div>
    );
}
