// ===== ToastCard.tsx =====
// The Toast connection on the Sales page.
//     Not signed in    -> "sign in to connect" (the demo can't hold keys)
//     Not connected    -> how to make read-only keys in Toast Web, and a form to paste them
//     Connected        -> when it last synced, Sync now, Disconnect
//
//     WHEN the page opens and Toast hasn't synced in the last hour -> sync once by itself
//
// ON A PHONE (or in the iPhone app) setting up is recommended on a computer: Toast Web's
// settings are hard to use on a small screen. The card offers to email or copy a link that
// opens this card on the website, ready to connect (#/sales?connect=toast), or to open it
// on the web from the app. "Set it up here anyway" still works.
//
// The secret is sent to Agave's server once and kept there; the app never stores it.

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { isNative, openInSafari, WEB_ADDRESS } from "../native";
import { toast } from "../feedback";
import { useSession } from "../cloud/session";
import { canRun } from "../cloud/roles";
import { connectToast, disconnectPos, posStatus, syncDue, syncPos, type PosStatus } from "../cloud/pos";
import { formatDate } from "../data/utils";
import { t } from "../language";
import { BoldName } from "./Phrase";
import { plainError } from "../cloud/plainErrors";

// The link that opens this card on the website, ready to connect
const SETUP_LINK = WEB_ADDRESS + "#/sales?connect=toast";

// A phone or the app (a computer with a touchscreen still counts as a computer)
function onPhone(): boolean {
    if (isNative) return true;
    try {
        return window.matchMedia("(max-width: 820px) and (pointer: coarse)").matches;
    } catch {
        return false;
    }
}

