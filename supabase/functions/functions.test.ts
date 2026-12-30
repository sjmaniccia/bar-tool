// ===== functions.test.ts =====
// The server functions themselves, run against a stand-in database and stand-in Square, Apple,
// Resend and Claude: who gets in, what's refused, and what happens when something can't be reached.

import { beforeEach, describe, expect, test, vi } from "vitest";

type Row = Record<string, any>;

// One small database: tables of rows, plus answers for the database functions
const db = vi.hoisted(() => ({
    tables: {} as Record<string, Record<string, any>[]>,
    rpc: {} as Record<string, (args: any) => { data?: unknown; error?: { code?: string; message?: string } | null }>,
    calls: [] as { name: string; args: any }[],
    env: {} as Record<string, string>,
    handler: null as null | ((req: Request) => Promise<Response>)
}));

vi.mock("@supabase/supabase-js", () => {
    // from("x").select().eq().is()... keeps the matching rows, then changes or returns them
    function query(table: string) {
        const tests: ((r: Row) => boolean)[] = [];
        let change: ((rows: Row[]) => void) | null = null;
        const run = () => {
            const rows = (db.tables[table] ??= []).filter((r) => tests.every((ok) => ok(r)));
            const found = rows.map((r) => ({ ...r, ...(table === "members" ? { bars: (db.tables.bars ?? []).find((b) => b.id === r.bar_id) ?? null } : {}) }));
            change?.(rows);
            return found;
        };
        const q: Row = {
            select: () => q,
            eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
            is: (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q; },
            in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
            gte: () => q,
            update: (to: Row) => { change = (rows) => rows.forEach((r) => Object.assign(r, to)); return q; },
            delete: () => { change = (rows) => { db.tables[table] = db.tables[table].filter((r) => !rows.includes(r)); }; return q; },
            insert: (row: Row) => { change = () => { db.tables[table].push({ created_at: new Date().toISOString(), ...row }); }; return q; },
            upsert: (row: Row) => { change = () => { db.tables[table].push(row); }; return q; },
            maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
            single: async () => ({ data: run()[0] ?? null, error: null }),
            then: (done: (r: unknown) => void) => { const data = run(); done({ data, count: data.length, error: null }); }
        };
        return q;
    }
    return {
        createClient: () => ({
            auth: { getUser: async (token: string) => (token && token !== "Bearer" ? { data: { user: { id: token, email: token + "@bar.com" } }, error: null } : { data: { user: null }, error: { message: "no" } }) },
            from: query,
            rpc: async (name: string, args: unknown) => {
                db.calls.push({ name, args });
                return { data: null, error: null, ...(db.rpc[name]?.(args) ?? {}) };
            }
        })
    };
});

// Stripe: no plans yet, and it writes down the checkout pages it's asked for
const stripe = vi.hoisted(() => ({ made: [] as unknown[] }));
vi.mock("npm:stripe@17", () => ({
    default: class {
        static createFetchHttpClient() { return null; }
        customers = { create: async () => { stripe.made.push("customer"); return { id: "cus_1" }; } };
        subscriptions = { list: async () => ({ data: [] }) };
        checkout = { sessions: { list: async () => ({ data: [] }), create: async (page: unknown) => { stripe.made.push(page); return { url: "https://checkout.stripe.com/x" }; } } };
    }
}));

vi.stubGlobal("Deno", { env: { get: (name: string) => db.env[name] }, serve: (run: typeof db.handler) => { db.handler = run; } });

const load: Record<string, () => Promise<unknown>> = {
    billing: () => import("./billing/index.ts"),
    square: () => import("./square/index.ts"),
    toast: () => import("./toast/index.ts"),
    sevenshifts: () => import("./sevenshifts/index.ts"),
    "push-alerts": () => import("./push-alerts/index.ts"),
    "invoice-copy": () => import("./invoice-copy/index.ts"),
    "send-feedback": () => import("./send-feedback/index.ts"),
    "scan-waste": () => import("./scan-waste/index.ts"),
    "scan-invoice": () => import("./scan-invoice/index.ts"),
    "scan-recipes": () => import("./scan-recipes/index.ts")
};
const handlers: Record<string, NonNullable<typeof db.handler>> = {};

