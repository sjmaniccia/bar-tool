// ===== scan.ts =====
// The app's side of invoice scanning. The photos go to the server function
// (supabase/functions/scan-invoice), which holds the Anthropic key and asks Claude
// to read them. The app never sees the key.
//
//     FOR each photo:
//         shrink it to at most 1568 px on the long side, as a JPEG
//             (phone photos are 4000+ px; that is plenty to read print and ~10x smaller)
//     IF this person hasn't allowed sending them to Anthropic -> ask first (aiConsent.ts)
//     send them all at once (one invoice can be several pages)
//     RETURN the cleaned-up invoice, or a message saying what went wrong
//
// Each place gets a number of scans a day and a month (supabase/scanning.sql). The server
// enforces them; the app only shows them, so a manager knows before taking photos.

import { supabase } from "./client";
import { allowScan, forgetPermission } from "./aiConsent";
import { currentSession } from "./session";
import { language, t } from "../language";
import { plainError } from "./plainErrors";
import type { ScannedInvoice } from "../data/invoiceScan";
import type { ScannedRecipe } from "../data/recipeScan";
import type { SortedStep } from "../data/foodGrid";

export type ScanKind = "invoice" | "recipe" | "waste";
export const MAX_RECIPE_PAGES = 30;     // photos chosen at once (each is read on its own)

export const MAX_PAGES = 4;
const MAX_SIDE = 1568;            // Claude shrinks anything bigger to this anyway

export interface ScanPage {
    mediaType: "image/jpeg";
    data: string;               // base64, without the "data:image/jpeg;base64," part
}

export interface ScanUsage {
    today: number;
    month: number;
    dailyLimit: number;
    monthlyLimit: number;
}

// declined = they said Not now to sending it to Anthropic: nothing was sent, and nothing went wrong
export interface Refused {
    ok: false;
    error: string;
    usage: ScanUsage | null;
    declined?: boolean;
}

export type ScanReply =
    | { ok: true; invoice: ScannedInvoice; warnings: string[]; usage: ScanUsage | null }
    | Refused;

interface UsageRow {
    today_count: number;
    month_count: number;
    daily_limit: number;
    monthly_limit: number;
}

function toUsage(row: UsageRow | undefined): ScanUsage | null {
    return row ? { today: row.today_count, month: row.month_count, dailyLimit: row.daily_limit, monthlyLimit: row.monthly_limit } : null;
}

// Is the place at a limit? -> the message to show, or null
export function limitReached(usage: ScanUsage | null, kind: ScanKind = "invoice"): string | null {
    if (!usage) return null;
    if (kind === "waste") {
        if (usage.month >= usage.monthlyLimit) return t("This location has used its {n} waste log scans for this month. They reset on the 1st.", { n: usage.monthlyLimit });
        if (usage.today >= usage.dailyLimit) return t("This location has used its {n} waste log scans for today. Try again tomorrow.", { n: usage.dailyLimit });
        return null;
    }
    const invoice = kind === "invoice";
    if (usage.month >= usage.monthlyLimit) return t(invoice ? "This location has used its {n} scans for this month. They reset on the 1st." : "This location has used its {n} recipe pages for this month. They reset on the 1st.", { n: usage.monthlyLimit });
    if (usage.today >= usage.dailyLimit) return t(invoice ? "This location has used its {n} scans for today. Try again tomorrow." : "This location has used its {n} recipe pages for today. Try again tomorrow.", { n: usage.dailyLimit });
    return null;
}

// How many scans the place has used (null if the limits SQL hasn't been run yet)
export async function scanUsage(placeId: string, kind: ScanKind = "invoice"): Promise<ScanUsage | null> {
    const args: Record<string, string> = { target_bar: placeId };
    if (kind !== "invoice") args.scan_kind = kind;
    const { data, error } = await supabase!.rpc("scan_usage", args);
    if (error) return null;
    return toUsage((data as UsageRow[])[0]);
}

// Photo file -> smaller JPEG, as base64
export async function shrinkPhoto(file: File): Promise<ScanPage> {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";             // see-through PNGs would turn black as JPEG
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const url = canvas.toDataURL("image/jpeg", 0.85);
    return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}

export async function scanInvoice(placeId: string, pages: ScanPage[]): Promise<ScanReply> {
    const reply = await callScanner<{ invoice: ScannedInvoice }>("scan-invoice", placeId, pages);
    return reply.ok ? { ok: true, invoice: reply.data.invoice, warnings: reply.warnings, usage: reply.usage } : reply;
}

// One line read off a paper waste log (supabase/functions/_shared/waste-scan.ts)
export interface ScannedWaste {
    date: string;
    item: string;
    quantity: number;
    unit: string;
    reason: "spill" | "comp" | "returned" | "breakage" | "expired" | "other";
    note: string;
}

