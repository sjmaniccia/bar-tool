// ===== pos.ts =====
// The app's side of the Square and Toast connections. The keys live on the server; this file
// only asks the server functions (supabase/functions/square, supabase/functions/toast)
// to connect, sync or disconnect.
//
//     SQUARE   "Connect Square" opens Square's approval page (OAuth)
//     TOAST    no approval page: the owner pastes read-only keys from Toast Web once
//              (Standard API access, orders:read and menus:read), and the server keeps them
//
//     SYNC   fetch the days that are missing, through today. Each day becomes its own sales
//            report ("Square 2026-11-20"), so the Variance report can place each day between
//            the right two counts. Which days, and how they're saved: data/registerDays.ts
//
//     LATE REFUNDS   Toast only: after the sales are saved, look for refunds on nights already
//            here (data/lateRefunds.ts). IF that fails, the sales still count as synced.
//
//     SWITCHED   a sync belongs to the location it was started for. IF another one is open when
//                the answer comes back, nothing is saved: those days are fetched again next time
//                that location's Sales page opens.

import { isNative, WEB_ADDRESS } from "../native";
import { supabase } from "./client";
import { whenLoaded } from "./session";
import { addDays, mergeDays, planSync, REGISTER_NAMES, saveDays, squareWindows, type Register, type RegisterDay } from "../data/registerDays";
import { nightsToCheck, refundDays, refundsChecked, saveLateRefunds, type RefundedNight } from "../data/lateRefunds";
import { businessDay } from "../data/tonight";
import { t } from "../language";
import { plainError } from "./plainErrors";
import { formatDate } from "../data/utils";

export type Provider = Register;
const NAMES = REGISTER_NAMES;

export interface PosStatus {
    provider: string;
    merchantName: string;
    connectedAt: string;
    lastSyncedAt: string | null;
    lastError: string | null;
}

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
//     Square sends them back to the website, which finishes it (squareReturn.ts)
//     In the iPhone app, Square opens in Safari and comes back to the website there (it can't
//     come back to the app yet), so they may have to sign in to Agave in Safari once
export async function connectSquare(placeId: string): Promise<string | null> {
    const returnUrl = isNative ? WEB_ADDRESS : location.origin + location.pathname;
    const result = await callFunction("square", { action: "connect", barId: placeId, returnUrl });
    if (!result.ok) return result.error;
    location.href = (result.data as { url: string }).url;
    return null;
}

// Back from Square: the server trades the code for keys -> the location it's for, or what went wrong
export async function finishSquare(code: string, state: string): Promise<{ barId: string } | { error: string }> {
    const result = await callFunction("square", { action: "finish", code, state });
    return result.ok ? { barId: String((result.data as { barId?: string }).barId) } : { error: result.error };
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
    return t("Another location was opened, so these sales weren't saved. They'll come in next time you open Sales there.");
}

export interface SyncResult {
    days: number;       // days added
    orders: number;
    message: string;
}

// Fetch the missing days from Square (or Toast) and save each as a sales report
//     IF Square doesn't have all the sales an old report has -> that report is kept,
//         and the sync runs once more for the days after it
//     IF that didn't reach today (a long gap, or the bar was closed for a season) -> carry on with
//         the next month until it does, even when a month had no sales at all
// Only one sync at a time for each location: a second call while one is running gets the same result
const MAX_STRETCHES = 24;       // a month each: two years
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
    const name = NAMES[provider];
    const total = { added: 0, orders: 0, redone: false, from: "", to: "" };
    let next = "";              // where the next stretch starts ("" = wherever the reports say)
    let short = 0;
    for (let stretch = 0; stretch < MAX_STRETCHES; stretch++) {
        const plan = planSync(provider, new Date(), next);
        // Toast takes days; Square takes moments (two lots IF the clocks changed in between)
        const asks: Record<string, unknown>[] = provider === "toast" ? [{ start: plan.start, end: plan.end }] : squareWindows(plan);
        const answers: RegisterDay[][] = [];
        let orders = 0;
        for (const ask of asks) {
            const result = await callFunction(provider, { action: "sync", barId: placeId, ...ask });
            if (!result.ok) return plainError(result.error);
            const data = result.data as { days: RegisterDay[]; orders: number };
            answers.push(data.days);
            orders += data.orders;
        }

        // That took a few seconds: is this still the location on screen?
        if (!(await whenLoaded(placeId))) return switchedAway(placeId, provider);
        const saved = saveDays(provider, plan, mergeDays(answers));
        if (saved === "short") {
            if (++short > 1) break;
            continue;
        }
        total.added += saved.added;
        total.orders += orders;
        total.redone ||= saved.redone;
        total.from ||= plan.start;
        total.to = plan.end;
        if (plan.end < businessDay() && stretch < MAX_STRETCHES - 1) {
            next = addDays(plan.end, 1);
            continue;
        }

        const message = total.added === 0
            ? t("No {register} sales from {from} to {to}.", { register: name, from: formatDate(total.from), to: formatDate(total.to) })
            : t(total.added === 1 ? "Updated 1 day of {register} sales ({orders} orders), through today so far." : "Updated {n} days of {register} sales ({orders} orders), through today so far.", { n: total.added, register: name, orders: total.orders })
                + (total.redone ? " " + t("Sales after midnight now count on the night before.") : "");
        const late = provider === "toast" ? await lateRefunds(placeId) : "";
        return { days: total.added, orders: total.orders, message: message + late };
    }
    return t("Couldn't update {register} sales. Try Sync now again.", { register: name });
}

// Refunds made after a night was brought in -> a sentence for the sync message ("" = nothing new)
//     FOR each week to check: ask which nights had refunds
//     FOR each of those nights that's here: ask for its sales again, and save only the refunds
//     IF anything goes wrong -> say so; the next sync checks the same days again
async function lateRefunds(placeId: string): Promise<string> {
    const failed = " " + t("Couldn't check for late refunds. The next sync will try again.");
    const days = refundDays();
    const found: RefundedNight[] = [];
    for (const week of days.weeks) {
        const result = await callFunction("toast", { action: "refunds", barId: placeId, ...week });
        if (!result.ok) return failed;
        found.push(...(result.data as { nights: RefundedNight[] }).nights);
    }
    // Before every look at the sales and every save: is this still the location on screen?
    if (!(await whenLoaded(placeId))) return checkAgainLater(placeId);
    let changed = 0;
    for (const { start, end } of nightsToCheck(found)) {
        const result = await callFunction("toast", { action: "sync", barId: placeId, start, end });
        if (!(await whenLoaded(placeId))) return checkAgainLater(placeId);
        if (!result.ok) return failed;
        changed += saveLateRefunds(start, end, (result.data as { days: RegisterDay[] }).days);
    }
    refundsChecked(days.through);
    if (changed === 0) return "";
    return " " + t(changed === 1 ? "1 earlier night updated for refunds." : "{n} earlier nights updated for refunds.", { n: changed });
}

function checkAgainLater(placeId: string): string {
    switchedAway(placeId, "toast");
    return "";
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
    return { ok: false, error: t("Couldn't reach the {register} connection. Check your connection, then try again.", { register: NAMES[provider] }) + " (" + error.message + ")" };
}