async function call(name: string, who: string, body: unknown) {
    if (!handlers[name]) { await load[name](); handlers[name] = db.handler!; }
    const res = await handlers[name](new Request("https://x.supabase.co/functions/v1/" + name, {
        method: "POST", headers: { Authorization: "Bearer " + who }, body: JSON.stringify(body)
    }));
    return { status: res.status, body: await res.json() };
}

// What the outside world answers, by address
let world: (url: string, init?: RequestInit) => Promise<Response> | Response;
const sent: { url: string; body: any }[] = [];
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent.length = 0;
    stripe.made.length = 0;
    world = () => ok({});
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        sent.push({ url: String(url), body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
        return world(String(url), init);
    });
    db.calls.length = 0;
    db.env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", APP_URLS: "https://www.getagaveapp.com/", RESEND_API_KEY: "r", INVOICE_FROM: "Agave <i@a.com>", ANTHROPIC_API_KEY: "a" };
    db.rpc = {
        bar_is_pro: () => ({ data: true }),
        claim_emails: () => ({ data: true }),
        claim_scan: () => ({ data: [{ scan_id: 7, today_count: 1, month_count: 1, daily_limit: 5, monthly_limit: 60 }] })
    };
    db.tables = {
        ai_consent: ["owner", "manager", "staff"].map((user_id) => ({ user_id, ai_scan_ok_at: "2026-12-29" })),
        bars: [{ id: "bar", name: "Anchor", deleted_at: null }, { id: "gone", name: "Gone", deleted_at: "2026-12-01" }],
        members: ["bar", "gone"].flatMap((bar_id) => [
            { bar_id, user_id: "owner", role: "owner", email: "owner@bar.com" }, { bar_id, user_id: "owner2", role: "owner", email: "owner2@bar.com" },
            { bar_id, user_id: "manager", role: "manager", gm: false, email: "m@bar.com" }, { bar_id, user_id: "staff", role: "staff", gm: false, email: "s@bar.com" }
        ])
    };
});

describe("a deleted location is refused everywhere", () => {
    test.each([
        ["square", "sync"], ["square", "connect"], ["square", "disconnect"],
        ["toast", "sync"], ["toast", "refunds"], ["toast", "disconnect"],
        ["sevenshifts", "crew"], ["sevenshifts", "disconnect"], ["push-alerts", ""]
    ])("%s %s", async (name, action) => {
        expect((await call(name, "owner", { action, barId: "gone", returnUrl: "https://www.getagaveapp.com/", start: "2026-12-01", end: "2026-12-01", day: "2026-12-01" })).status).toBe(403);
        expect(sent).toEqual([]);
    });

    test("and so is someone who isn't on the team", async () => {
        expect((await call("sevenshifts", "stranger", { action: "crew", barId: "bar", day: "2026-12-01" })).status).toBe(403);
        expect((await call("square", "staff", { action: "sync", barId: "bar" })).status).toBe(403);
        expect((await call("square", "manager", { action: "connect", barId: "bar", returnUrl: "https://www.getagaveapp.com/" })).status).toBe(403);     // owner or GM
    });
});

