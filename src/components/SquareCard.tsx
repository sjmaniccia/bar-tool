// ===== SquareCard.tsx =====
// The Square connection on the Sales page.
//     Not signed in    -> "sign in to connect" (the demo can't hold keys)
//     Not connected    -> Connect Square (owner or GM; managers are told who does it)
//     Connected        -> who it's connected to, when it last synced, Sync now, Disconnect
//
//     WHEN Square sends the owner back approved -> squareReturn.ts finishes it, and this syncs
//     WHEN they come back without approving (#/sales?square=declined) -> say so
//     WHEN the page opens and today hasn't synced in the last hour -> sync once by itself

import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useSession } from "../cloud/session";
import { canRun } from "../cloud/roles";
import { onSquareFinished } from "../cloud/squareReturn";
import { connectSquare, disconnectSquare, squareStatus, syncDue, syncSquare, type PosStatus } from "../cloud/pos";
import { formatDate } from "../data/utils";
import { t } from "../language";
import { BoldName } from "./Phrase";
import { plainError } from "../cloud/plainErrors";

// What to say when Square sends someone back here (?square=connected and so on)
function returnMessage(back: string): string {
    if (back === "connected") return t("Square is connected.");
    if (back === "declined") return t("Square wasn't connected: the approval was cancelled.");
    if (back === "expired") return t("That Connect link expired. Tap Connect Square again.");
    return t("Square couldn't finish connecting. Try again in a minute.");
}

export default function SquareCard() {
    const session = useSession();
    const runs = canRun(session.place);      // owner or GM: connecting and disconnecting (gm.sql)
    const place = session.place;
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const [status, setStatus] = useState<PosStatus | null | undefined>(undefined);   // undefined = still loading
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

    const load = useCallback(async () => {
        if (!place) return;
        try {
            setStatus(await squareStatus(place.id));
        } catch {
            setStatus(null);
            setNote({ text: t("Couldn't check the Square connection. Try again in a minute."), ok: false });
        }
    }, [place]);

    async function sync() {
        if (!place) return;
        setBusy(true);
        const result = await syncSquare(place.id);
        setNote(typeof result === "string" ? { text: result, ok: false } : { text: result.message, ok: true });
        await load();
        setBusy(false);
    }

    // Coming back from Square, or opening the page with days missing
    useEffect(() => {
        void (async () => {
            await load();
            const back = params.get("square");
            if (back) {
                setNote({ text: returnMessage(back), ok: back === "connected" });
                navigate("/sales", { replace: true });
                if (back === "connected") await sync();
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [place?.id]);

    // Connected while this is on screen: show it (the check below then syncs)
    useEffect(() => onSquareFinished((placeId) => { if (placeId === place?.id) void load(); }), [place?.id, load]);

    useEffect(() => {
        if (place && status && !busy && syncDue(place.id)) void sync();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    if (session.mode !== "ready" || !place) {
        return (
            <section className="card pos-card">
                <h2>Square</h2>
                <p className="muted small">{t("Sign in to connect Square, so sales come in by themselves. The demo keeps everything in this browser, so it can't hold POS keys.")}</p>
            </section>
        );
    }

    async function connect() {
        setBusy(true);
        const error = await connectSquare(place!.id);
        if (error) {
            setNote({ text: plainError(error), ok: false });
            setBusy(false);
        }
    }

    async function disconnect() {
        if (!confirm(t("Disconnect Square? Sales already imported stay; new ones stop coming in."))) return;
        setBusy(true);
        const error = await disconnectSquare(place!.id);
        setNote(error ? { text: plainError(error), ok: false } : { text: t("Square disconnected."), ok: true });
        await load();
        setBusy(false);
    }

    return (
        <section className="card pos-card">
            <div className="card-header">
                <h2>Square</h2>
                {status && <span className="status status-active">{t("Connected")}</span>}
            </div>
            {status === undefined && <p className="muted small">{t("Checking…")}</p>}
            {status === null && (
                <>
                    <p className="muted small">
                        {t("Connect your Square account and each day's sales come in by themselves, matched to your recipes. Agave can only read sales and your item list; it can't change anything in Square.")}
                    </p>
                    {runs ? <div className="button-row"><button disabled={busy} onClick={connect}>{t("Connect Square")}</button></div> : <p className="muted small">{t("Your owner or GM connects this.")}</p>}
                </>
            )}
            {status && (
                <>
                    <p className="small">
                        {status.merchantName ? <><BoldName text={t("Connected to {name}.")} name={status.merchantName} />{" "}</> : t("Connected.") + " "}
                        <span className="muted">
                            {status.lastSyncedAt ? t("Last synced {day}.", { day: formatDate(status.lastSyncedAt) }) : t("Not synced yet.")}
                            {" "}{t("One sales report per day, including today so far.")}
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
