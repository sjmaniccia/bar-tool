// ===== toast/index.ts =====
// Agave's Toast connection. Runs on Supabase's servers (a Deno "Edge Function"),
// so the Toast keys never stay in the browser.
//
// Toast has no "approve Agave" page like Square. The owner makes read-only keys in
// Toast Web ("Standard API access") and pastes them into Agave once:
//
//     POST {action: "connect", barId, clientId, clientSecret, locationId, host}
//         -> logs in to Toast and reads one day of orders to prove the keys work,
//            THEN saves them (never sent back to the app)
//     POST {action: "sync", barId, start, end}     -> {days}: sales per business day, start..end
//     POST {action: "refunds", barId, start, end}  -> {nights}: nights with a refund made on those
//            days (at most 7), so the app can fetch them again. See _shared/toast-refunds.ts
//     POST {action: "disconnect", barId}           -> forgets the keys here
//            (the owner should also delete the keys in Toast Web; Agave can't)
//
// Every call checks the caller's sign-in and role (owner or manager).
// No secrets of Agave's own: each bar brings its own Toast keys.

import { proOnly, gmOnly } from "../_shared/scan-server.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { isGuid, salesByDay, toastDate, toastHost, type ToastOrder } from "../_shared/toast-orders.ts";
import { MAX_REFUND_DAYS, refundedNights, type ToastGet } from "../_shared/toast-refunds.ts";

const PAGE_SIZE = 100;
const MAX_DAYS = 31;
const PAUSE_MS = 250;       // between Toast calls: Toast limits how fast a location can be read

const env = (name: string) => Deno.env.get(name) ?? "";

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// The server's own database client: it can read the keys table (Row Level Security doesn't apply)
function admin(): SupabaseClient {
    let key = env("SUPABASE_SERVICE_ROLE_KEY");
    try {
        key = JSON.parse(env("SUPABASE_SECRET_KEYS")).default ?? key;
    } catch { /* older projects only have the service role key */ }
    return createClient(env("SUPABASE_URL"), key, { auth: { persistSession: false } });
}

// Who is calling, and can they manage this bar's POS?
//     IF no valid sign-in -> 401
//     IF not an owner or manager of the bar -> 403
async function requireManager(db: SupabaseClient, req: Request, barId: string): Promise<string | Response> {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return json({ error: "Sign in first." }, 401);
    const { data: member } = await db.from("members").select("role").eq("bar_id", barId).eq("user_id", data.user.id).maybeSingle();
    if (!member || !["owner", "manager"].includes(member.role)) return json({ error: "Only owners and managers can manage the Toast connection." }, 403);
    return data.user.id;
}


// ===== Talking to Toast =====

// Log in with the keys: a token good for about a day
async function login(host: string, clientId: string, clientSecret: string): Promise<{ token: string; expiresAt: string }> {
    const res = await fetch(host + "/authentication/v1/authentication/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, clientSecret, userAccessType: "TOAST_MACHINE_CLIENT" })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token?.accessToken) {
        throw new Error(res.status === 401 || res.status === 400
            ? "Toast didn't accept the Client ID and secret. Copy them again from Toast Web."
            : "Toast login failed (" + res.status + ").");
    }
    const seconds = Number(data.token.expiresIn ?? 3600);
    return { token: data.token.accessToken, expiresAt: new Date(Date.now() + (seconds - 300) * 1000).toISOString() };
}

