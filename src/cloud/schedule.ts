// ===== schedule.ts =====
// The 7shifts connection, from the app's side (the token itself only lives on the server:
// supabase/functions/sevenshifts, supabase/schedule.sql).
//     scheduleStatus   connected or not, and which location
//     connect7shifts   send the pasted token once; if the account has several locations, pick one
//     crewOn           who's working a business day (anyone at the location can see this)

import { supabase } from "./client";

export interface ScheduleStatus {
    locationName: string;
    connectedAt: string;
    lastError: string | null;
}

export interface CrewMember {
    name: string;
    email: string;
    role: string;
    start: string;
    end: string;
    close: boolean;
}

type Reply = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

async function call(body: Record<string, unknown>): Promise<Reply> {
    const { data, error } = await supabase!.functions.invoke("sevenshifts", { body });
    if (!error) return { ok: true, data };
    try {
        const detail = await (error as { context?: Response }).context?.json();
        if (detail?.error) return { ok: false, error: detail.error };
    } catch { /* not a JSON error body */ }
    return { ok: false, error: "Couldn't reach the 7shifts connection. Is the server function deployed? (" + error.message + ")" };
}

export async function scheduleStatus(placeId: string): Promise<ScheduleStatus | null> {
    const { data, error } = await supabase!.rpc("schedule_status", { target_bar: placeId });
    if (error) throw error;
    const row = (data as { provider: string; location_name: string; connected_at: string; last_error: string | null }[])[0];
    return row ? { locationName: row.location_name, connectedAt: row.connected_at, lastError: row.last_error } : null;
}

// Returns an error, the locations to pick from, or the connected location's name
export async function connect7shifts(placeId: string, token: string, locationId?: number):
    Promise<{ error: string } | { locations: { id: number; name: string }[] } | { location: string }> {
    const result = await call({ action: "connect", barId: placeId, token, locationId });
    if (!result.ok) return { error: result.error };
    return result.data as { locations: { id: number; name: string }[] } | { location: string };
}

export async function disconnect7shifts(placeId: string): Promise<string | null> {
    const result = await call({ action: "disconnect", barId: placeId });
    return result.ok ? null : result.error;
}

export async function crewOn(placeId: string, day: string): Promise<CrewMember[] | null> {
    const result = await call({ action: "crew", barId: placeId, day });
    if (!result.ok) return null;
    return result.data.connected ? (result.data.crew as CrewMember[]) : null;
}

// "4pm", "4:30pm", "close"
export function timeLabel(iso: string): string {
    const d = new Date(iso);
    const h = d.getHours(), m = d.getMinutes();
    return (h % 12 === 0 ? 12 : h % 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (h < 12 ? "am" : "pm");
}
