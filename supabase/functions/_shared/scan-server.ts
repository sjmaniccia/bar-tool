// ===== scan-server.ts =====
// What the scanning functions (scan-invoice, scan-recipes, scan-waste) share. The other functions
// use its sign-in and role check (memberOf) too, so a deleted location is refused everywhere:
//     CHECK   the caller is signed in and an owner or manager of the bar
//     CONSENT they've allowed sending it to Anthropic (ai-consent.sql)
//     CLAIM   one scan from the bar's allowance (scanning.sql, recipe-scanning.sql, free-scans.sql)
//             IF the bar is at its limit, or the person or all of Agave is at a cap (security.sql)
//             -> stop before anything is sent to Claude
//     ASK     Claude to fill in a "tool" (a form with a fixed shape) from the photos
//             IF Claude can't be reached or refuses (not billed) -> give the scan back
//
// Secrets (Supabase > Edge Functions > Secrets, see SETUP-SCANNING.md):
//     ANTHROPIC_API_KEY   from the Claude Console
//     ANTHROPIC_MODEL     optional; defaults to claude-haiku-5-5

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export type ScanKind = "invoice" | "recipe" | "waste" | "typed";      // typed = words, not a photo (free-scans.sql)

const MAX_PAGE_CHARS = 7_000_000;   // about 5 MB of photo once decoded
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const env = (name: string) => Deno.env.get(name) ?? "";

export const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
};

export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

export function admin(): SupabaseClient {
    let key = env("SUPABASE_SERVICE_ROLE_KEY");
    try {
        key = JSON.parse(env("SUPABASE_SECRET_KEYS")).default ?? key;
    } catch { /* older projects only have the service role key */ }
    return createClient(env("SUPABASE_URL"), key, { auth: { persistSession: false } });
}

export interface Member {
    user_id: string;
    role: string;
    gm?: boolean;       // missing before gm.sql
}

// Who's calling, and their place on this location's team -> or the refusal to send back
//     IF no valid sign-in -> 401
//     IF they're not on the team, or the location was deleted (place-delete.sql) -> 403
// The server's database client skips Row Level Security, so every function has to ask this itself.
export async function memberOf(db: SupabaseClient, req: Request, barId: string): Promise<Member | Response> {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return json({ error: "Sign in first." }, 401);
    const { data: member } = await db.from("members").select("*, bars(deleted_at)").eq("bar_id", barId).eq("user_id", data.user.id).maybeSingle();
    const deleted = (member?.bars as { deleted_at?: string | null } | null)?.deleted_at;
    if (!member || deleted) return json({ error: "You're not part of this place." }, 403);
    return member as Member;
}

// Signed in, and an owner or manager of this bar (or one of `roles`)? -> the user's id, or the refusal to send back
export async function allowed(req: Request, barId: string, what: string, roles = ["owner", "manager"]): Promise<string | Response> {
    const member = await memberOf(admin(), req, barId);
    if (member instanceof Response) return member;
    if (!roles.includes(member.role)) return json({ error: "Only owners and managers can scan " + what + "." }, 403);
    return member.user_id;
}

// Agave Pro only (billing.sql): null = go ahead, or the refusal to send back
//     IF billing isn't set up on this project yet (no such function) -> go ahead
//     IF the plan can't be checked right now -> ask them to try again, never let it through
export async function proOnly(db: SupabaseClient, barId: string): Promise<Response | null> {
    const { data, error } = await db.rpc("bar_is_pro", { target: barId });
    if (error && ["42883", "PGRST202"].includes(error.code)) return null;
    if (error) {
        console.error("couldn't check the plan", error);
        return json({ error: "Couldn't check your plan. Try again in a minute." }, 503);
    }
    if (data !== false) return null;
    return json({ error: "This is part of Agave Pro. The owner can turn it on in Settings > Plan.", pro: true }, 402);
}

export interface Image {
    mediaType: string;
    data: string;
}

// The photos from the request, checked -> the photos, or the refusal to send back
export function readImages(body: { images?: Image[] }, max: number): Image[] | Response {
    const images = Array.isArray(body.images) ? body.images : [];
    if (images.length === 0 || images.length > max) return json({ error: max === 1 ? "Send one photo." : "Send 1 to " + max + " photos." }, 400);
    for (const image of images) {
        if (!MEDIA_TYPES.includes(image.mediaType) || typeof image.data !== "string" || image.data.length > MAX_PAGE_CHARS) {
            return json({ error: "Photos must be JPEG, PNG or WebP and under 5 MB each." }, 400);
        }
    }
    if (!env("ANTHROPIC_API_KEY")) return json({ error: "Scanning isn't set up yet: add ANTHROPIC_API_KEY in Supabase secrets." }, 500);
    return images;
}

export interface Usage {
    scan_id: number | null;
    today_count: number;
    month_count: number;
    daily_limit: number;
    monthly_limit: number;
}

