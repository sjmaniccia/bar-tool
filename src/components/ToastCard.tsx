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
                <p className="muted small">Sign in to connect Toast, so sales come in by themselves.</p>
            </section>
        );
    }

    async function connect(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        setNote(null);
        const error = await connectToast(place!.id, keys);
        if (error) {
            setNote({ text: error, ok: false });
            setBusy(false);
            return;
        }
        setKeys({ clientId: "", clientSecret: "", locationId: "", host: "" });     // gone from the screen
        setForm(false);
        setNote({ text: "Toast is connected.", ok: true });
        await load();
        setBusy(false);
        await sync();
    }

    async function disconnect() {
        if (!confirm("Disconnect Toast? Sales already imported stay; new ones stop coming in. Also delete the keys in Toast Web (Integrations > Toast API access > Manage credentials).")) return;
        setBusy(true);
        const error = await disconnectPos(place!.id, "toast");
        setNote(error ? { text: error, ok: false } : { text: "Toast disconnected. Delete the keys in Toast Web too.", ok: true });
        await load();
        setBusy(false);
    }

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(SETUP_LINK);
            toast("Link copied", { sub: "Open it on your computer to connect Toast." });
        } catch {
            setNote({ text: "Couldn't copy. The link is " + SETUP_LINK, ok: true });
        }
    }

    const emailLink = "mailto:" + encodeURIComponent(session.email) +
        "?subject=" + encodeURIComponent("Connect Toast to Agave") +
        "&body=" + encodeURIComponent("Open this on your computer to connect Toast:\n\n" + SETUP_LINK);

    const set = (field: keyof typeof keys) => (e: React.ChangeEvent<HTMLInputElement>) => setKeys({ ...keys, [field]: e.target.value });

    return (
        <section className="card pos-card">
            <div className="card-header">
                <h2>Toast</h2>
                {status && <span className="status status-active">Connected</span>}
            </div>
            {status === undefined && <p className="muted small">Checking…</p>}
            {status === null && !form && (
                <>
                    <p className="muted small">
                        Connect Toast and each day's sales come in by themselves, matched to your recipes.
                        Agave can only read orders and your menu; it can't change anything in Toast.
                    </p>
                    {!runs ? <p className="muted small">Your owner or GM connects this.</p> : phone ? (
                        <div className="toast-computer">
                            <p className="toast-computer-title">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H4z M2 19h20" /></svg>
                                Best done on a computer
                            </p>
                            <p className="small">
                                Connecting means copying keys out of Toast Web, and Toast's settings are hard to use on a phone.
                                We recommend doing it from Agave on a computer's web browser. It takes about five minutes.
                            </p>
                            <div className="button-row">
                                <a className="button" href={emailLink}>Email me the link</a>
                                <button className="secondary" onClick={() => void copyLink()}>Copy link</button>
                                {isNative && <button className="secondary" onClick={() => void openInSafari(SETUP_LINK)}>Open on the web</button>}
                            </div>
                            <button className="link-button small muted toast-anyway" onClick={() => setForm(true)}>Set it up here anyway</button>
                        </div>
                    ) : (
                        <div className="button-row"><button onClick={() => setForm(true)}>Connect Toast</button></div>
                    )}
                </>
            )}
            {status === null && form && (
                <form className="toast-form" onSubmit={connect}>
                    <ol className="toast-steps small">
                        <li>In <strong>Toast Web</strong>, go to <strong>Integrations › Toast API access › Manage credentials</strong>. (You need the "Manage Integrations" permission.)</li>
                        <li>Choose <strong>Create new credentials › Standard API</strong>. Name it "Agave".</li>
                        <li>Tick only <strong>orders:read</strong> and <strong>menus:read</strong>. Pick this location, then <strong>Confirm</strong>.</li>
                        <li>Copy the <strong>Client ID</strong> and <strong>Client secret</strong> into the boxes below. The <strong>location ID</strong> is in the email Toast sends you.</li>
                    </ol>
                    <label>Client ID<input value={keys.clientId} onChange={set("clientId")} autoComplete="off" spellCheck={false} required /></label>
                    <label>Client secret<input type="password" value={keys.clientSecret} onChange={set("clientSecret")} autoComplete="new-password" spellCheck={false} required /></label>
                    <label>Location ID<input value={keys.locationId} onChange={set("locationId")} placeholder="a1b2c3d4-e5f6-…" autoComplete="off" spellCheck={false} required /></label>
                    <details className="toast-more small">
                        <summary>API address (usually leave blank)</summary>
                        <label>API access URL<input value={keys.host} onChange={set("host")} placeholder="https://ws-api.toasttab.com" autoComplete="off" spellCheck={false} /></label>
                    </details>
                    <p className="muted small">Agave checks the keys with Toast, then keeps them locked on its server. They're never shown again.</p>
                    <div className="button-row">
                        <button type="submit" disabled={busy}>{busy ? "Checking with Toast…" : "Connect"}</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => { setForm(false); setNote(null); }}>Cancel</button>
                    </div>
                </form>
            )}
            {status && (
                <>
                    <p className="small">
                        Connected.{" "}
                        <span className="muted">
                            {status.lastSyncedAt ? "Last synced " + formatDate(status.lastSyncedAt) + "." : "Not synced yet."}
                            {" "}One sales report per business day, including tonight so far.
                        </span>
                    </p>
                    {status.lastError && <p className="error small">Last sync failed: {status.lastError}</p>}
                    <div className="button-row">
                        <button disabled={busy} onClick={sync}>{busy ? "Syncing…" : "Sync now"}</button>
                        {runs && <button className="secondary" disabled={busy} onClick={disconnect}>Disconnect</button>}
                    </div>
                </>
            )}
            {note && <p className={note.ok ? "success" : "error"} role="status">{note.text}</p>}
        </section>
    );
}