export type WasteReply =
    | { ok: true; lines: ScannedWaste[]; warnings: string[]; usage: ScanUsage | null }
    | Refused;

// The photos of a waste log -> its lines (they have their own allowance, 5 a day)
export async function scanWaste(placeId: string, pages: ScanPage[]): Promise<WasteReply> {
    const reply = await callScanner<{ lines: ScannedWaste[] }>("scan-waste", placeId, pages);
    return reply.ok ? { ok: true, lines: reply.data.lines, warnings: reply.warnings, usage: reply.usage } : reply;
}

export type RecipeReply =
    | { ok: true; recipes: ScannedRecipe[]; warnings: string[]; usage: ScanUsage | null }
    | Refused;

// One recipe book page -> the recipes on it
export async function scanRecipePage(placeId: string, page: ScanPage): Promise<RecipeReply> {
    const reply = await callScanner<{ recipes: ScannedRecipe[] }>("scan-recipes", placeId, [page]);
    return reply.ok ? { ok: true, recipes: reply.data.recipes, warnings: reply.warnings, usage: reply.usage } : reply;
}

// A recipe someone typed, in English or Spanish -> the recipe in English, with their words beside it
//     typed recipes have their own allowance, on Free too (supabase/free-scans.sql)
//     quiet = a small edit being saved (readWords.ts): after a Not now, it isn't asked about again
export async function readTypedRecipe(placeId: string, typed: string, quiet = false): Promise<RecipeReply> {
    const reply = await callScanner<{ recipes: ScannedRecipe[] }>("scan-recipes", placeId, { typed, language: language() }, quiet);
    return reply.ok ? { ok: true, recipes: reply.data.recipes, warnings: reply.warnings, usage: reply.usage } : reply;
}

export type SortReply =
    | { ok: true; steps: SortedStep[]; split: boolean; usage: ScanUsage | null }
    | Refused;

// A recipe's ingredients and directions -> its steps, sorted for a grid (data/foodGrid.ts checks them)
//     uses one from the typed recipes allowance
export async function sortSteps(placeId: string, ingredients: string[], directions: string): Promise<SortReply> {
    const reply = await callScanner<{ steps: SortedStep[]; split: boolean }>("scan-recipes", placeId, { grid: { ingredients, directions } });
    return reply.ok ? { ok: true, steps: reply.data.steps ?? [], split: reply.data.split === true, usage: reply.usage } : reply;
}

type Answer<T> = { ok: true; data: T; warnings: string[]; usage: ScanUsage | null } | Refused;
type Sending = ScanPage[] | { typed: string; language: string } | { grid: { ingredients: string[]; directions: string } };

// Every scan goes through here, so this is the one place that asks before anything is sent
//     IF they haven't allowed it -> stop, nothing is sent
//     IF the server says it was turned off (on another device) -> ask again, then try once more
async function callScanner<T>(name: string, placeId: string, send: Sending, quiet = false): Promise<Answer<T>> {
    const who = currentSession().userId;
    for (let tries = 1; ; tries++) {
        const permission = await allowScan(who, quiet);
        if (!permission.ok) return { ok: false, error: permission.error, usage: null, declined: permission.declined };
        // Signed out or switched accounts while the sheet was open
        if (currentSession().userId !== who) return { ok: false, error: t("Sign in first."), usage: null };
        const reply = await askServer<T>(name, placeId, send);
        if (reply !== "not allowed") return reply;
        forgetPermission();
        if (tries === 2) return { ok: false, error: t("Allow AI scanning first, in Settings > AI scanning."), usage: null };
    }
}

// Call a scanning function -> its answer, or a message saying what went wrong
async function askServer<T>(name: string, placeId: string, send: Sending): Promise<Answer<T> | "not allowed"> {
    const { data, error } = await supabase!.functions.invoke(name, { body: { barId: placeId, ...(Array.isArray(send) ? { images: send } : send) } });
    if (!error) {
        const reply = data as T & { warnings?: string[]; usage?: UsageRow };
        return { ok: true, data: reply, warnings: (reply.warnings ?? []).map(plainError), usage: toUsage(reply.usage) };
    }
    try {
        const detail = await (error as { context?: Response }).context?.json();
        if (detail?.consent === true) return "not allowed";
        if (detail?.error) return { ok: false, error: plainError(detail.error), usage: toUsage(detail.usage) };
    } catch { /* not a JSON error body */ }
    return { ok: false, error: t("Couldn't reach the scanner. Check your connection, then try again.") + " (" + name + ": " + error.message + ")", usage: null };
}