describe("connecting Square", () => {
    async function approve() {
        const { body } = await call("square", "owner", { action: "connect", barId: "bar", returnUrl: "https://www.getagaveapp.com/" });
        const state = new URL(body.url).searchParams.get("state")!;
        const res = await handlers.square(new Request("https://x.supabase.co/functions/v1/square?code=abc&state=" + state));
        return { state, to: res.headers.get("location")! };
    }
    const keys = (url: string) => ok(url.endsWith("/oauth2/token") ? { access_token: "secret", merchant_id: "m" } : { merchant: [{ business_name: "Anchor" }] });

    test("the one who tapped Connect finishes it, once", async () => {
        world = keys;
        const { state, to } = await approve();
        expect(to).toBe("https://www.getagaveapp.com/#/sales?square=finish&code=abc&state=" + state);
        expect(db.tables.pos_connections ?? []).toEqual([]);          // nothing saved until they're back, signed in
        expect(await call("square", "owner", { action: "finish", code: "abc", state })).toEqual({ status: 200, body: { barId: "bar" } });
        expect(db.tables.pos_connections).toMatchObject([{ bar_id: "bar", access_token: "secret", connected_by: "owner" }]);
        expect((await call("square", "owner", { action: "finish", code: "abc", state })).status).toBe(400);
    });

    test("anyone else who approves the link is refused, and their code is never used", async () => {
        world = keys;
        const { state } = await approve();
        expect((await call("square", "victim", { action: "finish", code: "abc", state })).status).toBe(403);
        expect(sent).toEqual([]);
        expect(db.tables.pos_connections ?? []).toEqual([]);
        expect((await call("square", "owner", { action: "finish", code: "abc", state })).status).toBe(400);       // and the link is dead
        expect((await call("square", "", { action: "finish", code: "abc", state })).status).toBe(401);
    });

    test("too late, or no longer the owner: refused", async () => {
        world = keys;
        const late = await approve();
        db.tables.oauth_states[0].created_at = new Date(Date.now() - 16 * 60000).toISOString();
        expect((await call("square", "owner", { action: "finish", code: "abc", state: late.state })).status).toBe(400);
        const { state } = await approve();
        db.tables.members[0].role = "staff";
        expect((await call("square", "owner", { action: "finish", code: "abc", state })).status).toBe(403);
        expect(sent).toEqual([]);
    });

    test("never sends anyone to a page that isn't Agave", async () => {
        expect((await call("square", "owner", { action: "connect", barId: "bar", returnUrl: "https://www.getagaveapp.com.evil.example/" })).status).toBe(400);
    });
});