// Every order of one business day ("20261120"), page by page
async function ordersForDay(host: string, token: string, locationId: string, day: string): Promise<ToastOrder[]> {
    const all: ToastOrder[] = [];
    let waits = 0;
    for (let page = 1; page <= 50; page++) {
        const url = host + "/orders/v2/ordersBulk?businessDate=" + day + "&pageSize=" + PAGE_SIZE + "&page=" + page;
        const res = await fetch(url, { headers: { "Authorization": "Bearer " + token, "Toast-Restaurant-External-ID": locationId } });
        if (res.status === 401 || res.status === 403) {
            throw new Error("Toast says these keys can't read orders for that location. In Toast Web, check the keys include orders:read and this location.");
        }
        if (res.status === 429 && waits < 5) {
            waits++;
            await sleep(2000 * waits);      // too fast: wait longer each time, then try this page again
            page--;
            continue;
        }
        if (!res.ok) throw new Error("Toast orders: " + res.status);
        const orders = await res.json() as ToastOrder[];
        all.push(...orders);
        if (orders.length < PAGE_SIZE) break;
        await sleep(PAUSE_MS);
    }
    return all;
}

// Ask Toast for one thing at a time (payments, an order)
//     IF Toast doesn't have it -> null
//     IF we're going too fast -> wait longer each time, then try again
function askToast(host: string, token: string, locationId: string): ToastGet {
    return async (path) => {
        for (let waits = 1; ; waits++) {
            const res = await fetch(host + path, { headers: { "Authorization": "Bearer " + token, "Toast-Restaurant-External-ID": locationId } });
            if (res.ok) return await res.json();
            if (res.status === 404) return null;
            if (res.status !== 429 || waits > 5) throw new Error("Toast refunds: " + res.status);
            await sleep(2000 * waits);
        }
    };
}

// The saved login, or a new one IF it's used up (they last about a day)
async function tokenFor(db: SupabaseClient, conn: { bar_id: string; access_token: string; expires_at: string | null; api_host: string; client_id: string; client_secret: string }): Promise<string> {
    if (conn.expires_at && Date.parse(conn.expires_at) >= Date.now()) return conn.access_token;
    const fresh = await login(conn.api_host, conn.client_id, conn.client_secret);
    await db.from("pos_connections").update({ access_token: fresh.token, expires_at: fresh.expiresAt })
        .eq("bar_id", conn.bar_id).eq("provider", "toast");
    return fresh.token;
}

// "2026-11-20" + 1 -> "2026-11-21"
function addDays(date: string, days: number): string {
    return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}


// ===== Connect: check the keys work, then keep them =====
async function connect(db: SupabaseClient, req: Request, body: { barId: string; clientId?: string; clientSecret?: string; locationId?: string; host?: string }) {
    const user = await requireManager(db, req, body.barId);
    if (user instanceof Response) return user;
    const clientId = (body.clientId ?? "").trim();
    const clientSecret = (body.clientSecret ?? "").trim();
    const locationId = (body.locationId ?? "").trim();
    // TOAST_BASE_URL is only for testing against a stand-in Toast; leave it unset
    const host = env("TOAST_BASE_URL") || toastHost(body.host ?? "");
    if (!clientId || !clientSecret) return json({ error: "Paste the Client ID and the Client secret from Toast Web." }, 400);
    if (!isGuid(locationId)) return json({ error: "The location ID looks like a1b2c3d4-e5f6-… (36 characters). It's in the email Toast sent when the keys were made." }, 400);
    if (!host) return json({ error: "That API address isn't a Toast one. Leave it blank for the usual one." }, 400);

    try {
        const { token, expiresAt } = await login(host, clientId, clientSecret);
        // Read yesterday's orders: proves the keys reach this location's orders
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        await ordersForDay(host, token, locationId, toastDate(yesterday));
        const { error } = await db.from("pos_connections").upsert({
            bar_id: body.barId, provider: "toast", merchant_id: locationId, merchant_name: "",
            client_id: clientId, client_secret: clientSecret, api_host: host,
            access_token: token, refresh_token: null, expires_at: expiresAt,
            connected_by: user, connected_at: new Date().toISOString(), last_error: null
        });
        if (error) throw error;
        return json({ ok: true });
    } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
}

