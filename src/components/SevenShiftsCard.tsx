// ===== SevenShiftsCard.tsx =====
// The 7shifts connection, on the Team page (owners and managers).
//     Not connected  -> three steps to make an access token in 7shifts, and a box to paste it
//     Several locations in that 7shifts account -> pick which one is this location
//     Connected      -> which location, and Disconnect
// The token goes to Agave's server once and stays there; the app never keeps it.

import { useCallback, useEffect, useState } from "react";
import { useSession } from "../cloud/session";
import { connect7shifts, disconnect7shifts, scheduleStatus, type ScheduleStatus } from "../cloud/schedule";
import { formatDate } from "../data/utils";
import { toast } from "../feedback";
import { t } from "../language";
import { BoldName } from "./Phrase";
import { plainError } from "../cloud/plainErrors";

export default function SevenShiftsCard() {
    const place = useSession().place;
    const [status, setStatus] = useState<ScheduleStatus | null | undefined>(undefined);   // undefined = loading
    const [open, setOpen] = useState(false);
    const [token, setToken] = useState("");
    const [locations, setLocations] = useState<{ id: number; name: string }[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        if (!place) return;
        try {
            setStatus(await scheduleStatus(place.id));
        } catch {
            setStatus(null);   // schedule.sql not run yet: show the connect option
        }
    }, [place]);
    useEffect(() => { void load(); }, [load]);

    if (!place) return null;

    async function connect(locationId?: number) {
        setBusy(true);
        setError("");
        const result = await connect7shifts(place!.id, token, locationId);
        setBusy(false);
        if ("error" in result) return setError(plainError(result.error));
        if ("locations" in result) return setLocations(result.locations);
        toast(t("7shifts connected"), { sub: t("The schedule for {place} now shows on Home.", { place: result.location }), sound: "tick" });
        setToken("");
        setLocations([]);
        setOpen(false);
        await load();
    }

    async function disconnect() {
        if (!confirm(t("Disconnect 7shifts? Also delete the access token in 7shifts (Company Settings → Developer Tools)."))) return;
        const failed = await disconnect7shifts(place!.id);
        if (failed) return setError(plainError(failed));
        await load();
    }

    return (
        <section className="card pos-card">
            <div className="card-header">
                <h2>7shifts</h2>
                {status && <span className="status status-active">{t("Connected")}</span>}
            </div>
            {status === undefined && <p className="muted small">{t("Checking…")}</p>}

            {status && (
                <>
                    <p className="small"><BoldName text={t("Tonight's crew from {place} shows on everyone's Home.")} name={status.locationName} /> {t("Connected {day}.", { day: formatDate(status.connectedAt) })}</p>
                    {status.lastError && <p className="error small">{status.lastError}</p>}
                    <button className="link-button small" onClick={disconnect}>{t("Disconnect")}</button>
                </>
            )}

            {status === null && !open && (
                <>
                    <p className="muted small">{t("See who's working tonight on Home, next to the pre-shift notes.")}</p>
                    <button className="secondary" onClick={() => setOpen(true)}>{t("Connect 7shifts")}</button>
                </>
            )}

            {status === null && open && (
                <div className="connect-steps">
                    <ol className="steps small">
                        <li><BoldName text={t("In 7shifts on the web, as an admin: {menu}.")} name="Company Settings → Developer Tools" /></li>
                        <li><BoldName text={t("Tap {button}. Name it \"Agave\" and pick yourself as the technical contact.")} name="Create Access Token" /></li>
                        <li>{t("Copy the token and paste it here.")}</li>
                    </ol>
                    {locations.length === 0 ? (
                        <form onSubmit={(e) => { e.preventDefault(); void connect(); }} className="connect-form">
                            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder={t("Paste the access token")} aria-label={t("7shifts access token")} autoComplete="off" spellCheck={false} />
                            <button type="submit" disabled={busy || token.trim().length < 20}>{t(busy ? "Checking…" : "Connect")}</button>
                        </form>
                    ) : (
                        <div className="connect-form">
                            <p className="small">{t("Which 7shifts location is {place}?", { place: place.name })}</p>
                            {locations.map((l) => (
                                <button key={l.id} className="secondary" disabled={busy} onClick={() => void connect(l.id)}>{l.name}</button>
                            ))}
                        </div>
                    )}
                    <p className="muted small">{t("Agave only reads the schedule. The token is kept on Agave's server, never on this device. Seeing shifts may need 7shifts' The Works plan.")}</p>
                    {error && <p className="error small">{error}</p>}
                    <button className="link-button small" onClick={() => { setOpen(false); setLocations([]); setError(""); }}>{t("Cancel")}</button>
                </div>
            )}
        </section>
    );
}