describe("the switch for selling Pro", () => {
    const buy = () => call("billing", "owner", { action: "checkout", barId: "bar", interval: "month" });
    test("off unless it says yes: checkout is refused and no Stripe customer is made", async () => {
        db.env.STRIPE_SECRET_KEY = "rk_test_x";
        for (const off of [undefined, "", "no", "false"]) {
            if (off === undefined) delete db.env.PAYMENTS_OPEN; else db.env.PAYMENTS_OPEN = off;
            expect((await call("billing", "owner", { action: "selling" })).body).toEqual({ open: false });
            expect((await buy()).status).toBe(503);
        }
        expect(stripe.made).toEqual([]);
    });

    test("on: checkout opens with the price they picked, for owners only", async () => {
        Object.assign(db.env, { STRIPE_SECRET_KEY: "rk_test_x", PAYMENTS_OPEN: " Yes ", STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y" });
        expect((await call("billing", "owner", { action: "selling" })).body).toEqual({ open: true });
        expect((await call("billing", "manager", { action: "checkout", barId: "bar", interval: "month" })).status).toBe(403);
        expect(await buy()).toEqual({ status: 200, body: { url: "https://checkout.stripe.com/x" } });
        expect(stripe.made).toMatchObject(["customer", { line_items: [{ price: "price_m", quantity: 1 }] }]);
    });
});

describe("Agave Pro check", () => {
    const sync = () => call("square", "owner", { action: "sync", barId: "bar" });
    test("Free is refused; a check that fails is refused too; no billing set up goes ahead", async () => {
        db.rpc.bar_is_pro = () => ({ data: false });
        expect((await sync()).status).toBe(402);
        db.rpc.bar_is_pro = () => ({ error: { code: "57014", message: "timeout" } });
        expect((await sync()).status).toBe(503);
        db.rpc.bar_is_pro = () => ({ error: { code: "PGRST202", message: "no function" } });
        expect((await sync()).status).toBe(404);        // got through: Square just isn't connected
    });
});

describe("scanning", () => {
    const images = [{ mediaType: "image/jpeg", data: "abcd" }];
    const released = () => db.calls.filter((c) => c.name === "release_scan").length;

    test("staff waste logs use their own allowance", async () => {
        world = () => ok({ content: [{ type: "tool_use", input: { lines: [] } }] });
        expect((await call("scan-waste", "staff", { barId: "bar", images })).status).toBe(200);
        expect(db.calls.find((c) => c.name === "claim_scan")!.args).toMatchObject({ scan_kind: "waste" });
        expect(released()).toBe(0);
    });

    test.each([
        ["scan-invoice", { images }], ["scan-waste", { images }], ["scan-recipes", { images }],
        ["scan-recipes", { typed: "Salsa verde", language: "en" }], ["scan-recipes", { grid: { ingredients: ["2 cups flour", "1 egg"], directions: "Mix it all." } }]
    ])("%s without permission: refused before anything is sent or counted", async (name, body) => {
        for (const rows of [[], [{ user_id: "manager", ai_scan_ok_at: null }, { user_id: "owner", ai_scan_ok_at: "2026-12-29" }]]) {
            db.tables.ai_consent = rows;
            expect(await call(name, "manager", { barId: "bar", ...body })).toMatchObject({ status: 403, body: { consent: true } });
        }
        expect(sent).toEqual([]);
        expect(db.calls.filter((c) => c.name === "claim_scan")).toEqual([]);
    });

    test("photos use recipe pages; typed recipes and grids have their own allowance", async () => {
        world = () => ok({ content: [{ type: "tool_use", input: { recipes: [], steps: [] } }] });
        await call("scan-recipes", "manager", { barId: "bar", images });
        await call("scan-recipes", "manager", { barId: "bar", typed: "Salsa verde", language: "es" });
        await call("scan-recipes", "manager", { barId: "bar", grid: { ingredients: ["2 cups flour", "1 egg"], directions: "Mix it all." } });
        expect(db.calls.filter((c) => c.name === "claim_scan").map((c) => c.args.scan_kind)).toEqual(["recipe", "typed", "typed"]);
    });

    test("out of recipe pages: Free hears about Pro, and Pro hears when they reset", async () => {
        db.rpc.claim_scan = () => ({ data: [{ scan_id: null, today_count: 30, month_count: 30, daily_limit: 30, monthly_limit: 30 }] });
        db.rpc.bar_is_pro = () => ({ data: false });
        const free = await call("scan-recipes", "manager", { barId: "bar", images });
        expect(free.status).toBe(429);
        expect(free.body.error).toBe("This location has used its 30 free recipe pages for this month. Get more with Agave Pro, or type recipes in by hand.");
        db.rpc.bar_is_pro = () => ({ data: true });
        expect((await call("scan-recipes", "manager", { barId: "bar", images })).body.error).toContain("They reset on the 1st.");
        db.rpc.claim_scan = () => ({ data: [{ scan_id: null, today_count: 150, month_count: 200, daily_limit: 150, monthly_limit: 600 }] });
        expect((await call("scan-recipes", "manager", { barId: "bar", images })).body.error).toContain("Try again tomorrow.");
        expect(sent).toEqual([]);
    });

    test("a garbled answer, a refusal or no answer gives the scan back", async () => {
        world = () => new Response("<html>502</html>", { status: 502 });
        expect((await call("scan-invoice", "manager", { barId: "bar", images })).status).toBe(502);
        world = () => new Response("<html>ok?</html>", { status: 200 });
        expect((await call("scan-invoice", "manager", { barId: "bar", images })).status).toBe(502);
        world = () => { throw new Error("down"); };
        expect((await call("scan-invoice", "manager", { barId: "bar", images })).status).toBe(500);
        expect(released()).toBe(3);
    });
});

describe("emails", () => {
    const copy = () => call("invoice-copy", "manager", { barId: "bar", invoice: { vendor: "SG", lines: [], total: 10 }, photos: [] });

    test("a copy to every owner, counted first; at the limit nothing goes", async () => {
        expect((await copy()).body).toEqual({ emailed: 2 });
        expect(db.calls.find((c) => c.name === "claim_emails")!.args).toEqual({ email_kind: "invoice", target_bar: "bar", who: "manager", how_many: 2 });
        sent.length = 0;
        db.rpc.claim_emails = () => ({ data: false });
        expect((await copy()).body.emailed).toBe(0);
        db.rpc.claim_emails = () => ({ error: { code: "PGRST202" } });      // server-limits.sql not run: no limit, no emails
        expect((await copy()).body.emailed).toBe(0);
        expect(sent).toEqual([]);
    });

    test("one owner's email failing doesn't stop the next", async () => {
        let n = 0;
        world = () => { if (n++ === 0) throw new Error("reset"); return ok({}); };
        expect((await copy()).body).toEqual({ emailed: 1 });
        expect(sent.map((s) => s.body.to[0])).toEqual(["owner@bar.com", "owner2@bar.com"]);
    });

    test("feedback that saved says so, even when the email can't go", async () => {
        db.rpc.send_feedback = () => ({ data: 1 });
        db.tables.feedback = [{ id: 1, kind: "idea", message: "More limes" }];
        world = () => { throw new Error("down"); };
        expect(await call("send-feedback", "staff", { kind: "idea", message: "More limes" })).toEqual({ status: 200, body: { saved: true, emailed: false } });
    });
});

describe("notifications", () => {
    beforeEach(async () => {
        const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
        const pem = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
        // Pasted with its line breaks written out as \n
        Object.assign(db.env, { APNS_KEY: "-----BEGIN PRIVATE KEY-----\\n" + pem + "\\n-----END PRIVATE KEY-----\\n", APNS_KEY_ID: "id", APNS_TEAM_ID: "team", APNS_TOPIC: "app" });
        db.tables.alerts = [{ id: "a1", bar_id: "bar", kind: "price", recipe_id: "r1", recipe_name: "Gimlet", old_price: 12, new_price: 13, pushed_at: null }];
        db.tables.push_tokens = [{ user_id: "owner", token: "bad" }, { user_id: "owner2", token: "good" }];
        db.rpc.claim_tonight_notes = () => ({ data: [] });
    });
    const nudge = () => call("push-alerts", "manager", { barId: "bar" });

    test("one phone failing doesn't stop the others, and nobody hears twice", async () => {
        world = (url) => { if (url.endsWith("/bad")) throw new Error("reset"); return ok({}); };
        expect(await nudge()).toEqual({ status: 200, body: { pushed: 1 } });
        expect(db.tables.alerts[0].pushed_at).not.toBeNull();
        expect(sent.filter((s) => s.url.endsWith("/good"))).toHaveLength(1);
        expect(sent.filter((s) => s.url.endsWith("/bad"))).toHaveLength(2);       // a dropped connection is tried twice
    });

    test("IF nobody got it, the next nudge tries again", async () => {
        world = () => { throw new Error("down"); };
        expect((await nudge()).body).toEqual({ pushed: 0 });
        expect(db.tables.alerts[0].pushed_at).toBeNull();
        db.rpc.claim_tonight_notes = () => ({ data: [{ note_id: "n1", posted_by: "manager" }] });
        db.tables.note_pushes = [{ bar_id: "bar", note_id: "n1" }];
        await nudge();
        expect(db.tables.note_pushes).toEqual([]);
        world = () => ok({});
        db.rpc.claim_tonight_notes = () => ({ data: [] });
        expect((await nudge()).body).toEqual({ pushed: 2 });
    });

    describe("someone asked to join", () => {
        const ask = (role: string, status = "pending") => {
            db.tables.join_requests = [{ id: "q1", bar_id: "bar", user_id: "jess", role, status }];
            db.tables.alerts.push({ id: "a2", bar_id: "bar", kind: "join_request", recipe_id: "", by_name: "Jess", join_request: "q1", pushed_at: null });
            db.tables.push_tokens = ["owner", "manager", "staff"].map((who) => ({ user_id: who, token: who }));
        };
        const heard = () => sent.filter((s) => s.url.includes("/3/device/")).map((s) => [s.url.split("/").pop(), s.body.aps.alert.body]);
        const words = "Jess wants to join. Open Team in Agave to approve them.";

        test("their own phone can send it, to the owner and managers, and nothing else goes out", async () => {
            ask("staff");
            expect(await call("push-alerts", "jess", { barId: "bar" })).toEqual({ status: 200, body: { pushed: 2 } });
            expect(heard()).toEqual([["owner", words], ["manager", words]]);
            expect(db.tables.alerts[0].pushed_at).toBeNull();        // the price change wasn't theirs to send
        });

        test("a manager request only goes to the owner and GM", async () => {
            ask("manager");
            await call("push-alerts", "jess", { barId: "bar" });
            expect(heard()).toEqual([["owner", words]]);
        });

        test("already answered: nothing to say, and they can't nudge anymore", async () => {
            ask("staff", "denied");
            expect((await call("push-alerts", "jess", { barId: "bar" })).status).toBe(403);
            db.tables.alerts.shift();
            expect((await nudge()).body).toEqual({ pushed: 0 });
        });

        test("nobody waiting in a deleted location gets through", async () => {
            ask("staff");
            db.tables.join_requests[0].bar_id = "gone";
            expect((await call("push-alerts", "jess", { barId: "gone" })).status).toBe(403);
        });
    });
});