export default function ToastCard() {
    const session = useSession();
    const runs = canRun(session.place);      // owner or GM: connecting and disconnecting (gm.sql)
    const place = session.place;
    const [params] = useSearchParams();
    const phone = onPhone();
    const [status, setStatus] = useState<PosStatus | null | undefined>(undefined);   // undefined = still loading
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
    const [form, setForm] = useState(params.get("connect") === "toast" && !phone);
    const [keys, setKeys] = useState({ clientId: "", clientSecret: "", locationId: "", host: "" });

    const load = useCallback(async () => {
        if (!place) return;
        try {
            setStatus(await posStatus(place.id, "toast"));
        } catch {
            setStatus(null);
        }
    }, [place]);

    async function sync() {
        if (!place) return;
        setBusy(true);
        const result = await syncPos(place.id, "toast");
        setNote(typeof result === "string" ? { text: result, ok: false } : { text: result.message, ok: true });
        await load();
        setBusy(false);
    }

    useEffect(() => { void load(); }, [load]);

    useEffect(() => {
        if (place && status && !busy && syncDue(place.id, "toast")) void sync();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    if (session.mode !== "ready" || !place) {
        return (
            <section className="card pos-card">
                <h2>Toast</h2>
                <p className="muted small">{t("Sign in to connect Toast, so sales come in by themselves.")}</p>
            </section>
        );
    }

    async function connect(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        setNote(null);
        const error = await connectToast(place!.id, keys);
        if (error) {
            setNote({ text: plainError(error), ok: false });
            setBusy(false);
            return;
        }
        setKeys({ clientId: "", clientSecret: "", locationId: "", host: "" });     // gone from the screen
        setForm(false);
        setNote({ text: t("Toast is connected."), ok: true });
        await load();
        setBusy(false);
        await sync();
    }

    async function disconnect() {
        if (!confirm(t("Disconnect Toast? Sales already imported stay; new ones stop coming in. Also delete the keys in Toast Web (Integrations > Toast API access > Manage credentials)."))) return;
        setBusy(true);
        const error = await disconnectPos(place!.id, "toast");
        setNote(error ? { text: plainError(error), ok: false } : { text: t("Toast disconnected. Delete the keys in Toast Web too."), ok: true });
        await load();
        setBusy(false);
    }

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(SETUP_LINK);
            toast(t("Link copied"), { sub: t("Open it on your computer to connect Toast.") });
        } catch {
            setNote({ text: t("Couldn't copy. The link is {link}", { link: SETUP_LINK }), ok: true });
        }
    }

    const emailLink = "mailto:" + encodeURIComponent(session.email) +
        "?subject=" + encodeURIComponent(t("Connect Toast to Agave")) +
        "&body=" + encodeURIComponent(t("Open this on your computer to connect Toast:") + "\n\n" + SETUP_LINK);

    const set = (field: keyof typeof keys) => (e: React.ChangeEvent<HTMLInputElement>) => setKeys({ ...keys, [field]: e.target.value });

    return (
        <section className="card pos-card">
            <div className="card-header">
                <h2>Toast</h2>
                {status && <span className="status status-active">{t("Connected")}</span>}
            </div>
            {status === undefined && <p className="muted small">{t("Checking…")}</p>}
            {status === null && !form && (
                <>
                    <p className="muted small">
                        {t("Connect Toast and each day's sales come in by themselves, matched to your recipes. Agave can only read orders and your menu; it can't change anything in Toast.")}
                    </p>
                    {!runs ? <p className="muted small">{t("Your owner or GM connects this.")}</p> : phone ? (
                        <div className="toast-computer">
                            <p className="toast-computer-title">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H4z M2 19h20" /></svg>
                                {t("Best done on a computer")}
                            </p>
                            <p className="small">
                                {t("Connecting means copying keys out of Toast Web, and Toast's settings are hard to use on a phone. We recommend doing it from Agave on a computer's web browser. It takes about five minutes.")}
                            </p>
                            <div className="button-row">
                                <a className="button" href={emailLink}>{t("Email me the link")}</a>
                                <button className="secondary" onClick={() => void copyLink()}>{t("Copy link")}</button>
                                {isNative && <button className="secondary" onClick={() => void openInSafari(SETUP_LINK)}>{t("Open on the web")}</button>}
                            </div>
                            <button className="link-button small muted toast-anyway" onClick={() => setForm(true)}>{t("Set it up here anyway")}</button>
                        </div>
                    ) : (
                        <div className="button-row"><button onClick={() => setForm(true)}>{t("Connect Toast")}</button></div>
                    )}
                </>
            )}
            {status === null && form && (
                <form className="toast-form" onSubmit={connect}>
                    <ol className="toast-steps small">
                        <li><BoldName text={t("In Toast Web, go to {menu}. (You need the \"Manage Integrations\" permission.)")} name="Integrations › Toast API access › Manage credentials" /></li>
                        <li><BoldName text={t("Choose {menu}. Name it \"Agave\".")} name="Create new credentials › Standard API" /></li>
                        <li><BoldName text={t("Tick only {scopes}. Pick this location, then Confirm.")} name="orders:read, menus:read" /></li>
                        <li>{t("Copy the Client ID and Client secret into the boxes below. The location ID is in the email Toast sends you.")}</li>
                    </ol>
                    <label>Client ID<input value={keys.clientId} onChange={set("clientId")} autoComplete="off" spellCheck={false} required /></label>
                    <label>Client secret<input type="password" value={keys.clientSecret} onChange={set("clientSecret")} autoComplete="new-password" spellCheck={false} required /></label>
                    <label>{t("Location ID")}<input value={keys.locationId} onChange={set("locationId")} placeholder="a1b2c3d4-e5f6-…" autoComplete="off" spellCheck={false} required /></label>
                    <details className="toast-more small">
                        <summary>{t("API address (usually leave blank)")}</summary>
                        <label>{t("API access URL")}<input value={keys.host} onChange={set("host")} placeholder="https://ws-api.toasttab.com" autoComplete="off" spellCheck={false} /></label>
                    </details>
                    <p className="muted small">{t("Agave checks the keys with Toast, then keeps them locked on its server. They're never shown again.")}</p>
                    <div className="button-row">
                        <button type="submit" disabled={busy}>{t(busy ? "Checking with Toast…" : "Connect")}</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => { setForm(false); setNote(null); }}>{t("Cancel")}</button>
                    </div>
                </form>
            )}
            {status && (
                <>
                    <p className="small">
                        {t("Connected.")}{" "}
                        <span className="muted">
                            {status.lastSyncedAt ? t("Last synced {day}.", { day: formatDate(status.lastSyncedAt) }) : t("Not synced yet.")}
                            {" "}{t("One sales report per business day, including tonight so far.")}
                        </span>
                    </p>
                    {status.lastError && <p className="error small">{t("Last sync failed: {why}", { why: plainError(status.lastError) })}</p>}
                    <div className="button-row">
                        <button disabled={busy} onClick={sync}>{t(busy ? "Syncing…" : "Sync now")}</button>
                        {runs && <button className="secondary" disabled={busy} onClick={disconnect}>{t("Disconnect")}</button>}
                    </div>
                </>
            )}
            {note && <p className={note.ok ? "success" : "error"} role="status">{note.text}</p>}
        </section>
    );
}
