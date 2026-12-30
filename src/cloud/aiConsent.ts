// ===== aiConsent.ts =====
// "Is it OK to send this to Anthropic?" Asked once per person, before their first scan.
// The answer is kept on the server (supabase/ai-consent.sql), with a copy on this device.
//
//     allowScan()
//         IF this device remembers a yes -> go ahead
//         ELSE IF the server has a yes (they allowed it on another device) -> remember it, go ahead
//         ELSE -> show the sheet (components/AiConsentSheet.tsx) and wait for Allow or Not now
//     Scans asked for at the same moment share one sheet.
// Allow only counts once the server has it: the scanners check there too.

import { useSyncExternalStore } from "react";
import { t } from "../language";
import { supabase } from "./client";

const KEY = "agave.aiScanOk";       // the id of the person who allowed it here (wiped at sign-out)

// declined = they said Not now (or did a moment ago), so nothing went wrong
export type Permission = { ok: true } | { ok: false; declined: boolean; error: string };

let allowedHere: string | null = null;                  // the same as KEY, for when storage is blocked
let asking: string | null = null;                       // whose sheet is open
let answer: ((yes: boolean) => void) | null = null;
let checking: { who: string; result: Promise<Permission> } | null = null;
let saidNo = false;                                     // Not now, since the app was opened

const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };


// ===== This device's copy =====

function remembered(userId: string): boolean {
    if (allowedHere === userId) return true;
    try { return localStorage.getItem(KEY) === userId; } catch { return false; }
}

function remember(userId: string) {
    allowedHere = userId;
    try { localStorage.setItem(KEY, userId); } catch { /* storage blocked: kept until the app closes */ }
    changed();
}

// The server says no after all (turned off on another device)
export function forgetPermission() {
    allowedHere = null;
    try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
    changed();
}

// Signing out: the next person on this device gets asked for themselves
export function forgetAiConsent() {
    closeSheet(false);
    checking = null;
    saidNo = false;
    forgetPermission();
}


// ===== Asking =====

const declined = (): Permission => ({ ok: false, declined: true, error: t("Nothing was sent. To scan, allow it when Agave asks.") });

// Can this person's photos and words be sent?
//     quiet = a small edit being saved, not a scan they asked for: after a Not now, don't ask again
export async function allowScan(userId: string, quiet = false): Promise<Permission> {
    if (remembered(userId)) return { ok: true };
    if (quiet && saidNo) return declined();
    if (checking?.who === userId) return checking.result;
    const mine = { who: userId, result: check(userId) };
    checking = mine;
    try {
        return await mine.result;
    } finally {
        if (checking === mine) checking = null;
    }
}

async function check(userId: string): Promise<Permission> {
    const saved = await loadAiConsent(userId);
    if (saved === "yes") return { ok: true };
    if (saved === "not set up") return { ok: false, declined: false, error: t("Scanning isn't set up on this server yet.") };
    if (saved === "unknown") return { ok: false, declined: false, error: t("Can't reach Agave right now. Check your connection, then try again.") };
    closeSheet(false);
    const yes = await new Promise<boolean>((done) => {
        answer = done;
        asking = userId;
        changed();
    });
    if (yes) return { ok: true };
    saidNo = true;
    return declined();
}

function closeSheet(yes: boolean) {
    const tell = answer;
    answer = null;
    asking = null;
    changed();
    tell?.(yes);
}

// What the server has, and bring this device's copy in line with it
export async function loadAiConsent(userId: string): Promise<"yes" | "no" | "unknown" | "not set up"> {
    const { data, error } = await supabase!.from("ai_consent").select("ai_scan_ok_at").eq("user_id", userId).maybeSingle();
    if (error) return ["42P01", "PGRST205"].includes(error.code) ? "not set up" : "unknown";
    if (data?.ai_scan_ok_at) {
        remember(userId);
        return "yes";
    }
    forgetPermission();
    return "no";
}

async function save(userId: string, at: string | null): Promise<string | null> {
    const { error } = await supabase!.from("ai_consent").upsert({ user_id: userId, ai_scan_ok_at: at });
    return error ? t("Couldn't save that. Try again in a minute.") : null;
}

// The sheet's two buttons. Allow -> what went wrong (the sheet stays open), or null
export async function allowIt(userId: string): Promise<string | null> {
    const failed = await save(userId, new Date().toISOString());
    if (failed) return failed;
    if (asking !== userId) return null;         // signed out meanwhile
    saidNo = false;
    remember(userId);
    closeSheet(true);
    return null;
}

export function notNow() {
    closeSheet(false);
}

// The switch in Settings, turned off -> what went wrong, or null
export async function stopAiScanning(userId: string): Promise<string | null> {
    const failed = await save(userId, null);
    if (failed) return failed;
    saidNo = true;
    forgetPermission();
    return null;
}


// ===== For screens =====

export function useAsking(): string | null {
    return useSyncExternalStore(listen, () => asking);
}

export function useAiAllowed(userId: string): boolean {
    return useSyncExternalStore(listen, () => remembered(userId));
}
