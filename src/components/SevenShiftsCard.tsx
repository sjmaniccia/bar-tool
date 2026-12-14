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
        if ("error" in result) return setError(result.error);
        if ("locations" in result) return setLocations(result.locations);
        toast("7shifts connected", { sub: result.location + "'s schedule now shows on Home", sound: "tick" });
        setToken("");
        setLocations([]);
        setOpen(false);
        await load();
    }

    async function disconnect() {
        if (!confirm("Disconnect 7shifts? Also delete the access token in 7shifts (Company Settings → Developer Tools).")) return;
        const failed = await disconnect7shifts(place!.id);
        if (failed) return setError(failed);
        await load();
    }

    return (
        <section className="card pos-card">
            <div className="card-header">
                <h2>7shifts</h2>
                {status && <span className="status status-active">Connected</span>}
            </div>
            {status === undefined && <p className="muted small">Checking…</p>}

            {status && (
                <>
                    <p className="small">Tonight's crew from <strong>{status.locationName}</strong> shows on everyone's Home. Connected {formatDate(status.connectedAt)}.</p>
                    {status.lastError && <p className="error small">{status.lastError}</p>}
                    <button className="link-button small" onClick={disconnect}>Disconnect</button>
                </>
            )}

            {status === null && !open && (
                <>
                    <p className="muted small">See who's working tonight on Home, next to the pre-shift notes.</p>
                    <button className="secondary" onClick={() => setOpen(true)}>Connect 7shifts</button>
                </>
            )}

            {status === null && open && (
                <div className="connect-steps">
                    <ol className="steps small">
                        <li>In 7shifts on the web, as an admin: <strong>Company Settings → Developer Tools</strong>.</li>
                        <li>Tap <strong>Create Access Token</strong>. Name it "Agave" and pick yourself as the technical contact.</li>
                        <li>Copy the token and paste it here.</li>
                    </ol>
                    {locations.length === 0 ? (
                        <form onSubmit={(e) => { e.preventDefault(); void connect(); }} className="connect-form">
                            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the access token" aria-label="7shifts access token" autoComplete="off" spellCheck={false} />
                            <button type="submit" disabled={busy || token.trim().length < 20}>{busy ? "Checking…" : "Connect"}</button>
                        </form>
                    ) : (
                        <div className="connect-form">
                            <p className="small">Which 7shifts location is {place.name}?</p>
                            {locations.map((l) => (
                                <button key={l.id} className="secondary" disabled={busy} onClick={() => void connect(l.id)}>{l.name}</button>
                            ))}
                        </div>
                    )}
                    <p className="muted small">Agave only reads the schedule. The token is kept on Agave's server, never on this device. Seeing shifts may need 7shifts' The Works plan.</p>
                    {error && <p className="error small">{error}</p>}
                    <button className="link-button small" onClick={() => { setOpen(false); setLocations([]); setError(""); }}>Cancel</button>
                </div>
            )}
        </section>
    );
}
