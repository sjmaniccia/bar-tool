// ===== sevenshifts/index.ts =====
// Agave's 7shifts connection. Runs on Supabase's servers (a Deno "Edge Function"),
// so the 7shifts token never stays in the browser.
//
// An admin makes an access token in 7shifts (Company Settings → Developer Tools →
// Create Access Token) and pastes it into Agave once:
//
//     POST {action: "connect", barId, token, locationId?}
//         -> checks the token with 7shifts, finds the company and its locations
//            IF more than one location and none picked -> {locations} to choose from (nothing saved)
//            ELSE saves it (never sent back to the app) -> {location}
//     POST {action: "crew", barId, day}   -> {crew}: who's working that business day (any member)
//     POST {action: "disconnect", barId}  -> forgets the token here
//            (the admin should also delete the token in 7shifts; Agave can't)
//
// Every call checks the caller's sign-in. Connecting and disconnecting: owners and managers only.

import { proOnly, gmOnly } from "../_shared/scan-server.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { businessWindow, crewOf, type Person, type Role, type Shift } from "../_shared/sevenshifts.ts";

const API = "https://api.7shifts.com/v2";
const VERSION = "2026-01-01";

const env = (name: string) => Deno.env.get(name) ?? "";

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// The server's own database client: it can read the token table (Row Level Security doesn't apply)
function admin(): SupabaseClient {
    let key = env("SUPABASE_SERVICE_ROLE_KEY");
    try {
        key = JSON.parse(env("SUPABASE_SECRET_KEYS")).default ?? key;
    } catch { /* older projects only have the service role key */ }
    return createClient(env("SUPABASE_URL"), key, { auth: { persistSession: false } });
}

// Who is calling, and what's their role at this bar? (401 / 403 as a Response)
async function caller(db: SupabaseClient, req: Request, barId: string, managersOnly: boolean): Promise<string | Response> {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return json({ error: "Sign in first." }, 401);
    const { data: member } = await db.from("members").select("role").eq("bar_id", barId).eq("user_id", data.user.id).maybeSingle();
    if (!member) return json({ error: "You're not part of this place." }, 403);
    if (managersOnly && !["owner", "manager"].includes(member.role)) return json({ error: "Only owners and managers can manage the 7shifts connection." }, 403);
    return data.user.id;
}


// ===== Talking to 7shifts =====