// ===== Sync: sales per business day, start..end =====
//     Log in again IF the saved login is used up (they last about a day)
//     FOR each day: page through that business day's orders
async function sync(db: SupabaseClient, req: Request, body: { barId: string; start: string; end: string }) {
    const user = await requireManager(db, req, body.barId);
    if (user instanceof Response) return user;
    const { data: conn } = await db.from("pos_connections").select("*").eq("bar_id", body.barId).eq("provider", "toast").maybeSingle();
    if (!conn) return json({ error: "Toast isn't connected for this bar." }, 404);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.start) || !/^\d{4}-\d{2}-\d{2}$/.test(body.end) || body.end < body.start) {
        return json({ error: "Pick the days to sync (start and end)." }, 400);
    }

    try {
        const token = await tokenFor(db, conn);

        const orders: ToastOrder[] = [];
        let day = body.start;
        for (let n = 0; n < MAX_DAYS && day <= body.end; n++) {
            orders.push(...await ordersForDay(conn.api_host, token, conn.merchant_id, toastDate(day)));
            day = addDays(day, 1);
            await sleep(PAUSE_MS);
        }

        const days = salesByDay(orders);
        await db.from("pos_connections").update({ last_synced_at: new Date().toISOString(), last_error: null })
            .eq("bar_id", body.barId).eq("provider", "toast");
        return json({ days, orders: days.reduce((sum, d) => sum + d.orders, 0) });
    } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await db.from("pos_connections").update({ last_error: message }).eq("bar_id", body.barId).eq("provider", "toast");
        return json({ error: message }, 502);
    }
}

// ===== Refunds: which nights had money given back on these days =====
//     IF it fails, only the app hears about it: the connection itself still brings in sales
async function refunds(db: SupabaseClient, req: Request, body: { barId: string; start: string; end: string }) {
    const user = await requireManager(db, req, body.barId);
    if (user instanceof Response) return user;
    const { data: conn } = await db.from("pos_connections").select("*").eq("bar_id", body.barId).eq("provider", "toast").maybeSingle();
    if (!conn) return json({ error: "Toast isn't connected for this bar." }, 404);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.start) || !/^\d{4}-\d{2}-\d{2}$/.test(body.end) || body.end < body.start || body.end > addDays(body.start, MAX_REFUND_DAYS - 1)) {
        return json({ error: "Pick up to " + MAX_REFUND_DAYS + " days to check." }, 400);
    }
    try {
        const days: string[] = [];
        for (let day = body.start; day <= body.end; day = addDays(day, 1)) days.push(day);
        return json({ nights: await refundedNights(days, askToast(conn.api_host, await tokenFor(db, conn), conn.merchant_id)) });
    } catch (e) {
        console.error(e);
        return json({ error: e instanceof Error ? e.message : String(e) }, 502);
    }
}

// ===== Disconnect: forget the keys =====
async function disconnect(db: SupabaseClient, req: Request, body: { barId: string }) {
    const user = await requireManager(db, req, body.barId);
    if (user instanceof Response) return user;
    await db.from("pos_connections").delete().eq("bar_id", body.barId).eq("provider", "toast");
    return json({ ok: true });
}


// ===== Router =====
Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "POST only." }, 405);
    const db = admin();
    try {
        const body = await req.json();
        if (typeof body.barId !== "string") return json({ error: "Missing barId." }, 400);
        if (body.action === "connect") return (await gmOnly(db, req, String(body.barId ?? ""), "Toast")) ?? (await proOnly(db, String(body.barId ?? ""))) ?? await connect(db, req, body);     // Agave Pro
        if (body.action === "sync") return (await proOnly(db, String(body.barId ?? ""))) ?? await sync(db, req, body);     // Agave Pro
        if (body.action === "refunds") return (await proOnly(db, String(body.barId ?? ""))) ?? await refunds(db, req, body);     // Agave Pro
        if (body.action === "disconnect") return (await gmOnly(db, req, String(body.barId ?? ""), "Toast")) ?? await disconnect(db, req, body);
        return json({ error: "Unknown action." }, 400);
    } catch (e) {
        console.error(e);
        return json({ error: e instanceof Error ? e.message : "Something went wrong." }, 500);
    }
});
