// ===== pos.ts =====
// The app's side of the Square and Toast connections. The keys live on the server; this file
// only asks the server functions (supabase/functions/square, supabase/functions/toast)
// to connect, sync or disconnect.
//
//     SQUARE   "Connect Square" opens Square's approval page (OAuth)
//     TOAST    no approval page: the owner pastes read-only keys from Toast Web once
//              (Standard API access, orders:read and menus:read), and the server keeps them
//
//     SYNC   fetch from the day after the newest FINISHED Square day through today,
//            the first time the last 14 days. Each day becomes its own sales import
//            ("Square 2026-11-20"), so the Variance report can place each day between
//            the right two counts.
//            A day imported while it was still going (today) isn't finished, so the
//            next sync fetches it again and replaces it with the full day.
//
//     SWITCHED   a sync belongs to the location it was started for. IF another one is open when
//                the answer comes back, nothing is saved: those days are fetched again next time
//                that location's Sales page opens.

import { isNative, WEB_ADDRESS } from "../native";
import { supabase } from "./client";
import { whenLoaded } from "./session";
import { db } from "../data/storage";
import { deleteSalesImport, importSales } from "../data/variance";
import { today } from "../data/utils";
import { businessDay } from "../data/tonight";

export type Provider = "square" | "toast";
const NAMES: Record<Provider, string> = { square: "Square", toast: "Toast" };

export interface PosStatus {
    provider: string;
    merchantName: string;
    connectedAt: string;
    lastSyncedAt: string | null;
    lastError: string | null;
}

const prefix = (provider: Provider) => NAMES[provider] + " ";     // "Square 2026-11-20", "Toast 2026-11-20"
const FIRST_SYNC_DAYS = 14;
const MAX_DAYS_PER_SYNC = 31;

// Is Square (or Toast) connected for this place? (null = not connected)
export async function squareStatus(placeId: string): Promise<PosStatus | null> {
    return posStatus(placeId, "square");
}

export async function posStatus(placeId: string, provider: Provider): Promise<PosStatus | null> {
    const { data, error } = await supabase!.rpc("pos_status", { target_bar: placeId });
    if (error) throw error;
    const row = (data as { provider: string; merchant_name: string; connected_at: string; last_synced_at: string | null; last_error: string | null }[])
        .find((r) => r.provider === provider);
    return row ? { provider: row.provider, merchantName: row.merchant_name, connectedAt: row.connected_at, lastSyncedAt: row.last_synced_at, lastError: row.last_error } : null;
}

// Ask the server for the Square approval link, then go there
//     In the iPhone app, Square opens in Safari and comes back to the website (it can't
//     come back to the app yet); the connection is saved either way, so the app sees it
export async function connectSquare(placeId: string): Promise<string | null> {
    const returnUrl = isNative ? WEB_ADDRESS : location.origin + location.pathname;
    const result = await callFunction("square", { action: "connect", barId: placeId, returnUrl });
    if (!result.ok) return result.error;
    location.href = (result.data as { url: string }).url;
    return null;
}

export async function disconnectSquare(placeId: string): Promise<string | null> {
    return disconnectPos(placeId, "square");
}

export async function disconnectPos(placeId: string, provider: Provider): Promise<string | null> {
    const result = await callFunction(provider, { action: "disconnect", barId: placeId });
    return result.ok ? null : result.error;
}

// Toast: send the keys from Toast Web to the server once. It logs in and reads a day of
// orders to check them before saving; the app doesn't keep them.
export interface ToastKeys {
    clientId: string;
    clientSecret: string;
    locationId: string;     // the location's GUID (in Toast's email)
    host: string;           // "Copy API Access URL"; blank = the usual one
}

export async function connectToast(placeId: string, keys: ToastKeys): Promise<string | null> {
    const result = await callFunction("toast", { action: "connect", barId: placeId, ...keys });
    return result.ok ? null : result.error;
}