async function get(token: string, path: string): Promise<any> {
    const res = await fetch(API + path, { headers: { Authorization: "Bearer " + token, "x-api-version": VERSION } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error("7shifts didn't accept the token. Make a new one in 7shifts (Company Settings → Developer Tools) and paste it again.");
    if (res.status === 403) throw new Error("7shifts says this account's plan can't share schedules with other apps. Check your 7shifts plan.");
    if (!res.ok) throw new Error("7shifts answered " + res.status + ".");
    return data;
}

// Every page of a list (7shifts pages with meta.cursor.next)
async function getAll(token: string, path: string, most = 20): Promise<any[]> {
    const rows: any[] = [];
    let cursor = "";
    for (let page = 0; page < most; page++) {
        const sep = path.includes("?") ? "&" : "?";
        const data = await get(token, path + sep + "limit=500" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
        rows.push(...(data.data ?? []));
        cursor = data.meta?.cursor?.next ?? "";
        if (!cursor) break;
    }
    return rows;
}

// The token's company: whoami first, the company list if that doesn't say
async function companyOf(token: string): Promise<number> {
    const me = await get(token, "/whoami").catch(() => null);
    const fromMe = me?.data?.company_id ?? me?.data?.companies?.[0]?.id;
    if (fromMe) return Number(fromMe);
    const list = await get(token, "/companies");
    const id = list?.data?.[0]?.id;
    if (!id) throw new Error("That token doesn't belong to a 7shifts company.");
    return Number(id);
}


// ===== Actions =====

async function connect(db: SupabaseClient, req: Request, body: any): Promise<Response> {
    const who = await caller(db, req, body.barId, true);
    if (who instanceof Response) return who;
    const token = String(body.token ?? "").trim();
    if (token.length < 20) return json({ error: "Paste the whole access token from 7shifts." }, 400);

    const company = await companyOf(token);
    const locations = (await getAll(token, "/company/" + company + "/locations"))
        .map((l: any) => ({ id: Number(l.id), name: String(l.name ?? ""), timeZone: String(l.timezone ?? l.time_zone ?? "America/New_York") }));
    if (locations.length === 0) return json({ error: "That 7shifts account has no locations yet." }, 400);
    const picked = locations.length === 1 ? locations[0] : locations.find((l) => l.id === Number(body.locationId));
    if (!picked) return json({ locations: locations.map((l) => ({ id: l.id, name: l.name })) });

    const { error } = await db.from("schedule_connections").upsert({
        bar_id: body.barId, provider: "7shifts", access_token: token, company_id: company,
        location_id: picked.id, location_name: picked.name, time_zone: picked.timeZone,
        connected_by: who, connected_at: new Date().toISOString(), last_error: null
    });
    if (error) throw error;
    return json({ location: picked.name });
}

async function crew(db: SupabaseClient, req: Request, body: any): Promise<Response> {
    const who = await caller(db, req, body.barId, false);
    if (who instanceof Response) return who;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.day))) return json({ error: "Which day?" }, 400);
    const { data: row } = await db.from("schedule_connections").select("*").eq("bar_id", body.barId).eq("provider", "7shifts").maybeSingle();
    if (!row) return json({ crew: [], connected: false });
    try {
        const { from, to } = businessWindow(body.day, row.time_zone);
        const base = "/company/" + row.company_id;
        const shifts: Shift[] = await getAll(row.access_token, base + "/shifts?location_id=" + row.location_id
            + "&start[gte]=" + encodeURIComponent(from) + "&start[lte]=" + encodeURIComponent(to) + "&deleted=false&draft=false");
        const ids = new Set(shifts.map((s) => s.user_id));
        const people: Person[] = ids.size === 0 ? [] : (await getAll(row.access_token, base + "/users?location_id=" + row.location_id + "&active=true"))
            .filter((u: any) => ids.has(Number(u.id)));
        const roles: Role[] = ids.size === 0 ? [] : await getAll(row.access_token, base + "/roles?location_id=" + row.location_id);
        if (row.last_error) await db.from("schedule_connections").update({ last_error: null }).eq("bar_id", body.barId).eq("provider", "7shifts");
        return json({ crew: crewOf(shifts, people, roles), connected: true });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't reach 7shifts.";
        await db.from("schedule_connections").update({ last_error: message }).eq("bar_id", body.barId).eq("provider", "7shifts");
        return json({ error: message }, 502);
    }
}

async function disconnect(db: SupabaseClient, req: Request, body: any): Promise<Response> {
    const who = await caller(db, req, body.barId, true);
    if (who instanceof Response) return who;
    await db.from("schedule_connections").delete().eq("bar_id", body.barId).eq("provider", "7shifts");
    return json({ ok: true });
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "POST only." }, 405);
    const db = admin();
    try {
        const body = await req.json();
        if (typeof body.barId !== "string") return json({ error: "Missing barId." }, 400);
        if (body.action === "connect") return (await gmOnly(db, req, String(body.barId ?? ""), "7shifts")) ?? (await proOnly(db, String(body.barId ?? ""))) ?? await connect(db, req, body);     // Agave Pro
        if (body.action === "crew") return (await proOnly(db, String(body.barId ?? ""))) ?? await crew(db, req, body);     // Agave Pro
        if (body.action === "disconnect") return (await gmOnly(db, req, String(body.barId ?? ""), "7shifts")) ?? await disconnect(db, req, body);
        return json({ error: "Unknown action." }, 400);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Something went wrong." }, 500);
    }
});