// Has this person allowed sending their photos and words to Anthropic (ai-consent.sql)?
//     -> null to go ahead, or the refusal to send back
//     IF it can't be checked right now -> refuse, never let it through
async function consentNeeded(userId: string): Promise<Response | null> {
    const { data, error } = await admin().from("ai_consent").select("ai_scan_ok_at").eq("user_id", userId).maybeSingle();
    if (error) {
        console.error("couldn't check the AI permission", error);
        if (["42P01", "PGRST205"].includes(error.code)) return json({ error: "Scan permission isn't set up yet: run supabase/ai-consent.sql in the SQL Editor." }, 500);
        return json({ error: "Couldn't check your scanning permission. Try again in a minute." }, 503);
    }
    if (data?.ai_scan_ok_at) return null;
    return json({ error: "Allow AI scanning first, in Settings > AI scanning.", consent: true }, 403);
}

// Take one scan from the bar's allowance -> the usage, or the refusal to send back
//     Every scan passes through here before Claude, so the permission is checked here too
export async function claimScan(barId: string, userId: string, pages: number, kind: ScanKind): Promise<Usage | Response> {
    const refused = await consentNeeded(userId);
    if (refused) return refused;
    const args: Record<string, unknown> = { target_bar: barId, who: userId, page_count: pages };
    if (kind !== "invoice") args.scan_kind = kind;   // invoices work before recipe-scanning.sql is run
    const { data, error } = await admin().rpc("claim_scan", args);
    // A cap for one person or all of Agave (security.sql): its message is already plain English
    if (error?.code === "P0001") return json({ error: error.message }, 429);
    if (error) {
        console.error(error);
        const file = { invoice: "supabase/scanning.sql", recipe: "supabase/recipe-scanning.sql", waste: "supabase/server-limits.sql", typed: "supabase/free-scans.sql" }[kind];
        return json({ error: "Scan limits aren't set up yet: run " + file + " in the SQL Editor." }, 500);
    }
    const usage = (data as Usage[])[0];
    if (usage.scan_id === null) {
        // Out for the month? Say that first: "try again tomorrow" would be wrong
        const daily = usage.month_count < usage.monthly_limit;
        const noun = { invoice: "scans", recipe: "recipe pages", waste: "waste log scans", typed: "typed recipes" }[kind];
        // Out of recipe pages on Free -> say how to get more
        if (kind === "recipe" && !daily && (await proOnly(admin(), barId))?.status === 402) {
            return json({ error: "This location has used its " + usage.monthly_limit + " free recipe pages for this month. Get more with Agave Pro, or type recipes in by hand.", usage }, 429);
        }
        return json({
            error: daily
                ? "This location has used its " + usage.daily_limit + " " + noun + " for today. Try again tomorrow."
                : "This location has used its " + usage.monthly_limit + " " + noun + " for this month. They reset on the 1st.",
            usage
        }, 429);
    }
    return usage;
}

async function releaseScan(scanId: number) {
    const { error } = await admin().rpc("release_scan", { scan_id: scanId });
    if (error) console.error(error);
}

export interface Tool {
    name: string;
    description: string;
    input_schema: unknown;
}

// Ask Claude to fill in the tool from the photos -> what it filled in, or the refusal to send back
//     IF the call fails before Claude answers (not billed) -> the scan is given back
export async function askClaude(images: Image[], tool: Tool, instructions: string, maxTokens: number, scanId: number, what: string)
    : Promise<{ input: unknown; cutOff: boolean } | Response> {
    const request = {
        method: "POST",
        headers: {
            "x-api-key": env("ANTHROPIC_API_KEY"),
            "anthropic-version": "2023-06-01",
            "content-type": "application/json"
        },
        body: JSON.stringify({
            model: env("ANTHROPIC_MODEL") || "claude-haiku-5-5",
            max_tokens: maxTokens,
            tools: [tool],
            tool_choice: { type: "tool", name: tool.name },
            messages: [{
                role: "user",
                content: [
                    ...images.map((image) => ({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } })),
                    { type: "text", text: instructions }
                ]
            }]
        })
    };
    let res: Response;
    try {
        res = await fetch((env("ANTHROPIC_BASE_URL") || "https://api.anthropic.com") + "/v1/messages", request);
    } catch (e) {
        await releaseScan(scanId);
        throw e;
    }
    // The answer can come back garbled (an error page from somewhere in between): give the scan back
    const answer = await res.json().catch(() => null);
    if (!res.ok || answer === null) {
        console.error(answer);
        await releaseScan(scanId);
        return json({ error: "Claude couldn't read the " + what + ": " + (answer?.error?.message ?? res.status) }, 502);
    }
    const call = (answer.content ?? []).find((c: { type: string }) => c.type === "tool_use");
    if (!call) return json({ error: "Claude didn't return the " + what + ". Try again." }, 502);
    return { input: call.input, cutOff: answer.stop_reason === "max_tokens" };
}

// Connecting or disconnecting Toast, Square or 7shifts is for an owner or the GM (gm.sql), not every
// manager. -> null to go ahead, or the refusal to send back. Before gm.sql (no gm column), any
// manager still can, as before.
export async function gmOnly(db: SupabaseClient, req: Request, barId: string, what: string): Promise<Response | null> {
    const member = await memberOf(db, req, barId);
    if (member instanceof Response) return member;
    if (member.role === "owner") return null;
    if (member.role === "manager" && (member.gm === true || member.gm === undefined)) return null;
    return json({ error: "Only an owner or the GM can connect or disconnect " + what + "." }, 403);
}
