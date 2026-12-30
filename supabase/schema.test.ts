// ===== schema.test.ts =====
// Runs schema.sql in a real Postgres (PGlite, Postgres compiled to run inside Node)
// and checks the security rules by acting as different people.
//
// Supabase provides auth.users, auth.uid() and the "authenticated" role.
// Here they're stand-ins: auth.uid() reads whoever we say is signed in.
// Like new Supabase projects, nothing is granted to the app's roles unless
// schema.sql grants it, so a missing GRANT fails these tests.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { KINDS } from "../src/cloud/records";

const SUPABASE_STAND_IN = `
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
        $$ select jsonb_build_object('email', (select email from auth.users where id = auth.uid())) $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on all functions in schema auth to anon, authenticated;
    create publication supabase_realtime;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
`;

const OWNER = "00000000-0000-0000-0000-00000000000a";
const STAFF = "00000000-0000-0000-0000-00000000000b";
const STRANGER = "00000000-0000-0000-0000-00000000000c";
const FAKER = "00000000-0000-0000-0000-00000000000d";   // signed up with an invited email, never confirmed it

let db: PGlite;
let barId = "";

// Run SQL as a signed-in person (or as nobody), the way a request from the app would
async function as(userId: string | null, sql: string, params: unknown[] = []) {
    await db.exec("reset role; select set_config('test.uid', '" + (userId ?? "") + "', false);");
    await db.exec(userId === null ? "set role anon;" : "set role authenticated;");
    try {
        return await db.query<Record<string, unknown>>(sql, params);
    } finally {
        await db.exec("reset role;");
    }
}

beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STAND_IN);
    await db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./pos.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./scanning.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./recipe-scanning.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./team-links.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./feedback.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./recipes-only.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./recipes-only.sql", import.meta.url), "utf8"));   // safe to run twice
    await db.exec(readFileSync(new URL("./owner-handoff.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./owner-handoff.sql", import.meta.url), "utf8"));  // safe to run twice
    await db.exec(readFileSync(new URL("./staff-visibility.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./staff-visibility.sql", import.meta.url), "utf8"));   // safe to run twice
    await db.exec(readFileSync(new URL("./social-login.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./social-login.sql", import.meta.url), "utf8"));       // safe to run twice
    await db.exec(readFileSync(new URL("./my-recipes.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./my-recipes.sql", import.meta.url), "utf8"));         // safe to run twice
    await db.exec(readFileSync(new URL("./tonight.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./tonight.sql", import.meta.url), "utf8"));            // safe to run twice
    await db.exec(readFileSync(new URL("./training.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./training.sql", import.meta.url), "utf8"));           // safe to run twice
    await db.exec(readFileSync(new URL("./prep.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./prep.sql", import.meta.url), "utf8"));               // safe to run twice
    await db.exec(readFileSync(new URL("./schedule.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./schedule.sql", import.meta.url), "utf8"));           // safe to run twice
    await db.exec(readFileSync(new URL("./email-list.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./email-list.sql", import.meta.url), "utf8"));         // safe to run twice
    await db.exec(readFileSync(new URL("./place-delete.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./place-delete.sql", import.meta.url), "utf8"));       // safe to run twice
    await db.exec(readFileSync(new URL("./billing.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./billing.sql", import.meta.url), "utf8"));            // safe to run twice
    await db.exec(readFileSync(new URL("./team-codes.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./team-codes.sql", import.meta.url), "utf8"));         // safe to run twice
    await db.exec(readFileSync(new URL("./staff-waste.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./gm.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./gm.sql", import.meta.url), "utf8"));                 // safe to run twice
    await db.exec(readFileSync(new URL("./price-alerts.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./price-alerts.sql", import.meta.url), "utf8"));        // safe to run twice
    await db.exec(readFileSync(new URL("./nickname.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./nickname.sql", import.meta.url), "utf8"));   // safe to run twice
    await db.exec(readFileSync(new URL("./note-alerts.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./note-alerts.sql", import.meta.url), "utf8"));   // safe to run twice
    await db.exec(readFileSync(new URL("./security.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./security.sql", import.meta.url), "utf8"));           // safe to run twice
    await db.exec(readFileSync(new URL("./invites.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./invites.sql", import.meta.url), "utf8"));            // safe to run twice
    await db.exec(readFileSync(new URL("./sent-order-notes.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./sent-order-notes.sql", import.meta.url), "utf8"));   // safe to run twice
    await db.exec(readFileSync(new URL("./try-pro.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./try-pro.sql", import.meta.url), "utf8"));            // safe to run twice
    // Running an older file again doesn't show staff the prices
    await db.exec(readFileSync(new URL("./staff-visibility.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./menu-visibility.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./menu-visibility.sql", import.meta.url), "utf8"));    // safe to run twice
    await db.exec(readFileSync(new URL("./recipe-photos.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./avatars.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./review-fixes.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./review-fixes.sql", import.meta.url), "utf8"));       // safe to run twice
    await db.exec(readFileSync(new URL("./server-limits.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("./server-limits.sql", import.meta.url), "utf8"));      // safe to run twice
    await db.exec(`
        insert into auth.users values
            ('${OWNER}', 'owner@bar.com', now()),
            ('${STAFF}', 'staff@bar.com', now()),
            ('${STRANGER}', 'someone@else.com', now()),
            ('${FAKER}', 'invited@bar.com', null);
    `);
    const made = await as(OWNER, "select public.create_bar('Shady''s') as id");
    barId = made.rows[0].id as string;
});

describe("bars and invites", () => {
    test("creating a bar makes you its owner", async () => {
        const me = await as(OWNER, "select role from public.members where bar_id = $1", [barId]);
        expect(me.rows).toEqual([{ role: "owner" }]);
    });

    test("an invite is only taken by a confirmed email", async () => {
        await as(OWNER, "insert into public.invites (bar_id, email, role) values ($1, 'staff@bar.com', 'staff'), ($1, 'invited@bar.com', 'staff')", [barId]);
        const faker = await as(FAKER, "select public.accept_invites() as n");
        expect(faker.rows[0].n).toBe(0);
        const staff = await as(STAFF, "select public.accept_invites() as n");
        expect(staff.rows[0].n).toBe(1);
    });

    test("staff can't invite, managers can't invite managers", async () => {
        await expect(as(STAFF, "insert into public.invites (bar_id, email, role) values ($1, 'x@y.com', 'staff')", [barId])).rejects.toThrow();
        await as(OWNER, "select public.set_member_role($1, $2, 'manager')", [barId, STAFF]);
        await expect(as(STAFF, "insert into public.invites (bar_id, email, role) values ($1, 'boss@y.com', 'manager')", [barId])).rejects.toThrow();
        await as(STAFF, "insert into public.invites (bar_id, email, role) values ($1, 'new@y.com', 'staff')", [barId]);
        await as(OWNER, "select public.set_member_role($1, $2, 'staff')", [barId, STAFF]);
    });

    test("the last owner can't be removed or demoted", async () => {
        await expect(as(OWNER, "select public.remove_member($1, $2)", [barId, OWNER])).rejects.toThrow(/owner/);
        await expect(as(OWNER, "select public.set_member_role($1, $2, 'staff')", [barId, OWNER])).rejects.toThrow(/owner/);
        await expect(as(STAFF, "select public.set_member_role($1, $2, 'owner')", [barId, STAFF])).rejects.toThrow();
    });
});

describe("records", () => {
    test("owners write anything; staff only counts and waste", async () => {
        await as(OWNER, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipes', 'r1', '{\"name\":\"Daiquiri\"}')", [barId]);
        await as(STAFF, "insert into public.records (bar_id, kind, id, data) values ($1, 'countLines', 'cl1', '{}')", [barId]);
        await expect(as(STAFF, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipes', 'r2', '{}')", [barId])).rejects.toThrow();
        // An update that matches no allowed row just changes nothing
        const changed = await as(STAFF, "update public.records set data = '{\"name\":\"Free drinks\"}' where kind = 'recipes' returning id");
        expect(changed.rows).toEqual([]);
        // ...and staff can't sneak a count line into being a recipe
        await expect(as(STAFF, "update public.records set kind = 'recipes' where id = 'cl1'")).rejects.toThrow();
    });

    test("other bars and signed-out visitors see nothing", async () => {
        const stranger = await as(STRANGER, "select * from public.records");
        expect(stranger.rows).toEqual([]);
        await expect(as(STRANGER, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipes', 'r3', '{}')", [barId])).rejects.toThrow();
        await expect(as(null, "select * from public.records")).rejects.toThrow();
    });

    test("changes are stamped with who made them", async () => {
        const row = await as(OWNER, "select updated_by from public.records where id = 'cl1'");
        expect(row.rows[0].updated_by).toBe(STAFF);
    });

    test("rows come back in the order they were made", async () => {
        await as(OWNER, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipeLines', 'z', '{}'), ($1, 'recipeLines', 'a', '{}')", [barId]);
        const rows = await as(OWNER, "select id from public.records where kind = 'recipeLines' order by seq");
        expect(rows.rows.map((r) => r.id)).toEqual(["z", "a"]);
    });
});

describe("POS connections", () => {
    test("nobody in the app can read or write the keys", async () => {
        // The server (here: the superuser, like Supabase's secret key) saves a connection
        await db.exec(`insert into public.pos_connections (bar_id, provider, merchant_name, access_token)
            values ('${barId}', 'square', 'Shady''s Square', 'EAAA-secret-token')`);
        await expect(as(OWNER, "select access_token from public.pos_connections")).rejects.toThrow();
        await expect(as(OWNER, "insert into public.pos_connections (bar_id, provider, access_token) values ($1, 'toast', 'x')", [barId])).rejects.toThrow();
        await expect(as(OWNER, "select * from public.oauth_states")).rejects.toThrow();
    });

    test("members see connected or not, without keys; others see nothing", async () => {
        const mine = await as(STAFF, "select * from public.pos_status($1)", [barId]);
        expect(mine.rows).toHaveLength(1);
        expect(mine.rows[0]).toMatchObject({ provider: "square", merchant_name: "Shady's Square" });
        expect(Object.keys(mine.rows[0])).not.toContain("access_token");
        const theirs = await as(STRANGER, "select * from public.pos_status($1)", [barId]);
        expect(theirs.rows).toEqual([]);
    });
});

describe("7shifts connection", () => {
    test("the token is locked away; members see only connected or not", async () => {
        await db.exec(`insert into public.schedule_connections (bar_id, provider, access_token, company_id, location_id, location_name)
            values ('${barId}', '7shifts', 'secret-7shifts-token', 1234, 4569, 'Downtown')
            on conflict do nothing`);
        await expect(as(OWNER, "select access_token from public.schedule_connections")).rejects.toThrow();
        await expect(as(OWNER, "insert into public.schedule_connections (bar_id, provider, access_token, company_id, location_id) values ($1, '7shifts', 'x', 1, 1)", [barId])).rejects.toThrow();
        const mine = await as(STAFF, "select * from public.schedule_status($1)", [barId]);
        expect(mine.rows[0]).toMatchObject({ provider: "7shifts", location_name: "Downtown" });
        expect(Object.keys(mine.rows[0])).not.toContain("access_token");
        expect((await as(STRANGER, "select * from public.schedule_status($1)", [barId])).rows).toEqual([]);
    });
});

describe("invoice scan limits", () => {
    // The server function claims a scan as service_role, using the secret key
    async function claim(pages = 1) {
        await db.exec("set role service_role;");
        try {
            const r = await db.query<Record<string, unknown>>("select * from public.claim_scan($1, $2, $3)", [barId, OWNER, pages]);
            return r.rows[0];
        } finally {
            await db.exec("reset role;");
        }
    }

    test("nobody in the app can claim scans, delete them or change limits", async () => {
        await expect(as(OWNER, "select * from public.claim_scan($1, $2, 1)", [barId, OWNER])).rejects.toThrow();
        await expect(as(OWNER, "select public.release_scan(1)")).rejects.toThrow();
        await expect(as(OWNER, "delete from public.invoice_scans")).rejects.toThrow();
        await expect(as(OWNER, "insert into public.scan_limits values ($1, 9999, 9999)", [barId])).rejects.toThrow();
    });

    test("stops at the daily limit, and a released scan is given back", async () => {
        await db.exec(`insert into public.scan_limits values ('${barId}', 3, 300)`);
        expect(await claim()).toMatchObject({ today_count: 1, month_count: 1, daily_limit: 3 });
        await claim(2);
        const third = await claim();
        expect(third.scan_id).not.toBeNull();
        const fourth = await claim();
        expect(fourth).toMatchObject({ scan_id: null, today_count: 3 });

        await db.exec("set role service_role;");
        await db.query("select public.release_scan($1)", [third.scan_id]);
        await db.exec("reset role;");
        expect((await claim()).scan_id).not.toBeNull();
    });

    test("yesterday's scans don't count toward today's limit", async () => {
        await db.exec(`update public.invoice_scans set scanned_at = now() - interval '25 hours'`);
        const next = await claim();
        // (Whether yesterday is still this month depends on today's date, so only the day is exact)
        expect(next.today_count).toBe(1);
        expect(next.month_count as number).toBeGreaterThanOrEqual(1);
    });

    test("recipe pages have their own, separate allowance", async () => {
        const invoicesBefore = (await as(OWNER, "select * from public.scan_usage($1)", [barId])).rows[0];
        await db.exec("set role service_role;");
        try {
            const first = await db.query<Record<string, unknown>>("select * from public.claim_scan($1, $2, 1, 'recipe')", [barId, OWNER]);
            expect(first.rows[0]).toMatchObject({ today_count: 1, daily_limit: 150, monthly_limit: 600 });
            // (only you change limits, from the SQL Editor)
            await db.exec(`reset role; update public.scan_limits set recipe_daily_limit = 1 where bar_id = '${barId}'; set role service_role;`);
            const second = await db.query<Record<string, unknown>>("select * from public.claim_scan($1, $2, 1, 'recipe')", [barId, OWNER]);
            expect(second.rows[0]).toMatchObject({ scan_id: null, daily_limit: 1 });
            await expect(db.query("select * from public.claim_scan($1, $2, 1, 'pizza')", [barId, OWNER])).rejects.toThrow();
        } finally {
            await db.exec("reset role;");
        }
        // Invoices weren't touched by any of that
        const invoicesAfter = (await as(OWNER, "select * from public.scan_usage($1)", [barId])).rows[0];
        const recipes = await as(OWNER, "select * from public.scan_usage($1, 'recipe')", [barId]);
        expect(recipes.rows[0]).toMatchObject({ today_count: 1 });
        expect(invoicesAfter).toEqual(invoicesBefore);
    });

    test("members see usage; others see nothing", async () => {
        const mine = await as(STAFF, "select * from public.scan_usage($1)", [barId]);
        expect(mine.rows[0]).toMatchObject({ daily_limit: 3, monthly_limit: 300 });
        const theirs = await as(STRANGER, "select * from public.scan_usage($1)", [barId]);
        expect(theirs.rows).toEqual([]);
    });
});

describe("invite links", () => {
    const NEWBIE = "00000000-0000-0000-0000-0000000000e1";
    const NEWBIE2 = "00000000-0000-0000-0000-0000000000e2";

    test("an owner's staff link lets someone join as staff, once", async () => {
        await db.exec(`insert into auth.users values ('${NEWBIE}', 'Newbie@bar.com', null), ('${NEWBIE2}', 'two@bar.com', null)`);
        const code = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        expect(code).toMatch(/^[0-9a-f]{64}$/);

        // Before signing in: what the link is for, and nothing else
        const peek = await as(null, "select * from public.peek_invite_link($1)", [code]);
        expect(peek.rows).toEqual([{ bar_name: "Shady's", role: "staff", recipe_book: false, already_in: null }]);
        await expect(as(null, "select * from public.invite_links")).rejects.toThrow();
        await expect(as(null, "select public.join_with_link($1)", [code])).rejects.toThrow();

        const joined = await as(NEWBIE, "select public.join_with_link($1) as bar", [code]);
        expect(joined.rows[0].bar).toBe(barId);
        await as(NEWBIE, "select public.join_with_link($1)", [code]);   // again: no change
        const me = await as(NEWBIE, "select role, email from public.members where bar_id = $1 and user_id = $2", [barId, NEWBIE]);
        expect(me.rows).toEqual([{ role: "staff", email: "newbie@bar.com" }]);
        const link = await as(OWNER, "select uses from public.invite_links where code = $1", [code]);
        expect(link.rows[0].uses).toBe(1);
    });

    test("staff can't make links, can't see them, and managers can't make manager links", async () => {
        await expect(as(NEWBIE, "select public.make_invite_link($1)", [barId])).rejects.toThrow();
        expect((await as(NEWBIE, "select * from public.invite_links")).rows).toEqual([]);
        await expect(as(STRANGER, "select public.make_invite_link($1)", [barId])).rejects.toThrow();
        await as(OWNER, "select public.set_member_role($1, $2, 'manager')", [barId, STAFF]);
        await expect(as(STAFF, "select public.make_invite_link($1, 'manager')", [barId])).rejects.toThrow();
        const ok = await as(STAFF, "select public.make_invite_link($1, 'staff') as code", [barId]);
        expect(ok.rows[0].code).toBeTruthy();
        await as(OWNER, "select public.set_member_role($1, $2, 'staff')", [barId, STAFF]);
        await expect(as(OWNER, "insert into public.invite_links (code, bar_id, role) values ('x', $1, 'manager')", [barId])).rejects.toThrow();
    });

    test("someone outside the place can't turn a link off", async () => {
        const code = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        await expect(as(STRANGER, "select public.revoke_invite_link($1)", [code])).rejects.toThrow(/can't turn off/);
    });

    test("a turned-off or expired link stops working", async () => {
        const code = (await as(OWNER, "select public.make_invite_link($1, 'manager') as code", [barId])).rows[0].code as string;
        await expect(as(NEWBIE, "select public.revoke_invite_link($1)", [code])).rejects.toThrow();
        await as(OWNER, "select public.revoke_invite_link($1)", [code]);
        expect((await as(null, "select * from public.peek_invite_link($1)", [code])).rows).toEqual([]);
        await expect(as(NEWBIE2, "select public.join_with_link($1)", [code])).rejects.toThrow(/doesn't work anymore/);

        const old = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        await db.exec(`update public.invite_links set expires_at = now() - interval '1 minute' where code = '${old}'`);
        await expect(as(NEWBIE2, "select public.join_with_link($1)", [old])).rejects.toThrow(/doesn't work anymore/);
    });
});

describe("Just recipes places have no staff", () => {
    const COOK = "00000000-0000-0000-0000-0000000000f1";
    const AUNT = "00000000-0000-0000-0000-0000000000f2";
    const COUSIN = "00000000-0000-0000-0000-0000000000f3";
    let fam = "";
    const setting = (on: boolean) => "insert into public.records (bar_id, kind, id, data) values ($1, 'placeSettings', 'place', '{\"id\":\"place\",\"recipesOnly\":" + on + "}') on conflict (bar_id, kind, id) do update set data = excluded.data";

    test("turning it on makes staff managers and turns off staff links", async () => {
        await db.exec(`insert into auth.users values ('${COOK}', 'cook@home.com', now()), ('${AUNT}', 'aunt@home.com', now()), ('${COUSIN}', 'cousin@home.com', now())`);
        fam = (await as(COOK, "select public.create_bar('Family') as id")).rows[0].id as string;
        const link = (await as(COOK, "select public.make_invite_link($1, 'staff') as code", [fam])).rows[0].code as string;
        await as(AUNT, "select public.join_with_link($1)", [link]);
        await as(COOK, "insert into public.invites (bar_id, email, role) values ($1, 'cousin@home.com', 'staff')", [fam]);

        await as(COOK, setting(true), [fam]);
        const aunt = await as(COOK, "select role from public.members where bar_id = $1 and user_id = $2", [fam, AUNT]);
        expect(aunt.rows).toEqual([{ role: "manager" }]);
        const invite = await as(COOK, "select role from public.invites where bar_id = $1", [fam]);
        expect(invite.rows).toEqual([{ role: "manager" }]);
        await expect(as(COUSIN, "select public.join_with_link($1)", [link])).rejects.toThrow(/doesn't work anymore/);
    });

    test("while on: no staff invites, links or roles; joining makes you an editor", async () => {
        await expect(as(COOK, "insert into public.invites (bar_id, email, role) values ($1, 'x@home.com', 'staff')", [fam])).rejects.toThrow(/no staff/);
        await expect(as(COOK, "select public.make_invite_link($1, 'staff')", [fam])).rejects.toThrow(/no staff/);
        await expect(as(AUNT, "select public.make_invite_link($1, 'staff')", [fam])).rejects.toThrow(/no staff/);
        await expect(as(COOK, "select public.set_member_role($1, $2, 'staff')", [fam, AUNT])).rejects.toThrow(/no staff/);
        const link = (await as(COOK, "select public.make_invite_link($1, 'manager') as code", [fam])).rows[0].code as string;
        expect((await as(null, "select * from public.peek_invite_link($1)", [link])).rows).toEqual([{ bar_name: "Family", role: "manager", recipe_book: true, already_in: null }]);
        expect((await as(AUNT, "select * from public.my_recipe_books() as id")).rows).toEqual([{ id: fam }]);
        await as(COUSIN, "select public.accept_invites()");
        const cousin = await as(COOK, "select role from public.members where bar_id = $1 and user_id = $2", [fam, COUSIN]);
        expect(cousin.rows).toEqual([{ role: "manager" }]);
    });

    test("only the owner changes the setting", async () => {
        await expect(as(AUNT, setting(false), [fam])).rejects.toThrow(/Only an owner/);
        // A device re-sending the same setting is fine
        await as(AUNT, "update public.records set data = data where bar_id = $1 and kind = 'placeSettings'", [fam]);
        // Off again: everyone stays an editor, and staff work again
        await as(COOK, setting(false), [fam]);
        const roles = await as(COOK, "select role from public.members where bar_id = $1 order by role", [fam]);
        expect(roles.rows.map((r) => r.role)).toEqual(["manager", "manager", "owner"]);
        await as(COOK, "select public.make_invite_link($1, 'staff')", [fam]);
    });

    test("family edit only the recipes they added; the owner edits any", async () => {
        await as(COOK, setting(true), [fam]);
        const put = (who: string, kind: string, id: string, data: object | null) => as(who,
            "insert into public.records (bar_id, kind, id, data, deleted) values ($1, $2, $3, $4, $5) on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted",
            [fam, kind, id, data === null ? null : JSON.stringify(data), data === null]);
        const momsStuffing = { id: "stuffing", name: "Stuffing", createdBy: AUNT };
        await put(AUNT, "recipes", "stuffing", momsStuffing);
        await put(AUNT, "ingredients", "onion", { id: "onion", name: "Onion" });
        await put(AUNT, "recipeLines", "l1", { id: "l1", recipeId: "stuffing", ingredientId: "onion", amount: 2 });

        // Someone else's recipe: no changes, no lines, no deleting, no claiming it
        await expect(put(COUSIN, "recipes", "stuffing", { ...momsStuffing, name: "Better stuffing" })).rejects.toThrow(/recipes you added/);
        await expect(put(COUSIN, "recipes", "stuffing", { ...momsStuffing, createdBy: COUSIN })).rejects.toThrow(/recipes you added/);
        await expect(put(COUSIN, "recipes", "stuffing", null)).rejects.toThrow(/recipes you added/);
        await expect(put(COUSIN, "recipeLines", "l2", { id: "l2", recipeId: "stuffing", ingredientId: "onion", amount: 5 })).rejects.toThrow(/recipes you added/);
        await expect(put(COUSIN, "recipeLines", "l1", { id: "l1", recipeId: "stuffing", ingredientId: "onion", amount: 9 })).rejects.toThrow(/recipes you added/);
        await expect(put(COUSIN, "recipes", "fake", { id: "fake", name: "Fake", createdBy: AUNT })).rejects.toThrow(/has to be yours/);
        await expect(put(COUSIN, "ingredients", "onion", { id: "onion", name: "Shallot" })).rejects.toThrow(/rename/);

        // Their own version is fine, and re-sending what's there is fine
        await put(COUSIN, "recipes", "stuffing-c", { ...momsStuffing, id: "stuffing-c", name: "Stuffing (Sarah's Version)", createdBy: COUSIN });
        await put(COUSIN, "recipeLines", "l3", { id: "l3", recipeId: "stuffing-c", ingredientId: "onion", amount: 3 });
        await put(COUSIN, "recipes", "stuffing", momsStuffing);

        // The owner edits anyone's; the one who added it edits and deletes it (lines go too)
        await put(COOK, "recipes", "stuffing", { ...momsStuffing, name: "Mom's Stuffing" });
        await put(AUNT, "recipeLines", "l1", { id: "l1", recipeId: "stuffing", ingredientId: "onion", amount: 3 });
        await put(AUNT, "recipes", "stuffing", null);
        await put(AUNT, "recipeLines", "l1", null);
        const left = await as(COOK, "select id from public.records where bar_id = $1 and kind = 'recipes' and not deleted order by id", [fam]);
        expect(left.rows.map((r) => r.id)).toEqual(["stuffing-c"]);
    });

    test("menus: anyone adds a dish; the maker runs the menu", async () => {
        const put = (who: string, kind: string, id: string, data: object | null) => as(who,
            "insert into public.records (bar_id, kind, id, data, deleted) values ($1, $2, $3, $4, $5) on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted",
            [fam, kind, id, data === null ? null : JSON.stringify(data), data === null]);
        const thanksgiving = { id: "tg", name: "Thanksgiving", description: "", createdBy: AUNT };
        await put(AUNT, "menus", "tg", thanksgiving);
        await put(AUNT, "menuItems", "i1", { id: "i1", menuId: "tg", recipeId: "turkey", sortOrder: 1, createdBy: AUNT });
        // Cousin brings a dish, and can take their own dish off again
        await put(COUSIN, "menuItems", "i2", { id: "i2", menuId: "tg", recipeId: "pie", sortOrder: 2, createdBy: COUSIN });
        await put(COUSIN, "menuItems", "i3", { id: "i3", menuId: "tg", recipeId: "rolls", sortOrder: 3, createdBy: COUSIN });
        await put(COUSIN, "menuItems", "i3", null);
        // ...but can't rename the menu, take off Aunt's dish, reorder, or pretend a dish is Aunt's
        await expect(put(COUSIN, "menus", "tg", { ...thanksgiving, name: "Friendsgiving" })).rejects.toThrow(/made this menu/);
        await expect(put(COUSIN, "menus", "tg", null)).rejects.toThrow(/made this menu/);
        await expect(put(COUSIN, "menuItems", "i1", null)).rejects.toThrow(/take that dish off/);
        await expect(put(COUSIN, "menuItems", "i2", { id: "i2", menuId: "tg", recipeId: "pie", sortOrder: 0, createdBy: COUSIN })).rejects.toThrow(/made this menu/);
        await expect(put(COUSIN, "menuItems", "i4", { id: "i4", menuId: "tg", recipeId: "x", sortOrder: 4, createdBy: AUNT })).rejects.toThrow(/has to be yours/);
        // The maker reorders and takes off anyone's dish; the owner can too
        await put(AUNT, "menuItems", "i2", { id: "i2", menuId: "tg", recipeId: "pie", sortOrder: 0, createdBy: COUSIN });
        await put(COOK, "menus", "tg", { ...thanksgiving, name: "Thanksgiving 2026" });
        await put(AUNT, "menuItems", "i2", null);
        const left = await as(COOK, "select id from public.records where bar_id = $1 and kind = 'menuItems' and not deleted", [fam]);
        expect(left.rows).toEqual([{ id: "i1" }]);
    });

    test("private grocery lists are only seen by whoever made them", async () => {
        const put = (who: string, kind: string, id: string, data: object) => as(who,
            "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4)", [fam, kind, id, JSON.stringify(data)]);
        await put(AUNT, "groceryLists", "mine", { id: "mine", name: "My week", createdBy: AUNT, shared: false });
        await put(AUNT, "groceryItems", "g1", { id: "g1", listId: "mine", name: "Eggs", createdBy: AUNT, shared: false });
        await put(AUNT, "groceryLists", "tg", { id: "tg", name: "Thanksgiving", createdBy: AUNT, shared: true });
        const seen = async (who: string) => (await as(who, "select id from public.records where bar_id = $1 and kind like 'grocery%' order by id", [fam])).rows.map((r) => r.id);
        expect(await seen(AUNT)).toEqual(["g1", "mine", "tg"]);
        expect(await seen(COUSIN)).toEqual(["tg"]);
        expect(await seen(COOK)).toEqual(["tg"]);
    });

    test("the name from sign-up is used when joining", async () => {
        const NEWCOMER = "00000000-0000-0000-0000-0000000000f4";
        await db.exec(`insert into auth.users values ('${NEWCOMER}', 'grandpa@home.com', now(), '{"name":" Grandpa "}')`);
        const place = (await as(NEWCOMER, "select public.create_bar('Grandpa''s') as id")).rows[0].id as string;
        const me = await as(NEWCOMER, "select display_name from public.members where bar_id = $1", [place]);
        expect(me.rows).toEqual([{ display_name: "Grandpa" }]);
    });

    test("a name from Google or Apple (full_name) is used when joining", async () => {
        const GOOGLER = "00000000-0000-0000-0000-0000000000f5";
        await db.exec(`insert into auth.users values ('${GOOGLER}', 'sam@gmail.com', now(), '{"full_name":"Sam Rivera"}')`);
        const place = (await as(GOOGLER, "select public.create_bar('Sam''s') as id")).rows[0].id as string;
        const me = await as(GOOGLER, "select display_name from public.members where bar_id = $1", [place]);
        expect(me.rows).toEqual([{ display_name: "Sam Rivera" }]);
    });

    test("names carry across places", async () => {
        await as(AUNT, "select public.set_my_name('Aunt Jo')");
        const names = await as(COOK, "select display_name from public.members where bar_id = $1 and user_id = $2", [fam, AUNT]);
        expect(names.rows).toEqual([{ display_name: "Aunt Jo" }]);
        const second = (await as(AUNT, "select public.create_bar('Jo''s recipes') as id")).rows[0].id as string;
        const mine = await as(AUNT, "select display_name from public.members where bar_id = $1", [second]);
        expect(mine.rows).toEqual([{ display_name: "Aunt Jo" }]);
        await expect(as(STRANGER, "update public.members set display_name = 'x'")).rejects.toThrow();
    });

    test("a bar is untouched", async () => {
        const staff = await as(OWNER, "select role from public.members where bar_id = $1 and user_id = $2", [barId, STAFF]);
        expect(staff.rows).toEqual([{ role: "staff" }]);
    });
});

describe("handing a place to its real owner", () => {
    const SHIFT = "00000000-0000-0000-0000-0000000000d1";     // the manager on shift who set it up
    const BOSS = "00000000-0000-0000-0000-0000000000d2";      // the real owner
    const OTHER = "00000000-0000-0000-0000-0000000000d3";
    let place = "";

    test("only an owner makes the link, and not for themselves", async () => {
        await db.exec(`insert into auth.users values ('${SHIFT}', 'shift@bar.com', now()), ('${BOSS}', 'boss@bar.com', now()), ('${OTHER}', 'other@bar.com', now())`);
        place = (await as(SHIFT, "select public.create_bar('Corner Bar') as id")).rows[0].id as string;
        await expect(as(OTHER, "select public.make_handoff_link($1)", [place])).rejects.toThrow(/Only an owner/);
        const code = (await as(SHIFT, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
        await expect(as(SHIFT, "select public.join_with_link($1)", [code])).rejects.toThrow(/real owner/);
        expect((await as(null, "select * from public.peek_invite_link($1)", [code])).rows[0]).toMatchObject({ bar_name: "Corner Bar", role: "owner" });
    });

    test("the real owner takes over; the one who set it up becomes a manager; the link is used up", async () => {
        const code = (await as(SHIFT, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
        await as(BOSS, "select public.join_with_link($1)", [code]);
        const roles = await as(BOSS, "select user_id, role from public.members where bar_id = $1 order by role", [place]);
        expect(roles.rows).toEqual([{ user_id: SHIFT, role: "manager" }, { user_id: BOSS, role: "owner" }]);
        await expect(as(OTHER, "select public.join_with_link($1)", [code])).rejects.toThrow(/doesn't work anymore/);
        await expect(as(SHIFT, "select public.make_handoff_link($1)", [place])).rejects.toThrow(/Only an owner/);
    });

    test("a new link turns off the old one; someone already in gets promoted", async () => {
        const first = (await as(BOSS, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
        const second = (await as(BOSS, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
        await expect(as(SHIFT, "select public.join_with_link($1)", [first])).rejects.toThrow(/doesn't work anymore/);
        await as(SHIFT, "select public.join_with_link($1)", [second]);
        const roles = await as(BOSS, "select user_id, role from public.members where bar_id = $1 order by user_id", [place]);
        expect(roles.rows).toEqual([{ user_id: SHIFT, role: "owner" }, { user_id: BOSS, role: "manager" }]);
    });

    test("ordinary staff links work as before", async () => {
        const code = (await as(SHIFT, "select public.make_invite_link($1) as code", [place])).rows[0].code as string;
        await as(OTHER, "select public.join_with_link($1)", [code]);
        const other = await as(SHIFT, "select role from public.members where bar_id = $1 and user_id = $2", [place, OTHER]);
        expect(other.rows).toEqual([{ role: "staff" }]);
    });
});

describe("what staff can see", () => {
    const put = (kind: string, id: string, data: object | null) => as(OWNER,
        "insert into public.records (bar_id, kind, id, data, deleted) values ($1, $2, $3, $4, $5) on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted",
        [barId, kind, id, data === null ? null : JSON.stringify(data), data === null]);
    const seen = async (who: string, kind: string) =>
        (await as(who, "select id from public.records where bar_id = $1 and kind = $2 and id like 'v-%' order by id", [barId, kind])).rows.map((r) => r.id);

    test("archived and managers-only recipes, their lines and menu spots are hidden from staff", async () => {
        await put("recipes", "v-open", { id: "v-open", name: "Daiquiri" });
        await put("recipes", "v-secret", { id: "v-secret", name: "Owner's Old Fashioned", staffCanSee: false });
        await put("recipes", "v-old", { id: "v-old", name: "Summer Spritz", archived: true });
        await put("recipeLines", "v-l1", { id: "v-l1", recipeId: "v-open" });
        await put("recipeLines", "v-l2", { id: "v-l2", recipeId: "v-secret" });
        await put("recipeLines", "v-l3", { id: "v-l3", recipeId: "v-old" });
        await put("menus", "v-fall", { id: "v-fall", name: "Fall" });
        await put("menus", "v-summer", { id: "v-summer", name: "Summer", archived: true });
        await put("menuItems", "v-i1", { id: "v-i1", menuId: "v-fall", recipeId: "v-open" });
        await put("menuItems", "v-i2", { id: "v-i2", menuId: "v-fall", recipeId: "v-secret" });
        await put("menuItems", "v-i3", { id: "v-i3", menuId: "v-summer", recipeId: "v-open" });

        expect(await seen(STAFF, "recipes")).toEqual(["v-open"]);
        expect(await seen(STAFF, "recipeLines")).toEqual(["v-l1"]);
        expect(await seen(STAFF, "menus")).toEqual(["v-fall"]);
        expect(await seen(STAFF, "menuItems")).toEqual(["v-i1"]);
        // the owner still sees all of it
        expect(await seen(OWNER, "recipes")).toEqual(["v-old", "v-open", "v-secret"]);
        expect(await seen(OWNER, "menuItems")).toEqual(["v-i1", "v-i2", "v-i3"]);
    });

    test("switching staff back on, or un-archiving, shows it again; deletes always reach staff", async () => {
        await put("recipes", "v-secret", { id: "v-secret", name: "Owner's Old Fashioned", staffCanSee: true });
        await put("menus", "v-summer", { id: "v-summer", name: "Summer" });
        expect(await seen(STAFF, "recipes")).toEqual(["v-open", "v-secret"]);
        expect(await seen(STAFF, "menuItems")).toEqual(["v-i1", "v-i2", "v-i3"]);
        await put("recipes", "v-old", null);
        expect(await seen(STAFF, "recipes")).toEqual(["v-old", "v-open", "v-secret"]);
    });

    test("a managers-only menu and its spots are hidden from staff, but not its recipes", async () => {
        await put("menus", "v-fall", { id: "v-fall", name: "Fall", staffCanSee: false });
        expect(await seen(STAFF, "menus")).toEqual(["v-summer"]);
        expect(await seen(STAFF, "menuItems")).toEqual(["v-i3"]);
        expect(await seen(STAFF, "recipes")).toContain("v-open");
        expect(await seen(OWNER, "menus")).toEqual(["v-fall", "v-summer"]);
        await put("menus", "v-fall", { id: "v-fall", name: "Fall", staffCanSee: true });
        expect(await seen(STAFF, "menus")).toEqual(["v-fall", "v-summer"]);
    });

    test("staff still can't change a recipe to show it to themselves", async () => {
        await put("recipes", "v-secret", { id: "v-secret", name: "Owner's Old Fashioned", staffCanSee: false });
        const changed = await as(STAFF, "update public.records set data = '{\"staffCanSee\":true}' where bar_id = $1 and id = 'v-secret' returning id", [barId]);
        expect(changed.rows).toEqual([]);
    });
});

describe("pre-shift notes, the 86 list, Heard!", () => {
    const save = (who: string, kind: string, id: string, data: object) => as(who,
        "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4) on conflict (bar_id, kind, id) do update set data = excluded.data returning id",
        [barId, kind, id, JSON.stringify(data)]);
    const item = (by: string, extra: object = {}) => ({ id: "t-86", name: "Aperol", day: "2026-11-29", createdBy: by, createdAt: "", pinned: false, backAt: "", backBy: "", ...extra });

    test("managers post notes; staff can't", async () => {
        expect((await save(OWNER, "preshiftNotes", "t-n1", { id: "t-n1", text: "Party at 8" })).rows).toHaveLength(1);
        const tried = await save(STAFF, "preshiftNotes", "t-n2", { id: "t-n2", text: "No party" }).catch(() => ({ rows: [] }));
        expect(tried.rows).toEqual([]);
    });

    test("everyone says Heard! only for themselves", async () => {
        expect((await save(STAFF, "heard", "note:t-n1|" + STAFF, { id: "x", about: "note:t-n1", userId: STAFF })).rows).toHaveLength(1);
        await expect(save(STAFF, "heard", "note:t-n1|" + OWNER, { id: "y", about: "note:t-n1", userId: OWNER })).rejects.toThrow(/yourself/);
    });

    test("staff 86 things as themselves, can't pin, and bring back only their own", async () => {
        await expect(save(STAFF, "eightySix", "t-86", item(OWNER))).rejects.toThrow(/themselves/);
        await expect(save(STAFF, "eightySix", "t-86", item(STAFF, { pinned: true }))).rejects.toThrow(/pin/);
        expect((await save(STAFF, "eightySix", "t-86", item(STAFF))).rows).toHaveLength(1);
        expect((await save(STAFF, "eightySix", "t-86", item(STAFF, { backAt: "now", backBy: STAFF }))).rows).toHaveLength(1);
        // the owner 86'd something: staff can't bring it back
        await save(OWNER, "eightySix", "t-86b", { ...item(OWNER), id: "t-86b" });
        await expect(save(STAFF, "eightySix", "t-86b", { ...item(OWNER, { backAt: "now" }), id: "t-86b" })).rejects.toThrow(/bring it back/);
        // the owner can bring back and pin anything
        expect((await save(OWNER, "eightySix", "t-86", item(STAFF, { pinned: true }))).rows).toHaveLength(1);
    });
});

describe("training", () => {
    const save = (who: string, kind: string, id: string, data: object) => as(who,
        "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4) on conflict (bar_id, kind, id) do update set data = excluded.data returning id",
        [barId, kind, id, JSON.stringify(data)]);
    const card = (userId: string, box = 1) => ({ id: userId + "|r1", userId, recipeId: "r1", box, due: "2026-11-30", right: 1, wrong: 0, lastAt: "", missed: "", learnedSpec: "" });

    test("staff save their own progress, never someone else's", async () => {
        expect((await save(STAFF, "trainingCards", STAFF + "|r1", card(STAFF))).rows).toHaveLength(1);
        // Prep cooks are staff: they can check off today's prep
        expect((await save(STAFF, "prepCounts", "2026-11-29|r1", { id: "2026-11-29|r1", day: "2026-11-29", recipeId: "r1", onHand: 2, done: false })).rows).toHaveLength(1);
        expect((await save(STAFF, "trainingCards", STAFF + "|r1", card(STAFF, 2))).rows).toHaveLength(1);
        await expect(save(STAFF, "trainingCards", OWNER + "|r1", card(OWNER))).rejects.toThrow(/your own training/);
        // nor bump a teammate's card by writing it under their own name
        await save(OWNER, "trainingCards", OWNER + "|r1", card(OWNER));
        await expect(save(STAFF, "trainingCards", OWNER + "|r1", card(STAFF, 5))).rejects.toThrow(/your own training/);
    });

    test("managers can't edit someone's progress either", async () => {
        await expect(save(OWNER, "trainingCards", STAFF + "|r1", card(STAFF, 5))).rejects.toThrow(/your own training/);
    });

    test("only managers sign people off", async () => {
        const off = { id: STAFF + "|m1", userId: STAFF, menuId: "m1", by: OWNER, at: "" };
        expect((await save(OWNER, "signOffs", STAFF + "|m1", off)).rows).toHaveLength(1);
        const tried = await save(STAFF, "signOffs", STAFF + "|m2", { ...off, id: STAFF + "|m2", menuId: "m2" }).catch(() => ({ rows: [] }));
        expect(tried.rows).toEqual([]);
    });
});

describe("events", () => {
    test("staff can't see an event until it's shared with them", async () => {
        const save = (data: object) => as(OWNER,
            "insert into public.records (bar_id, kind, id, data) values ($1, 'events', 'ev1', $2) on conflict (bar_id, kind, id) do update set data = excluded.data",
            [barId, JSON.stringify(data)]);
        const staffSees = async () => (await as(STAFF, "select id from public.records where bar_id = $1 and kind = 'events'", [barId])).rows.length;
        await save({ id: "ev1", name: "NYE", shared: false });
        expect(await staffSees()).toBe(0);
        expect((await as(OWNER, "select id from public.records where bar_id = $1 and kind = 'events'", [barId])).rows).toHaveLength(1);
        await save({ id: "ev1", name: "NYE", shared: true });
        expect(await staffSees()).toBe(1);
        // and staff can't write events
        const tried = await as(STAFF, "insert into public.records (bar_id, kind, id, data) values ($1, 'events', 'ev2', '{}') returning id", [barId]).catch(() => ({ rows: [] }));
        expect(tried.rows).toEqual([]);
    });
});

describe("email list", () => {
    test("weekly on, brand offers off until asked; consent time kept; only your own row", async () => {
        expect((await as(OWNER, "select * from public.my_email_prefs()")).rows).toEqual([{ weekly_wrap: true, brand_offers: false }]);
        await as(OWNER, "select public.set_email_prefs(true, true)");
        expect((await as(OWNER, "select * from public.my_email_prefs()")).rows).toEqual([{ weekly_wrap: true, brand_offers: true }]);
        const row = (await db.query<{ email: string; brand_offers_at: string | null }>(`select email, brand_offers_at from public.email_prefs where user_id = '${OWNER}'`)).rows[0];
        expect(row.email).toBe("owner@bar.com");
        expect(row.brand_offers_at).not.toBeNull();
        await as(OWNER, "select public.set_email_prefs(false, false)");
        const off = (await db.query<{ brand_offers_at: string | null }>(`select brand_offers_at from public.email_prefs where user_id = '${OWNER}'`)).rows[0];
        expect(off.brand_offers_at).toBeNull();
        // Nobody reads the list directly
        await expect(as(STAFF, "select * from public.email_prefs")).rejects.toThrow();
        expect((await as(STAFF, "select * from public.my_email_prefs()")).rows).toEqual([{ weekly_wrap: true, brand_offers: false }]);
    });
});

describe("ai-consent.sql", () => {
    test("each person sees and sets only their own answer", async () => {
        const file = readFileSync(new URL("./ai-consent.sql", import.meta.url), "utf8");
        await db.exec(file);
        await as(OWNER, "insert into public.ai_consent values ($1, now())", [OWNER]);
        await db.exec(file);        // safe to run twice, and nobody's answer is lost
        const seen = "select user_id from public.ai_consent where ai_scan_ok_at is not null";
        expect((await as(OWNER, seen)).rows).toEqual([{ user_id: OWNER }]);
        expect((await as(STAFF, seen)).rows).toEqual([]);
        // Nobody answers for someone else, or hands their row over
        await expect(as(STAFF, "insert into public.ai_consent values ($1, now())", [STRANGER])).rejects.toThrow();
        await as(STAFF, "update public.ai_consent set ai_scan_ok_at = null");
        expect((await as(OWNER, seen)).rows).toHaveLength(1);
        await expect(as(OWNER, "update public.ai_consent set user_id = $1", [STRANGER])).rejects.toThrow();
        await expect(as(null, "select * from public.ai_consent")).rejects.toThrow();
        // Turned off, the way the app does it
        await as(OWNER, "insert into public.ai_consent values ($1, null) on conflict (user_id) do update set user_id = excluded.user_id, ai_scan_ok_at = excluded.ai_scan_ok_at", [OWNER]);
        expect((await as(OWNER, seen)).rows).toEqual([]);
    });
});

describe("feedback", () => {
    test("anyone signed in can send it; nobody can read it from the app", async () => {
        const sent = await as(STAFF, "select public.send_feedback('idea', '  Add a par level per bottle  ', '/recipes', 'iPhone app', $1) as id", [barId]);
        expect(sent.rows[0].id).toBeTruthy();
        const row = (await db.query<Record<string, unknown>>("select user_id, email, bar_id, kind, message, page, app from public.feedback")).rows[0];
        expect(row).toEqual({ user_id: STAFF, email: "staff@bar.com", bar_id: barId, kind: "idea", message: "Add a par level per bottle", page: "/recipes", app: "iPhone app" });

        // one-way box: not even the sender, nor the owner, can read or write it directly
        expect((await as(STAFF, "select * from public.feedback").catch(() => ({ rows: "blocked" }))).rows).toBe("blocked");
        await expect(as(OWNER, "select * from public.feedback")).rejects.toThrow();
        await expect(as(OWNER, "insert into public.feedback (kind, message) values ('idea', 'x')")).rejects.toThrow();
        await expect(as(null, "select public.send_feedback('idea', 'hi')")).rejects.toThrow();
    });

    test("a place they don't belong to is dropped, and junk is refused", async () => {
        await as(STRANGER, "select public.send_feedback('problem', 'Camera won''t open', null, null, $1)", [barId]);
        const row = (await db.query<Record<string, unknown>>("select bar_id from public.feedback where user_id = $1", [STRANGER])).rows[0];
        expect(row.bar_id).toBeNull();
        await expect(as(STRANGER, "select public.send_feedback('rant', 'x')")).rejects.toThrow(/Pick idea/);
        await expect(as(STRANGER, "select public.send_feedback('idea', '   ')")).rejects.toThrow(/Write a message/);
    });

    test("20 a day per person", async () => {
        for (let i = 0; i < 19; i++) await as(STRANGER, "select public.send_feedback('other', $1)", ["note " + i]);
        await expect(as(STRANGER, "select public.send_feedback('other', 'one more')")).rejects.toThrow(/20 messages today/);
        await as(OWNER, "select public.send_feedback('other', 'still fine for someone else')");
    });
});

// Last: it removes STAFF from the bar
describe("My recipes", () => {
    let book = "";
    const settings = (target: string, data: object) => as(STAFF,
        "insert into public.records (bar_id, kind, id, data) values ($1, 'placeSettings', 'place', $2) on conflict (bar_id, kind, id) do update set data = excluded.data",
        [target, JSON.stringify(data)]);

    test("anyone can make their own book, and it's listed as theirs", async () => {
        book = (await as(STAFF, "select public.create_bar('My recipes') as id")).rows[0].id as string;
        await settings(book, { id: "place", recipesOnly: true, personal: true });
        const mine = await as(STAFF, "select public.my_personal_books() as id");
        expect(mine.rows).toEqual([{ id: book }]);
        const theirs = await as(OWNER, "select public.my_personal_books() as id");
        expect(theirs.rows).toEqual([]);
    });

    test("nobody else can be invited or join", async () => {
        await expect(as(STAFF, "insert into public.invites (bar_id, email, role) values ($1, 'someone@else.com', 'manager')", [book]))
            .rejects.toThrow(/just for you/);
        await expect(as(STAFF, "select public.make_invite_link($1, 'manager')", [book])).rejects.toThrow(/just for you/);
        // Even a row slipped in directly is skipped
        await db.exec(`insert into public.members (bar_id, user_id, email, role) values ('${book}', '${STRANGER}', 'someone@else.com', 'manager')`);
        const members = await as(STAFF, "select user_id from public.members where bar_id = $1", [book]);
        expect(members.rows).toEqual([{ user_id: STAFF }]);
        const peek = await as(STRANGER, "select count(*)::int as n from public.records where bar_id = $1", [book]);
        expect(peek.rows[0].n).toBe(0);
    });

    test("a place with a team can't be turned into someone's own book", async () => {
        await expect(as(OWNER,
            "insert into public.records (bar_id, kind, id, data) values ($1, 'placeSettings', 'place', '{\"id\":\"place\",\"recipesOnly\":false,\"personal\":true}') on conflict (bar_id, kind, id) do update set data = excluded.data",
            [barId])).rejects.toThrow(/just you/);
    });

    test("someone removed from a bar loses all of it at once, and keeps their own book", async () => {
        const before = await as(STAFF, "select count(*)::int as n from public.records where bar_id = $1", [barId]);
        expect(before.rows[0].n).toBeGreaterThan(0);
        await as(OWNER, "select public.remove_member($1, $2)", [barId, STAFF]);
        const after = await as(STAFF, "select count(*)::int as n from public.records where bar_id = $1", [barId]);
        expect(after.rows[0].n).toBe(0);
        const bars = await as(STAFF, "select bar_id from public.members where user_id = $1", [STAFF]);
        expect(bars.rows).toEqual([{ bar_id: book }]);
        const write = await as(STAFF, "insert into public.records (bar_id, kind, id, data) values ($1, 'countLines', 'x', '{}') returning id", [barId]).catch(() => null);
        expect(write?.rows ?? []).toEqual([]);
        const mine = await as(STAFF, "select public.my_personal_books() as id");
        expect(mine.rows).toEqual([{ id: book }]);
    });
});

describe("deleting a place, with 30 days to restore it", () => {
    let place = "";
    let code = "";
    const seen = (who: string) => as(who, "select count(*)::int as n from public.records where bar_id = $1", [place]).then((r) => r.rows[0].n);

    test("only an owner can delete it", async () => {
        place = (await as(OWNER, "select public.create_bar('Taco Mamacita') as id")).rows[0].id as string;
        await db.exec(`insert into public.members (bar_id, user_id, email, role) values ('${place}', '${STAFF}', 'staff@bar.com', 'staff')`);
        await as(OWNER, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipes', 'r1', '{}')", [place]);
        expect(await seen(STAFF)).toBe(1);
        await expect(as(STAFF, "select public.delete_place($1)", [place])).rejects.toThrow(/owner/);
        await expect(as(STRANGER, "select public.delete_place($1)", [place])).rejects.toThrow(/owner/);
    });

    test("once deleted, it's hidden from everyone, but not gone", async () => {
        await as(OWNER, "select public.delete_place($1)", [place]);
        expect(await seen(OWNER)).toBe(0);
        expect(await seen(STAFF)).toBe(0);
        const listed = await as(OWNER, "select bar_id from public.members where bar_id = $1", [place]);
        expect(listed.rows).toEqual([]);
        const bars = await as(OWNER, "select id from public.bars where id = $1", [place]);
        expect(bars.rows).toEqual([]);
        await expect(as(OWNER, "insert into public.records (bar_id, kind, id, data) values ($1, 'recipes', 'r2', '{}')", [place])).rejects.toThrow();
        const kept = await db.query<{ n: number }>("select count(*)::int as n from public.records where bar_id = $1", [place]);
        expect(kept.rows[0].n).toBe(1);
        code = (await db.query<{ restore_code: string }>("select restore_code from public.bars where id = $1", [place])).rows[0].restore_code;
        expect(code).toMatch(/^[0-9a-f]{64}$/);
    });

    test("its owners see it under Recently deleted; staff don't", async () => {
        const mine = await as(OWNER, "select bar_name from public.my_deleted_places()");
        expect(mine.rows).toEqual([{ bar_name: "Taco Mamacita" }]);
        const staff = await as(STAFF, "select bar_name from public.my_deleted_places()");
        expect(staff.rows).toEqual([]);
    });

    test("nobody can join it while it's deleted", async () => {
        await expect(db.exec(`insert into public.members (bar_id, user_id, email, role) values ('${place}', '${STRANGER}', 'someone@else.com', 'staff')`))
            .rejects.toThrow(/deleted/);
    });

    test("only an owner can restore it, and then everyone has it back", async () => {
        await expect(as(STAFF, "select * from public.restore_place($1)", [code])).rejects.toThrow(/owner/);
        await expect(as(STRANGER, "select * from public.restore_place($1)", [code])).rejects.toThrow(/owner/);
        const back = await as(OWNER, "select bar_name from public.restore_place($1)", [code]);
        expect(back.rows).toEqual([{ bar_name: "Taco Mamacita" }]);
        expect(await seen(STAFF)).toBe(1);
        await expect(as(OWNER, "select * from public.restore_place($1)", [code])).rejects.toThrow(/isn't deleted/);
    });

    test("restoring by id works from the app too", async () => {
        await as(OWNER, "select public.delete_place($1)", [place]);
        const back = await as(OWNER, "select bar_name from public.restore_place(null, $1)", [place]);
        expect(back.rows).toEqual([{ bar_name: "Taco Mamacita" }]);
    });

    test("after 30 days it can't be restored, and the nightly purge deletes it for real", async () => {
        await as(OWNER, "select public.delete_place($1)", [place]);
        await db.query("update public.bars set deleted_at = now() - interval '31 days' where id = $1", [place]);
        await expect(as(OWNER, "select * from public.restore_place(null, $1)", [place])).rejects.toThrow(/30 days/);
        const listed = await as(OWNER, "select bar_name from public.my_deleted_places()");
        expect(listed.rows).toEqual([]);
        const purged = await db.query<{ n: number }>("select public.purge_deleted_places() as n");
        expect(purged.rows[0].n).toBe(1);
        const left = await db.query<{ n: number }>("select count(*)::int as n from public.records where bar_id = $1", [place]);
        expect(left.rows[0].n).toBe(0);
    });

    test("the app can't run the purge itself", async () => {
        await expect(as(OWNER, "select public.purge_deleted_places()")).rejects.toThrow();
    });

    test("My recipes can't be deleted on its own", async () => {
        const book = (await as(STAFF, "select public.my_personal_books() as id")).rows[0].id as string;
        await expect(as(STAFF, "select public.delete_place($1)", [book])).rejects.toThrow(/My recipes/);
    });
});

describe("Free and Pro", () => {
    let place = "";
    const plan = (who: string, target: string) => as(who, "select * from public.my_plan($1)", [target]).then((r) => r.rows[0]);

    test("a new place starts on Free", async () => {
        place = (await as(OWNER, "select public.create_bar('Pro Test') as id")).rows[0].id as string;
        const mine = await plan(OWNER, place);
        expect(mine.status).toBe("free");
        expect(mine.is_pro).toBe(false);
        expect(mine.trial_ends_at).toBeNull();
        expect((await db.query<{ p: boolean }>("select public.bar_is_pro($1) as p", [place])).rows[0].p).toBe(false);
    });

    test("only its owner can try Pro: not staff, strangers, or someone signed out", async () => {
        await expect(as(STAFF, "select public.start_pro_trial($1)", [barId])).rejects.toThrow(/Only the owner/);
        await expect(as(STRANGER, "select public.start_pro_trial($1)", [place])).rejects.toThrow(/Only the owner/);
        await expect(as(null, "select public.start_pro_trial($1)", [place])).rejects.toThrow();
        expect((await plan(OWNER, place)).status).toBe("free");
    });

    test("Try Pro starts 30 days of Pro, no card", async () => {
        await as(OWNER, "select public.start_pro_trial($1)", [place]);
        const mine = await plan(OWNER, place);
        expect(mine.status).toBe("trialing");
        expect(mine.is_pro).toBe(true);
        expect(mine.has_billing).toBe(false);
        const days = (new Date(mine.trial_ends_at as string).getTime() - Date.now()) / 86400000;
        expect(Math.round(days)).toBe(30);
    });

    test("a location tries Pro once: not again during it, after it, or after paying", async () => {
        const again = () => as(OWNER, "select public.start_pro_trial($1)", [place]);
        const before = (await plan(OWNER, place)).trial_ends_at;
        await expect(again()).rejects.toThrow(/already used/);
        expect((await plan(OWNER, place)).trial_ends_at).toEqual(before);
        for (const status of ["active", "past_due", "canceled"]) {
            await db.query("update public.bar_plans set status = $2 where bar_id = $1", [place, status]);
            await expect(again()).rejects.toThrow(/already used/);
        }
        await db.query("update public.bar_plans set status = 'trialing' where bar_id = $1", [place]);
    });

    test("only people in the place can see its plan", async () => {
        const stranger = await as(STRANGER, "select * from public.my_plan($1)", [place]);
        expect(stranger.rows).toEqual([]);
    });

    test("the app can't read the table or change a plan", async () => {
        await expect(as(OWNER, "select * from public.bar_plans")).rejects.toThrow();
        await expect(as(OWNER, "update public.bar_plans set status = 'active' where bar_id = $1", [place])).rejects.toThrow();
        await expect(as(OWNER, "select public.bar_is_pro($1)", [place])).rejects.toThrow();
    });

    test("when the trial runs out it's Free, and nothing is deleted", async () => {
        await db.query("update public.bar_plans set trial_ends_at = now() - interval '1 day' where bar_id = $1", [place]);
        expect((await plan(OWNER, place)).is_pro).toBe(false);
        expect((await db.query<{ p: boolean }>("select public.bar_is_pro($1) as p", [place])).rows[0].p).toBe(false);
    });

    test("paying is Pro; a payment being retried stays Pro; cancelled is Free", async () => {
        await db.query("update public.bar_plans set status = 'active', stripe_customer_id = 'cus_1' where bar_id = $1", [place]);
        expect((await plan(OWNER, place)).is_pro).toBe(true);
        expect((await plan(OWNER, place)).has_billing).toBe(true);
        await db.query("update public.bar_plans set status = 'past_due' where bar_id = $1", [place]);
        expect((await plan(OWNER, place)).is_pro).toBe(true);
        await db.query("update public.bar_plans set status = 'canceled' where bar_id = $1", [place]);
        expect((await plan(OWNER, place)).is_pro).toBe(false);
    });

    test("a place with no plan row yet counts as Pro on the server (nothing breaks mid-setup)", async () => {
        await db.query("delete from public.bar_plans where bar_id = $1", [place]);
        expect((await db.query<{ p: boolean }>("select public.bar_is_pro($1) as p", [place])).rows[0].p).toBe(true);
    });
});


describe("typeable invite codes", () => {
    test("every link gets an 8-character code anyone can type, in any case, with or without the dash", async () => {
        const code = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        const row = await as(OWNER, "select short_code from public.invite_links where code = $1", [code]);
        const short = row.rows[0].short_code as string;
        expect(short).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
        const typed = short.slice(0, 4).toLowerCase() + "-" + short.slice(4);
        const found = await as(null, "select public.find_invite_code($1) as code", [typed]);
        expect(found.rows[0].code).toBe(code);
    });

    test("a wrong or turned-off code finds nothing", async () => {
        expect((await as(null, "select public.find_invite_code('ZZZZ-ZZZZ') as code")).rows[0].code).toBeNull();
        const code = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        const short = (await as(OWNER, "select short_code from public.invite_links where code = $1", [code])).rows[0].short_code as string;
        await as(OWNER, "select public.revoke_invite_link($1)", [code]);
        expect((await as(null, "select public.find_invite_code($1) as code", [short])).rows[0].code).toBeNull();
    });
});

describe("phone numbers", () => {
    const BARBACK = "00000000-0000-0000-0000-0000000ba7e1";

    test("owners and managers see the numbers of their people; staff and strangers don't", async () => {
        await db.exec(`insert into auth.users values ('${BARBACK}', 'barback@bar.com', now())`);
        const code = (await as(OWNER, "select public.make_invite_link($1) as code", [barId])).rows[0].code as string;
        await as(BARBACK, "select public.join_with_link($1)", [code]);
        await as(BARBACK, "select public.set_my_phone('(423) 555-0142')");
        const owner = await as(OWNER, "select user_id, phone from public.team_phones($1)", [barId]);
        expect(owner.rows).toEqual([{ user_id: BARBACK, phone: "(423) 555-0142" }]);
        expect((await as(BARBACK, "select * from public.team_phones($1)", [barId])).rows).toEqual([]);
        expect((await as(STRANGER, "select * from public.team_phones($1)", [barId])).rows).toEqual([]);
        await expect(as(BARBACK, "select * from public.member_phones")).rejects.toThrow();
    });

    test("only something that looks like a number is saved, and blank takes it away", async () => {
        await expect(as(BARBACK, "select public.set_my_phone('call me maybe')")).rejects.toThrow(/phone number/);
        await as(BARBACK, "select public.set_my_phone('')");
        expect((await as(OWNER, "select * from public.team_phones($1)", [barId])).rows).toEqual([]);
        await expect(as(null, "select public.set_my_phone('555')")).rejects.toThrow();
    });
});


describe("the waste log: staff add, managers change", () => {
    const BARBACK = "00000000-0000-0000-0000-0000000ba7e1";     // staff, from "phone numbers"
    const upsert = "insert into public.records (bar_id, kind, id, data, deleted) values ($1, 'wasteEntries', $2, $3::jsonb, $4) "
        + "on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted";

    test("staff can add what they wasted, and the app can send it again", async () => {
        await as(BARBACK, upsert, [barId, "w1", '{"quantity":1}', false]);
        await as(BARBACK, upsert, [barId, "w1", '{"quantity":1}', false]);       // a retry: nothing changes
        const row = await db.query("select data from public.records where kind = 'wasteEntries' and id = 'w1'");
        expect(row.rows[0].data).toEqual({ quantity: 1 });
    });

    test("staff can't change or remove an entry; managers and owners can", async () => {
        await expect(as(BARBACK, upsert, [barId, "w1", '{"quantity":3}', false])).rejects.toThrow(/Only a manager/);
        await expect(as(BARBACK, upsert, [barId, "w1", '{"quantity":1}', true])).rejects.toThrow(/Only a manager/);
        await as(OWNER, upsert, [barId, "w1", '{"quantity":2}', false]);
        await as(OWNER, upsert, [barId, "w1", '{"quantity":2}', true]);
        const row = await db.query("select deleted from public.records where kind = 'wasteEntries' and id = 'w1'");
        expect(row.rows[0].deleted).toBe(true);
    });
});


describe("the GM", () => {
    const BOSS = "00000000-0000-0000-0000-0000000a6001";      // owner
    const GM = "00000000-0000-0000-0000-0000000a6002";
    const LEAD = "00000000-0000-0000-0000-0000000a6003";      // a manager (shift lead)
    const BACK = "00000000-0000-0000-0000-0000000a6004";      // staff
    const LEAD2 = "00000000-0000-0000-0000-0000000a6005";
    let place = "";
    const upsert = "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4::jsonb) "
        + "on conflict (bar_id, kind, id) do update set data = excluded.data";
    const join = async (who: string, role: "manager" | "staff") => {
        const code = (await as(BOSS, "select public.make_invite_link($1, $2) as code", [place, role])).rows[0].code as string;
        await as(who, "select public.join_with_link($1)", [code]);
    };

    test("an owner makes someone the GM; nobody else can", async () => {
        await db.exec(`insert into auth.users values ('${BOSS}', 'boss@gm.com', now()), ('${GM}', 'gm@gm.com', now()),
            ('${LEAD}', 'lead@gm.com', now()), ('${BACK}', 'back@gm.com', now()), ('${LEAD2}', 'lead2@gm.com', now())`);
        place = (await as(BOSS, "select public.create_bar('The Copper Still') as id")).rows[0].id as string;
        await join(GM, "staff");
        await join(LEAD, "manager");
        await join(BACK, "staff");
        await expect(as(LEAD, "select public.set_gm($1, $2, true)", [place, GM])).rejects.toThrow(/Only an owner/);
        await as(BOSS, "select public.set_gm($1, $2, true)", [place, GM]);
        const row = await db.query("select role, gm from public.members where bar_id = $1 and user_id = $2", [place, GM]);
        expect(row.rows[0]).toEqual({ role: "manager", gm: true });
        expect((await as(GM, "select public.can_run($1) as ok", [place])).rows[0].ok).toBe(true);
        expect((await as(LEAD, "select public.can_run($1) as ok", [place])).rows[0].ok).toBe(false);
    });

    test("the GM invites managers; a manager only invites staff", async () => {
        await as(GM, "select public.make_invite_link($1, 'manager')", [place]);
        await expect(as(LEAD, "select public.make_invite_link($1, 'manager')", [place])).rejects.toThrow(/can't make/);
        await as(LEAD, "select public.make_invite_link($1, 'staff')", [place]);
        await as(GM, "insert into public.invites (bar_id, email, role) values ($1, 'newlead@gm.com', 'manager')", [place]);
        await expect(as(LEAD, "insert into public.invites (bar_id, email, role) values ($1, 'x@gm.com', 'manager')", [place])).rejects.toThrow();
    });

    test("the GM moves managers and staff, but never an owner or another GM", async () => {
        await as(GM, "select public.set_member_role($1, $2, 'manager')", [place, BACK]);
        await as(GM, "select public.set_member_role($1, $2, 'staff')", [place, BACK]);
        await expect(as(GM, "select public.set_member_role($1, $2, 'owner')", [place, BACK])).rejects.toThrow(/Only an owner/);
        await expect(as(GM, "select public.set_member_role($1, $2, 'staff')", [place, BOSS])).rejects.toThrow(/Only an owner/);
        await expect(as(LEAD, "select public.set_member_role($1, $2, 'manager')", [place, BACK])).rejects.toThrow(/Only an owner or the GM/);
    });

    test("removing: managers remove staff, the GM removes managers, only an owner removes the GM", async () => {
        await join(LEAD2, "manager");
        await expect(as(LEAD, "select public.remove_member($1, $2)", [place, LEAD2])).rejects.toThrow(/only remove staff/);
        await as(GM, "select public.remove_member($1, $2)", [place, LEAD2]);
        await expect(as(LEAD, "select public.remove_member($1, $2)", [place, GM])).rejects.toThrow();
        await as(LEAD, "select public.remove_member($1, $2)", [place, BACK]);
        await join(BACK, "staff");
        const left = await db.query("select user_id from public.members where bar_id = $1 order by user_id", [place]);
        expect(left.rows.map((r) => r.user_id)).toEqual([BOSS, GM, LEAD, BACK].sort());
    });

    test("a manager drafts an order but can't send it; the GM sends it", async () => {
        await as(LEAD, upsert, [place, "orders", "o1", '{"status":"draft","vendorId":"v1"}']);
        await as(LEAD, upsert, [place, "orders", "o1", '{"status":"draft","vendorId":"v1","note":"extra limes"}']);
        await expect(as(LEAD, upsert, [place, "orders", "o1", '{"status":"sent","vendorId":"v1"}'])).rejects.toThrow(/GM or an owner can send/);
        await expect(as(LEAD, upsert, [place, "orders", "o2", '{"status":"sent","vendorId":"v1"}'])).rejects.toThrow(/GM or an owner can send/);
        await as(GM, upsert, [place, "orders", "o1", '{"status":"sent","vendorId":"v1"}']);
        await as(LEAD, upsert, [place, "orders", "o1", '{"status":"sent","vendorId":"v1","note":"back door"}']);      // a note on a sent one is fine
        await as(LEAD, upsert, [place, "orders", "o1", '{"status":"received","vendorId":"v1"}']);       // receiving is fine
    });

    test("a manager changes a menu price, and the owner and GM get an alert; their own changes don't", async () => {
        await as(LEAD, upsert, [place, "recipes", "r1", '{"name":"Gimlet","menuPrice":12}']);       // new: no alert
        await as(LEAD, upsert, [place, "recipes", "r1", '{"name":"Gimlet","menuPrice":12}']);       // same price: no alert
        await as(LEAD, upsert, [place, "recipes", "r1", '{"name":"Gimlet","menuPrice":13}']);
        await as(GM, upsert, [place, "recipes", "r1", '{"name":"Gimlet","menuPrice":14}']);
        await as(BOSS, upsert, [place, "recipes", "r1", '{"name":"Gimlet","menuPrice":15}']);
        const seen = await as(GM, "select recipe_name, old_price, new_price, by_user from public.alerts where bar_id = $1", [place]);
        expect(seen.rows).toEqual([{ recipe_name: "Gimlet", old_price: "12", new_price: "13", by_user: LEAD }]);
        expect((await as(BOSS, "select count(*)::int as n from public.alerts where bar_id = $1", [place])).rows[0].n).toBe(1);
        expect((await as(LEAD, "select count(*)::int as n from public.alerts where bar_id = $1", [place])).rows[0].n).toBe(0);
        await expect(as(LEAD, "insert into public.alerts (bar_id, recipe_id) values ($1, 'x')", [place])).rejects.toThrow();
    });

    test("a phone saves its notification token for whoever's signed in", async () => {
        await as(GM, "select public.save_push_token($1)", ["a".repeat(64)]);
        await expect(as(GM, "select public.save_push_token('short')")).rejects.toThrow(/notification token/);
        await expect(as(GM, "select * from public.push_tokens")).rejects.toThrow();
        await as(BOSS, "select public.save_push_token($1)", ["a".repeat(64)]);       // the phone changed hands
        const row = await db.query("select user_id from public.push_tokens");
        expect(row.rows).toEqual([{ user_id: BOSS }]);
        await as(BOSS, "select public.forget_push_token($1)", ["a".repeat(64)]);
        expect((await db.query("select count(*)::int as n from public.push_tokens")).rows[0].n).toBe(0);
    });

    test("a note for tonight is claimed once, by the server only", async () => {
        const today = new Date().toISOString().slice(0, 10);
        await as(LEAD, upsert, [place, "preshiftNotes", "n1", JSON.stringify({ day: today, text: "Patio at 5", createdBy: LEAD })]);
        await as(LEAD, upsert, [place, "preshiftNotes", "old", JSON.stringify({ day: "2020-01-01", text: "Old", createdBy: LEAD })]);
        await expect(as(LEAD, "select * from public.claim_tonight_notes($1)", [place])).rejects.toThrow();
        await expect(as(BOSS, "select * from public.note_pushes")).rejects.toThrow();
        const claim = () => db.query("select * from public.claim_tonight_notes($1)", [place]);
        expect((await claim()).rows).toEqual([{ note_id: "n1", posted_by: LEAD }]);
        expect((await claim()).rows).toEqual([]);
    });

    test("a phone keeps its language, and nobody changes someone else's", async () => {
        const phone = "b".repeat(64);
        await as(LEAD, "select public.save_push_token($1)", [phone]);
        await as(LEAD, "select public.set_push_language($1, 'es')", [phone]);
        await as(GM, "select public.set_push_language($1, 'en')", [phone]);
        expect((await db.query("select language from public.push_tokens where token = $1", [phone])).rows).toEqual([{ language: "es" }]);
        await as(LEAD, "select public.forget_push_token($1)", [phone]);
    });

    test("a nickname shows in every location, comes along to new ones, and is on price alerts", async () => {
        await as(LEAD, "select public.set_my_nickname('  Jess ')");
        const mine = async () => (await as(LEAD, "select nickname from public.members where user_id = $1", [LEAD])).rows.map((r) => r.nickname);
        expect(new Set(await mine())).toEqual(new Set(["Jess"]));
        await expect(as(LEAD, "select public.set_my_nickname($1)", ["x".repeat(31)])).rejects.toThrow(/under 30/);
        await as(LEAD, upsert, [place, "recipes", "r9", '{"name":"Paloma","menuPrice":10}']);
        await as(LEAD, upsert, [place, "recipes", "r9", '{"name":"Paloma","menuPrice":11}']);
        expect((await as(GM, "select by_name from public.alerts where recipe_id = 'r9'")).rows).toEqual([{ by_name: "Jess" }]);
        await db.exec(`update auth.users set raw_user_meta_data = '{"nickname":"Jess"}' where id = '${LEAD}'`);
        await as(LEAD, "select public.create_bar('Jess''s place')");
        expect(new Set(await mine())).toEqual(new Set(["Jess"]));
        await as(LEAD, "select public.set_my_nickname('')");
        expect(new Set(await mine())).toEqual(new Set([""]));
    });

    test("taking GM away, or moving them to staff, makes them a plain member again", async () => {
        await as(BOSS, "select public.set_gm($1, $2, false)", [place, GM]);
        expect((await as(GM, "select public.can_run($1) as ok", [place])).rows[0].ok).toBe(false);
        await as(BOSS, "select public.set_gm($1, $2, true)", [place, GM]);
        await as(BOSS, "select public.set_member_role($1, $2, 'staff')", [place, GM]);
        const row = await db.query("select role, gm from public.members where bar_id = $1 and user_id = $2", [place, GM]);
        expect(row.rows[0]).toEqual({ role: "staff", gm: false });
    });
});

describe("security.sql", () => {
    const BOSS = "00000000-0000-0000-0000-000000000aa1";
    const LEAD = "00000000-0000-0000-0000-000000000aa2";
    const BAR_BACK = "00000000-0000-0000-0000-000000000aa3";
    const GM = "00000000-0000-0000-0000-000000000aa4";
    let place = "";
    const link = async (role: string) => (await as(BOSS, "select public.make_invite_link($1, $2) as code", [place, role])).rows[0].code as string;
    const handoff = async () => (await as(BOSS, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
    const join = (who: string, code: string) => as(who, "select public.join_with_link($1)", [code]);
    const works = async (code: string) => (await as(null, "select * from public.peek_invite_link($1)", [code])).rows.length === 1;
    const roleOf = async (who: string) => (await as(who, "select public.my_role($1) as role", [place])).rows[0].role;
    const put = (who: string, kind: string, id: string, data: object) => as(who,
        "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4)", [place, kind, id, JSON.stringify(data)]);

    beforeAll(async () => {
        await db.exec(`insert into auth.users values ('${BOSS}', 'boss@s.com', now()), ('${LEAD}', 'lead@s.com', now()),
            ('${BAR_BACK}', 'barback@s.com', now()), ('${GM}', 'gm@s.com', now())`);
        place = (await as(BOSS, "select public.create_bar('Security') as id")).rows[0].id as string;
        await join(LEAD, await link("manager"));
        await join(GM, await link("manager"));
        await as(BOSS, "select public.set_gm($1, $2, true)", [place, GM]);
        await join(BAR_BACK, await link("staff"));
    });

    test("only an owner sees a hand-over link, so a manager can't make themselves the owner", async () => {
        await handoff();
        await link("manager");
        await link("staff");
        const seen = async (who: string) => [...new Set((await as(who, "select role from public.invite_links where bar_id = $1", [place])).rows.map((r) => r.role))].sort();
        expect(await seen(BOSS)).toEqual(["manager", "owner", "staff"]);
        expect(await seen(GM)).toEqual(["manager", "staff"]);
        expect(await seen(LEAD)).toEqual(["staff"]);
        expect(await seen(BAR_BACK)).toEqual([]);
    });

    test("someone removed can't come back with an old link or a waiting email invite", async () => {
        const staffLink = await link("staff"), managerLink = await link("manager"), owners = await handoff();
        await as(BOSS, "insert into public.invites (bar_id, email, role) values ($1, 'barback@s.com', 'manager'), ($1, 'newhire@s.com', 'staff')", [place]);
        await as(LEAD, "select public.remove_member($1, $2)", [place, BAR_BACK]);
        await expect(join(BAR_BACK, staffLink)).rejects.toThrow(/doesn't work anymore/);
        await expect(join(BAR_BACK, managerLink)).rejects.toThrow(/doesn't work anymore/);
        await as(BAR_BACK, "select public.accept_invites()");
        expect(await roleOf(BAR_BACK)).toBeNull();
        // someone else's invite, and a hand-over staff never saw, are left alone
        expect((await as(BOSS, "select email from public.invites where bar_id = $1", [place])).rows).toEqual([{ email: "newhire@s.com" }]);
        expect(await works(owners)).toBe(true);
        // and a fresh link lets them in, if that's what the manager wants
        await join(BAR_BACK, await link("staff"));
        expect(await roleOf(BAR_BACK)).toBe("staff");
    });

    test("moving someone down turns links off; moving up, or no change, doesn't", async () => {
        const staffLink = await link("staff"), managerLink = await link("manager"), owners = await handoff();
        await as(BOSS, "select public.set_member_role($1, $2, 'manager')", [place, BAR_BACK]);
        await as(BOSS, "select public.set_member_role($1, $2, 'manager')", [place, BAR_BACK]);
        expect(await works(managerLink)).toBe(true);
        await as(BOSS, "select public.set_member_role($1, $2, 'staff')", [place, BAR_BACK]);
        expect([await works(staffLink), await works(managerLink), await works(owners)]).toEqual([false, false, false]);
    });

    test("handing over still works with the links rule on", async () => {
        const other = (await as(BOSS, "select public.create_bar('Handed over') as id")).rows[0].id as string;
        const code = (await as(BOSS, "select public.make_handoff_link($1) as code", [other])).rows[0].code;
        await as(LEAD, "select public.join_with_link($1)", [code]);
        const roles = await as(LEAD, "select email, role from public.members where bar_id = $1 order by email", [other]);
        expect(roles.rows).toEqual([{ email: "boss@s.com", role: "manager" }, { email: "lead@s.com", role: "owner" }]);
    });

    test("a record can't be turned into another kind, id or location", async () => {
        await put(BOSS, "wasteEntries", "sec-w", { quantity: 6 });
        await expect(as(BAR_BACK, "update public.records set kind = 'prepCounts' where bar_id = $1 and id = 'sec-w'", [place])).rejects.toThrow(/different one/);
        await expect(as(BAR_BACK, "update public.records set id = 'x' where bar_id = $1 and id = 'sec-w'", [place])).rejects.toThrow(/different one/);
        const own = (await as(BAR_BACK, "select public.create_bar('Elsewhere') as id")).rows[0].id;
        await expect(as(BAR_BACK, "update public.records set bar_id = $2 where bar_id = $1 and id = 'sec-w'", [place, own])).rejects.toThrow(/different one/);
        await put(LEAD, "vendors", "sec-o", { status: "sent" });
        await expect(as(LEAD, "update public.records set kind = 'orders' where bar_id = $1 and id = 'sec-o'", [place])).rejects.toThrow(/different one/);
        // an ordinary save still works
        expect((await as(BOSS, "update public.records set data = '{}' where bar_id = $1 and id = 'sec-w' returning id", [place])).rows).toHaveLength(1);
    });

    test("staff get what their screens use, and none of the money; everyone else gets it all", async () => {
        // Every kind the app has is on one side or the other. Added a new one? Decide here:
        // IF staff need it, add it to staff_can_read() in security.sql, ELSE add it to this list.
        const PRIVATE = ["vendors", "priceEntries", "orders", "orderLines", "invoices", "invoiceLines", "invoiceCharges",
            "invoiceItemLinks", "salesImports", "salesLines", "posLinks", "addOns"].sort();
        // (put in straight from the server, past the rules about who writes what)
        await db.exec("alter table public.records disable trigger user");
        for (const kind of KINDS) {
            await db.query("insert into public.records (bar_id, kind, id, data) values ($1, $2, 'sec-all', '{\"shared\": true}') on conflict do nothing", [place, kind]);
        }
        await db.exec("alter table public.records enable trigger user");
        const kinds = async (who: string) => (await as(who, "select kind from public.records where bar_id = $1 and id = 'sec-all'", [place])).rows.map((r) => r.kind as string);
        const staff = await kinds(BAR_BACK);
        expect(KINDS.filter((k) => !staff.includes(k)).sort()).toEqual(PRIVATE);
        expect((await kinds(LEAD)).sort()).toEqual([...KINDS].sort());
        // and anything staff can save, they can read back (or saving it would fail)
        const stuck = await db.query("select k from unnest($1::text[]) k where public.staff_can_write(k) and not public.staff_can_read(k)", [KINDS]);
        expect(stuck.rows).toEqual([]);
    });

    describe("scan caps", () => {
        const SCANNER = "00000000-0000-0000-0000-000000000aa5";
        const bars: string[] = [];
        const claim = async (bar: string, pages: number, who = SCANNER) => {
            await db.exec("set role service_role;");
            try {
                return (await db.query<Record<string, unknown>>("select * from public.claim_scan($1, $2, $3, 'recipe')", [bar, who, pages])).rows[0];
            } finally {
                await db.exec("reset role;");
            }
        };
        beforeAll(async () => {
            await db.exec(`insert into auth.users values ('${SCANNER}', 'scan@s.com', now()); delete from public.invoice_scans;
                update public.scan_caps set person_daily = 5, person_monthly = 8, app_daily = 12, app_monthly = 100;`);
            for (let i = 0; i < 3; i++) bars.push((await as(SCANNER, "select public.create_bar($1) as id", ["Scan " + i])).rows[0].id as string);
        });

        test("more locations don't mean more scans, and neither does deleting one", async () => {
            expect((await claim(bars[0], 3)).scan_id).not.toBeNull();
            expect((await claim(bars[1], 2)).scan_id).not.toBeNull();
            await expect(claim(bars[2], 1)).rejects.toThrow(/5 pages one person can scan in a day/);
            await as(SCANNER, "select public.delete_place($1)", [bars[0]]);
            await expect(claim(bars[2], 1)).rejects.toThrow(/one person/);
            // someone else can still scan
            expect((await claim(place, 1, BOSS)).scan_id).not.toBeNull();
        });

        test("a location you gave its own limits isn't held to the per-person cap", async () => {
            await db.exec(`insert into public.scan_limits (bar_id, recipe_daily_limit, recipe_monthly_limit) values ('${bars[2]}', 50, 500)`);
            expect((await claim(bars[2], 4)).scan_id).not.toBeNull();
        });

        test("all of Agave has a cap too", async () => {
            expect((await claim(place, 2, BOSS)).scan_id).not.toBeNull();       // 12 pages today
            await expect(claim(place, 1, GM)).rejects.toThrow(/taking a break/);
        });

        test("the app can't read or change the caps, or claim a scan", async () => {
            await expect(as(BOSS, "select * from public.scan_caps")).rejects.toThrow();
            await expect(as(BOSS, "update public.scan_caps set app_daily = 99999")).rejects.toThrow();
            await expect(as(BOSS, "select * from public.claim_scan($1, $2, 1, 'recipe')", [place, BOSS])).rejects.toThrow();
        });
    });
});

describe("invites.sql", () => {
    const ROOF = "00000000-0000-0000-0000-0000000001a1";
    const JESS = "00000000-0000-0000-0000-0000000001a2";
    const SAM = "00000000-0000-0000-0000-0000000001a3";       // never confirmed their email
    let here = "", there = "", closed = "";
    const links: Record<string, string> = {};
    const peek = async (who: string | null, bar: string) => (await as(who, "select * from public.peek_invite_link($1)", [links[bar]])).rows;
    const placesOf = async (who: string) => (await as(who, "select bar_id from public.members where user_id = $1", [who])).rows.map((r) => r.bar_id).sort();
    const invite = (bar: string, email: string) => as(ROOF, "insert into public.invites (bar_id, email, role) values ($1, $2, 'staff')", [bar, email]);

    beforeAll(async () => {
        await db.exec(`insert into auth.users values ('${ROOF}', 'roof@bar.com', now()), ('${JESS}', 'jess@bar.com', now()), ('${SAM}', 'sam@bar.com', null)`);
        const bar = async (name: string) => (await as(ROOF, "select public.create_bar($1) as id", [name])).rows[0].id as string;
        here = await bar("The Rooftop");
        there = await bar("The Rooftop");
        closed = await bar("Closed");
        for (const id of [here, there, closed]) links[id] = (await as(ROOF, "select public.make_invite_link($1, 'staff') as code", [id])).rows[0].code as string;
        await as(JESS, "select public.join_with_link($1)", [links[here]]);
    });

    test("a link says whether I'm in that exact location, even with two of the same name", async () => {
        expect(await peek(JESS, here)).toEqual([{ bar_name: "The Rooftop", role: "staff", recipe_book: false, already_in: here }]);
        expect(await peek(JESS, there)).toEqual([{ bar_name: "The Rooftop", role: "staff", recipe_book: false, already_in: null }]);
    });

    test("before signing in, it says nothing about anyone", async () => {
        expect((await peek(null, here))[0].already_in).toBeNull();
        expect((await peek(SAM, here))[0].already_in).toBeNull();
    });

    test("joining the other one works, and both stay", async () => {
        await as(JESS, "select public.join_with_link($1)", [links[there]]);
        expect(await placesOf(JESS)).toEqual([here, there].sort());
    });

    test("a deleted location: its link stops, and its email invite waits while the others go through", async () => {
        await db.exec(`delete from public.members where user_id = '${JESS}'`);
        await invite(here, "jess@bar.com");
        await invite(closed, "jess@bar.com");
        await as(ROOF, "select public.delete_place($1)", [closed]);
        expect(await peek(JESS, closed)).toEqual([]);
        expect((await as(JESS, "select public.accept_invites() as n")).rows).toEqual([{ n: 1 }]);
        expect(await placesOf(JESS)).toEqual([here]);
        expect((await as(JESS, "select public.accept_invites() as n")).rows).toEqual([{ n: 0 }]);

        // Restored: the waiting invite works
        await db.exec(`update public.bars set deleted_at = null where id = '${closed}'`);
        expect((await as(JESS, "select public.accept_invites() as n")).rows).toEqual([{ n: 1 }]);
        expect(await placesOf(JESS)).toEqual([here, closed].sort());
        expect((await db.query("select 1 from public.invites where email = 'jess@bar.com'")).rows).toEqual([]);
    });

    test("still only for confirmed emails, only their own, and only signed in", async () => {
        await invite(here, "sam@bar.com");
        expect((await as(SAM, "select public.accept_invites() as n")).rows).toEqual([{ n: 0 }]);
        expect((await as(JESS, "select public.accept_invites() as n")).rows).toEqual([{ n: 0 }]);
        expect(await placesOf(SAM)).toEqual([]);
        await expect(as(null, "select public.accept_invites()")).rejects.toThrow(/permission denied/);
    });
});


describe("fixes from the code review", () => {
    const BOSS = "00000000-0000-0000-0000-0000000f1001";      // owner
    const GM = "00000000-0000-0000-0000-0000000f1002";
    const LEAD = "00000000-0000-0000-0000-0000000f1003";      // a manager
    const BACK = "00000000-0000-0000-0000-0000000f1004";      // staff
    let place = "";
    const upsert = "insert into public.records (bar_id, kind, id, data) values ($1, $2, $3, $4::jsonb) "
        + "on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted returning data";
    const save = (who: string, kind: string, id: string, data: object | null) => as(who,
        "insert into public.records (bar_id, kind, id, data, deleted) values ($1, $2, $3, $4::jsonb, $5) "
        + "on conflict (bar_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted returning data",
        [place, kind, id, data === null ? null : JSON.stringify(data), data === null]);
    const join = async (who: string, role: "manager" | "staff") => {
        const code = (await as(BOSS, "select public.make_invite_link($1, $2) as code", [place, role])).rows[0].code as string;
        await as(who, "select public.join_with_link($1)", [code]);
    };

    test("set up a location with an owner, a GM, a manager and staff", async () => {
        await db.exec(`insert into auth.users values ('${BOSS}', 'boss@fix.com', now()), ('${GM}', 'gm@fix.com', now()),
            ('${LEAD}', 'lead@fix.com', now()), ('${BACK}', 'back@fix.com', now())`);
        place = (await as(BOSS, "select public.create_bar('The Review Room') as id")).rows[0].id as string;
        await join(GM, "manager");
        await join(LEAD, "manager");
        await join(BACK, "staff");
        await as(BOSS, "select public.set_gm($1, $2, true)", [place, GM]);
        expect(upsert).toContain("on conflict");
    });

    test("managers and the GM save location settings; only the owner changes what it's for", async () => {
        await save(BOSS, "placeSettings", "place", { id: "place", recipesOnly: false });
        await save(GM, "placeSettings", "place", { id: "place", recipesOnly: false, address: "1 Main St", managerTitle: "Shift lead" });
        await save(LEAD, "placeSettings", "place", { id: "place", recipesOnly: false, address: "2 Main St", brandColor: "blue" });
        await expect(save(LEAD, "placeSettings", "place", { id: "place", recipesOnly: true })).rejects.toThrow(/Only an owner/);
        await expect(save(GM, "placeSettings", "place", { id: "place", recipesOnly: false, personal: true })).rejects.toThrow(/Only/);
        const saved = await as(BOSS, "select data from public.records where bar_id = $1 and kind = 'placeSettings'", [place]);
        expect(saved.rows[0].data).toMatchObject({ address: "2 Main St", brandColor: "blue" });
        // Staff still can't change any of it
        const tried = await save(BACK, "placeSettings", "place", { id: "place", recipesOnly: false }).catch(() => ({ rows: [] }));
        expect(tried.rows).toEqual([]);
    });

    test("a brand-new location's settings: only the owner starts one as Just recipes", async () => {
        const other = (await as(BOSS, "select public.create_bar('Second Room') as id")).rows[0].id as string;
        await db.exec(`insert into public.members (bar_id, user_id, email, role) values ('${other}', '${LEAD}', 'lead@fix.com', 'manager')`);
        const first = (who: string, on: boolean) => as(who, "insert into public.records (bar_id, kind, id, data) values ($1, 'placeSettings', 'place', $2::jsonb)",
            [other, JSON.stringify({ id: "place", recipesOnly: on })]);
        await expect(first(LEAD, true)).rejects.toThrow(/Only an owner/);
        await first(LEAD, false);
    });

    test("a location is deleted only through delete_place, and only its name can be changed directly", async () => {
        await as(BOSS, "update public.bars set name = 'The Review Bar' where id = $1", [place]);
        expect((await db.query("select name from public.bars where id = $1", [place])).rows).toEqual([{ name: "The Review Bar" }]);
        await expect(as(BOSS, "delete from public.bars where id = $1", [place])).rejects.toThrow(/permission denied/);
        await expect(as(BOSS, "update public.bars set deleted_at = now() - interval '40 days' where id = $1", [place])).rejects.toThrow(/permission denied/);
        await expect(as(BOSS, "update public.bars set restore_code = 'x' where id = $1", [place])).rejects.toThrow(/permission denied/);
        expect((await db.query("select count(*)::int as n from public.bars where id = $1 and deleted_at is null", [place])).rows[0].n).toBe(1);
        // The real way still works, and can be undone
        await as(BOSS, "select public.delete_place($1)", [place]);
        await as(BOSS, "select public.restore_place(target => $1)", [place]);
        expect((await db.query("select count(*)::int as n from public.bars where id = $1 and deleted_at is null", [place])).rows[0].n).toBe(1);
    });

    test("removing a note takes everyone's Heard! with it; staff still only touch their own", async () => {
        await save(BOSS, "preshiftNotes", "fix-n1", { id: "fix-n1", text: "Big party at 8" });
        await save(BACK, "heard", "note:fix-n1|" + BACK, { id: "note:fix-n1|" + BACK, about: "note:fix-n1", userId: BACK });
        await save(LEAD, "heard", "note:fix-n1|" + LEAD, { id: "note:fix-n1|" + LEAD, about: "note:fix-n1", userId: LEAD });
        await expect(save(BACK, "heard", "note:fix-n1|" + LEAD, null)).rejects.toThrow(/yourself/);
        await expect(save(LEAD, "heard", "note:fix-n1|" + BACK, { id: "x", about: "note:fix-n1", userId: LEAD })).rejects.toThrow(/yourself/);
        await save(LEAD, "preshiftNotes", "fix-n1", null);
        await save(LEAD, "heard", "note:fix-n1|" + BACK, null);
        await save(LEAD, "heard", "note:fix-n1|" + LEAD, null);
        const left = await db.query("select count(*)::int as n from public.records where bar_id = $1 and kind = 'heard' and not deleted", [place]);
        expect(left.rows[0].n).toBe(0);
    });

    test("removed pictures really go: deleting a file works for whoever may delete it", async () => {
        const photo = place + "/abc.jpg";
        await db.exec(`insert into storage.objects values ('recipe-photos', '${photo}'), ('avatars', '${BACK}/me.jpg'), ('avatars', '${LEAD}/me.jpg')`);
        // Staff can't, and someone else's avatar can't be touched
        expect((await as(BACK, "delete from storage.objects where bucket_id = 'recipe-photos' and name = $1 returning name", [photo])).rows).toEqual([]);
        expect((await as(BACK, "delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name", [LEAD + "/me.jpg"])).rows).toEqual([]);
        // The way Storage deletes: it has to see the file to delete it
        expect((await as(LEAD, "delete from storage.objects where bucket_id = 'recipe-photos' and name = $1 returning name", [photo])).rows).toEqual([{ name: photo }]);
        expect((await as(BACK, "delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name", [BACK + "/me.jpg"])).rows).toEqual([{ name: BACK + "/me.jpg" }]);
        // Nobody can list another location's pictures
        await db.exec(`insert into storage.objects values ('recipe-photos', '${barId}/theirs.jpg')`);
        expect((await as(LEAD, "select name from storage.objects where bucket_id = 'recipe-photos'")).rows).toEqual([]);
    });

    test("recipes never keep a labor wage or time", async () => {
        const kept = await save(LEAD, "recipes", "fix-r1", { id: "fix-r1", name: "Gimlet", menuPrice: 12, laborWage: 18, laborMinutes: 1 });
        expect(kept.rows[0].data).toEqual({ id: "fix-r1", name: "Gimlet", menuPrice: 12 });
        // Ones saved before: running the file again wipes them, even in a Just recipes place
        await db.exec(`alter table public.records disable trigger user;
            insert into public.records (bar_id, kind, id, data) values ('${place}', 'recipes', 'fix-r2', '{"id":"fix-r2","name":"Old","laborWage":20}');
            alter table public.records enable trigger user;`);
        await db.exec(readFileSync(new URL("./review-fixes.sql", import.meta.url), "utf8"));
        const old = await db.query("select data from public.records where bar_id = $1 and id = 'fix-r2'", [place]);
        expect(old.rows[0].data).toEqual({ id: "fix-r2", name: "Old" });
        const anyLeft = await db.query("select count(*)::int as n from public.records where kind = 'recipes' and (data ? 'laborWage' or data ? 'laborMinutes')");
        expect(anyLeft.rows[0].n).toBe(0);
    });
    test("a GM handed the location isn't still a GM; neither is the one who handed it over", async () => {
        const code = (await as(BOSS, "select public.make_handoff_link($1) as code", [place])).rows[0].code as string;
        await as(GM, "select public.join_with_link($1)", [code]);
        const rows = await db.query("select user_id, role, gm from public.members where bar_id = $1 and user_id in ($2, $3) order by role", [place, GM, BOSS]);
        expect(rows.rows).toEqual([{ user_id: BOSS, role: "manager", gm: false }, { user_id: GM, role: "owner", gm: false }]);
        // Moving them down later doesn't bring a GM back
        await as(GM, "select public.set_member_role($1, $2, 'owner')", [place, BOSS]);
        await as(BOSS, "select public.set_member_role($1, $2, 'manager')", [place, GM]);
        expect((await as(GM, "select public.can_run($1) as ok", [place])).rows[0].ok).toBe(false);
    });
});

describe("server-limits.sql", () => {
    const ONE = "00000000-0000-0000-0000-000000000ab1";
    const TWO = "00000000-0000-0000-0000-000000000ab2";
    const places: string[] = [];
    const server = async <T>(run: () => Promise<T>): Promise<T> => {
        await db.exec("set role service_role;");
        try { return await run(); } finally { await db.exec("reset role;"); }
    };
    const email = (place: string, who: string, howMany: number, kind = "invoice") =>
        server(async () => (await db.query<{ ok: boolean }>("select public.claim_emails($1, $2, $3, $4) as ok", [kind, place, who, howMany])).rows[0].ok);
    const scan = (place: string, kind: string) =>
        server(async () => (await db.query<Record<string, unknown>>("select * from public.claim_scan($1, $2, 1, $3)", [place, ONE, kind])).rows[0]);

    beforeAll(async () => {
        await db.exec(`insert into auth.users values ('${ONE}', 'one@l.com', now()), ('${TWO}', 'two@l.com', now()); delete from public.invoice_scans;
            update public.scan_caps set person_daily = 300, person_monthly = 1500, app_daily = 2000, app_monthly = 10000;`);
        for (let i = 0; i < 3; i++) places.push((await as(ONE, "select public.create_bar($1) as id", ["Limits " + i])).rows[0].id as string);
    });

    test("invoice copies stop at 60 a location and 100 a person, and start again the next day", async () => {
        expect(await email(places[0], ONE, 60)).toBe(true);
        expect(await email(places[0], TWO, 1)).toBe(false);         // the location is done, whoever asks
        expect(await email(places[1], ONE, 41)).toBe(false);        // 101 for this person: refused, and not counted
        expect(await email(places[1], ONE, 40)).toBe(true);
        expect(await email(places[2], ONE, 1)).toBe(false);
        expect(await email(places[2], TWO, 1)).toBe(true);
        await db.exec("update public.email_sends set sent_at = now() - interval '25 hours'");
        expect(await email(places[0], ONE, 1)).toBe(true);
    });

    test("location deleted emails: 5 a location, counted apart from invoices", async () => {
        for (let i = 0; i < 5; i++) expect(await email(places[0], ONE, 1, "deleted")).toBe(true);
        expect(await email(places[0], ONE, 1, "deleted")).toBe(false);
        expect(await email(places[0], ONE, 1)).toBe(true);
    });

    test("all of Agave stops at 1,000 a day", async () => {
        await db.exec(`insert into public.email_sends (kind, emails) values ('invoice', 990)`);
        expect(await email(places[2], TWO, 5)).toBe(false);
        await db.exec("delete from public.email_sends");
    });

    test("the app can't send, read or reset any of it", async () => {
        await expect(as(ONE, "select public.claim_emails('invoice', $1, $2, 1)", [places[0], ONE])).rejects.toThrow();
        await expect(as(ONE, "select * from public.email_sends")).rejects.toThrow();
        await expect(as(ONE, "delete from public.email_sends")).rejects.toThrow();
        await expect(email(places[0], ONE, 0)).rejects.toThrow();
        await expect(email(places[0], ONE, 1, "party")).rejects.toThrow();
    });

    test("waste logs stop at 5 a day and leave the invoice scans alone", async () => {
        for (let i = 0; i < 5; i++) expect((await scan(places[0], "waste")).scan_id).not.toBeNull();
        expect(await scan(places[0], "waste")).toMatchObject({ scan_id: null, daily_limit: 5, monthly_limit: 60 });
        expect(await scan(places[0], "invoice")).toMatchObject({ today_count: 1, daily_limit: 20, monthly_limit: 300 });
        expect(await scan(places[0], "recipe")).toMatchObject({ today_count: 1, daily_limit: 150, monthly_limit: 600 });
        // More for one location
        await db.exec(`insert into public.scan_limits (bar_id, waste_daily_limit) values ('${places[0]}', 6)`);
        expect(await scan(places[0], "waste")).toMatchObject({ today_count: 6, daily_limit: 6, monthly_limit: 60 });
        expect(await scan(places[0], "invoice")).toMatchObject({ daily_limit: 20 });
    });
});

// Last: it replaces functions the tests above check as server-limits.sql leaves them
describe("free-scans.sql", () => {
    const COOK = "00000000-0000-0000-0000-000000000ac1";
    let place = "";
    const server = async (sql: string, params: unknown[]) => {
        await db.exec("set role service_role;");
        try { return (await db.query<Record<string, unknown>>(sql, params)).rows[0]; } finally { await db.exec("reset role;"); }
    };
    const scan = (kind: string) => server("select * from public.claim_scan($1, $2, 1, $3)", [place, COOK, kind]);
    const already = (kind: string, count: number) =>
        db.query("insert into public.invoice_scans (bar_id, user_id, pages, kind) select $1, $2, 1, $3 from generate_series(1, $4::int)", [place, COOK, kind, count]);

    beforeAll(async () => {
        const file = readFileSync(new URL("./free-scans.sql", import.meta.url), "utf8");
        await db.exec(file);
        await db.exec(`insert into auth.users values ('${COOK}', 'cook@l.com', now()); delete from public.invoice_scans;`);
        place = (await as(COOK, "select public.create_bar('Free scans') as id")).rows[0].id as string;
        expect((await scan("typed")).scan_id).not.toBeNull();
        // Safe to run again once there are typed recipes, and so is the file before it
        await db.exec(readFileSync(new URL("./server-limits.sql", import.meta.url), "utf8"));
        await db.exec(file);
    });

    test("Free stops at 30 recipe pages a month, and typing still works", async () => {
        await already("recipe", 29);
        expect(await scan("recipe")).toMatchObject({ month_count: 30, daily_limit: 30, monthly_limit: 30 });
        expect(await scan("recipe")).toMatchObject({ scan_id: null, month_count: 30 });
        expect(await scan("typed")).toMatchObject({ today_count: 2, daily_limit: 150, monthly_limit: 600 });
        expect((await as(COOK, "select * from public.scan_usage($1, 'recipe')", [place])).rows[0]).toMatchObject({ month_count: 30, monthly_limit: 30 });
    });

    test("Try Pro opens it up right away, and it closes when the trial ends", async () => {
        await as(COOK, "select public.start_pro_trial($1)", [place]);
        expect(await scan("recipe")).toMatchObject({ month_count: 31, daily_limit: 150, monthly_limit: 600 });
        await db.query("update public.bar_plans set trial_ends_at = now() - interval '1 minute' where bar_id = $1", [place]);
        expect(await scan("recipe")).toMatchObject({ scan_id: null, monthly_limit: 30 });
    });

    test("invoices and waste logs are as before, and a location's own limits win", async () => {
        expect(await scan("invoice")).toMatchObject({ daily_limit: 20, monthly_limit: 300 });
        expect(await scan("waste")).toMatchObject({ daily_limit: 5, monthly_limit: 60 });
        await db.query("insert into public.scan_limits (bar_id, recipe_daily_limit, recipe_monthly_limit) values ($1, 40, 400)", [place]);
        expect(await scan("recipe")).toMatchObject({ daily_limit: 40, monthly_limit: 400 });
        await expect(scan("pizza")).rejects.toThrow();
        await expect(as(COOK, "select * from public.claim_scan($1, $2, 1, 'recipe')", [place, COOK])).rejects.toThrow();
        await expect(as(COOK, "select * from public.scan_counts($1, 'recipe')", [place])).rejects.toThrow();
    });
});