// "2026-11-20" + 1 -> "2026-11-21" (done in UTC so clocks changing can't skip a day)
export function addDays(date: string, days: number): string {
    return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

// The local calendar day of a moment: "2026-11-21T03:00:00Z" -> "2026-11-20" in New York
export function localDate(iso: string): string {
    const d = new Date(iso);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export interface ImportedDay {
    day: string;           // the day the sales are for
    importedOn: string;    // the local day it was imported
}

// A day is finished once it was imported on a LATER day (the bar had closed by then)
export function isFinished(d: ImportedDay): boolean {
    return d.importedOn > d.day;
}

// Which days to fetch
//     start = the day after the newest finished day, or 14 days ago the first time
//     end   = today, but at most 31 days after start (a long gap takes a few syncs)
export function daysToSync(todayDate: string, imported: ImportedDay[]): { start: string; end: string } {
    const newest = imported.filter(isFinished).reduce((a, d) => (d.day > a ? d.day : a), "");
    const start = newest ? addDays(newest, 1) : addDays(todayDate, -FIRST_SYNC_DAYS);
    const cap = addDays(start, MAX_DAYS_PER_SYNC - 1);
    return { start, end: cap < todayDate ? cap : todayDate };
}

// The days already brought in from a register, and the day each was brought in on
//     Toast counts in business days (a 1am import is still that night), Square in calendar days
export function posDays(provider: Provider = "square"): ImportedDay[] {
    const on = (iso: string) => provider === "toast" ? businessDay(new Date(iso)) : localDate(iso);
    return db.salesImports
        .filter((i) => i.name.startsWith(prefix(provider)))
        .map((i) => ({ day: i.startDate, importedOn: on(i.importedAt) }));
}

export const squareDays = () => posDays("square");

// Should the page sync by itself? Only if this browser hasn't tried for this location in the
// last hour (remembering the TRY, not the result, so a day with no sales can't cause a loop)
const lastTryKey = (placeId: string, provider: Provider) => "agave." + provider + "LastTry." + placeId;

export function syncDue(placeId: string, provider: Provider = "square"): boolean {
    try {
        return Date.now() - Number(sessionStorage.getItem(lastTryKey(placeId, provider)) ?? 0) > 3600000;
    } catch {
        return false;
    }
}

function rememberTry(placeId: string, provider: Provider) {
    try { sessionStorage.setItem(lastTryKey(placeId, provider), String(Date.now())); } catch { /* private mode: just don't auto-sync */ }
}

// Another location was opened before the sales could be saved: let this one sync again right away
function switchedAway(placeId: string, provider: Provider): string {
    try { sessionStorage.removeItem(lastTryKey(placeId, provider)); } catch { /* private mode */ }
    return "Another location was opened, so these sales weren't saved. They'll come in next time you open Sales there.";
}

export interface SyncResult {
    days: number;       // days added
    orders: number;
    message: string;
}

// Fetch the missing days from Square (or Toast) and add each as a sales import
//     FOR each day Square returns:
//         IF it's already in and finished -> skip it
//         IF it's in but wasn't finished (imported that same day) -> replace it
// Only one sync at a time for each location: a second call while one is running gets the same result
const running = new Map<string, Promise<SyncResult | string>>();

export function syncSquare(placeId: string): Promise<SyncResult | string> {
    return syncPos(placeId, "square");
}

export function syncPos(placeId: string, provider: Provider): Promise<SyncResult | string> {
    const key = provider + "/" + placeId;
    let now = running.get(key);
    if (!now) {
        now = runSync(placeId, provider).finally(() => { running.delete(key); });
        running.set(key, now);
    }
    return now;
}

async function runSync(placeId: string, provider: Provider): Promise<SyncResult | string> {
    rememberTry(placeId, provider);
    // The days to ask for come from this location's own sales, so wait for them
    if (!(await whenLoaded(placeId))) return switchedAway(placeId, provider);
    const PREFIX = prefix(provider);
    const name = NAMES[provider];
    // Toast's days are business days (before 5am it's still last night)
    const range = daysToSync(provider === "toast" ? businessDay() : today(), posDays(provider));
    const toFinished = (day: string, importedAt: string) => ({ day, importedOn: provider === "toast" ? businessDay(new Date(importedAt)) : localDate(importedAt) });

    // Square: local midnight at the start of the first day, to local midnight after the last day
    // Toast: just the business days
    const [y1, m1, d1] = range.start.split("-").map(Number);
    const [y2, m2, d2] = addDays(range.end, 1).split("-").map(Number);
    const result = await callFunction(provider, provider === "toast" ? { action: "sync", barId: placeId, start: range.start, end: range.end } : {
        action: "sync", barId: placeId,
        start: new Date(y1, m1 - 1, d1).toISOString(),
        end: new Date(y2, m2 - 1, d2).toISOString(),
        offsetMinutes: -new Date().getTimezoneOffset()
    });
    if (!result.ok) return result.error;

    // That took a few seconds: is this still the location on screen?
    if (!(await whenLoaded(placeId))) return switchedAway(placeId, provider);
    const { days, orders } = result.data as { days: { date: string; rows: { itemName: string; quantity: number; revenue: number }[] }[]; orders: number };
    let added = 0;
    for (const day of days) {
        const existing = db.salesImports.find((i) => i.name === PREFIX + day.date);
        if (existing && isFinished(toFinished(day.date, existing.importedAt))) continue;
        if (existing) deleteSalesImport(existing.id);
        if (day.rows.length === 0) continue;
        importSales(PREFIX + day.date, day.date, day.date, day.rows);
        added++;
    }
    const message = added === 0
        ? "No " + name + " sales from " + range.start + " to " + range.end + "."
        : "Updated " + added + (added === 1 ? " day" : " days") + " of " + name + " sales (" + orders + " orders), through today so far.";
    return { days: added, orders, message };
}

// Call the server function; turn its errors into a message
type Reply = { ok: true; data: unknown } | { ok: false; error: string };

async function callFunction(provider: Provider, body: Record<string, unknown>): Promise<Reply> {
    const { data, error } = await supabase!.functions.invoke(provider, { body });
    if (!error) return { ok: true, data };
    try {
        const detail = await (error as { context?: Response }).context?.json();
        if (detail?.error) return { ok: false, error: detail.error };
    } catch { /* not a JSON error body */ }
    return { ok: false, error: "Couldn't reach the " + NAMES[provider] + " connection. Is the server function deployed? (" + error.message + ")" };
}
