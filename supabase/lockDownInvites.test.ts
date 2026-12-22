// ===== lockDownInvites.test.ts =====
// Runs migrations/..._lock_down_invites.sql on top of every other SQL file, in a real Postgres
// (PGlite, like schema.test.ts), and checks each part by acting as different people.

import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";

// What Supabase provides, with its real default: new functions are open to signed-out people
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
    alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function public.rls_auto_enable() returns event_trigger language plpgsql security definer as $$ begin end; $$;
`;
const FILES = ["schema", "pos", "scanning", "recipe-scanning", "team-links", "feedback", "recipes-only", "owner-handoff", "staff-visibility",
    "social-login", "my-recipes", "tonight", "training", "prep", "schedule", "email-list", "place-delete", "billing", "team-codes", "staff-waste",
    "gm", "price-alerts", "nickname", "note-alerts", "security", "invites", "sent-order-notes", "try-pro", "menu-visibility", "recipe-photos",
    "avatars", "review-fixes", "server-limits"];
const sql = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const MIGRATION = sql("./migrations/20261222120000_lock_down_invites.sql");

const id = (n: number) => "00000000-0000-0000-0000-0000000000" + String(n).padStart(2, "0");
const BOSS = id(1), GM = id(2), LEAD = id(3), STAFF = id(4), JESS = id(5), SAM = id(6), HIDDEN = id(7), OTHER_BOSS = id(8), UNSURE = id(9), GUESSER = id(10), PEEKER = id(11);

let db: PGlite;
let bar = "";
let oldLinks: { fresh: string; old: string; handoff: string };

async function as(who: string | null, query: string, params: unknown[] = []) {
    await db.exec("reset role; select set_config('test.uid', '" + (who ?? "") + "', false); set role " + (who === null ? "anon" : "authenticated") + ";");
    try { return (await db.query<Record<string, any>>(query, params)).rows; } finally { await db.exec("reset role;"); }
}
const admin = async (query: string, params: unknown[] = []) => (await db.query<Record<string, any>>(query, params)).rows;
const link = async (who = BOSS, role = "staff", email: string | null = null) => (await as(who, "select public.make_invite_link($1, $2, $3) as c", [bar, role, email]))[0].c as string;
const join = async (who: string, code: string) => (await as(who, "select public.join_with_link($1) as bar", [code]))[0].bar;
const roleOf = async (who: string) => (await admin("select role from public.members where bar_id = $1 and user_id = $2", [bar, who]))[0]?.role ?? null;
const waiting = async (who: string) => (await admin("select * from public.join_requests where bar_id = $1 and user_id = $2 and status = 'pending'", [bar, who]))[0];
const approve = (who: string, request: string) => as(who, "select public.approve_join_request($1)", [request]);
const deny = (who: string, request: string) => as(who, "select public.deny_join_request($1)", [request]);

beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STAND_IN);
    for (const file of FILES) await db.exec(sql("./" + file + ".sql"));
    await db.exec(`insert into auth.users values ('${BOSS}', 'boss@b.com', now()), ('${GM}', 'gm@b.com', now()), ('${LEAD}', 'lead@b.com', now()),
        ('${STAFF}', 'staff@b.com', now()), ('${JESS}', 'Jess@b.com', now()), ('${SAM}', 'sam@b.com', now()),
        ('${HIDDEN}', 'x7f@privaterelay.appleid.com', now()), ('${OTHER_BOSS}', 'other@b.com', now()), ('${UNSURE}', 'unsure@b.com', null),
        ('${GUESSER}', 'g@b.com', now()), ('${PEEKER}', 'p@b.com', now());
        update auth.users set raw_user_meta_data = '{"name":"Jess Park"}' where id = '${JESS}'`);
    bar = (await as(BOSS, "select public.create_bar('Shady''s') as id"))[0].id;
    await db.exec(`insert into public.members (bar_id, user_id, email, role, gm) values ('${bar}', '${GM}', 'gm@b.com', 'manager', true),
        ('${bar}', '${LEAD}', 'lead@b.com', 'manager', false), ('${bar}', '${STAFF}', 'staff@b.com', 'staff', false)`);
    // Links from before: a new one, one that's 3 days in, and a hand-over
    const make = async () => (await as(BOSS, "select public.make_invite_link($1) as c", [bar]))[0].c as string;
    oldLinks = { fresh: await make(), old: await make(), handoff: (await as(BOSS, "select public.make_handoff_link($1) as c", [bar]))[0].c };
    await db.exec(`update public.invite_links set created_at = now() - interval '3 days', expires_at = now() + interval '11 days' where code in ('${oldLinks.old}', '${oldLinks.handoff}')`);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);       // safe to run twice
});
beforeEach(async () => { await db.exec("delete from public.join_requests; delete from public.invite_attempts;"); });

describe("part 1: signed out", () => {
    const can = async (who: string, fn: string) => (await admin("select has_function_privilege($1, $2, 'execute') as ok", [who, fn]))[0].ok;
    const closed = ["give_short_code()", "new_short_code()", "guard_personal_setting()", "guard_tonight()", "guard_training()", "refuse_personal_invites()",
        "skip_personal_members()", "rls_auto_enable()", "ask_to_join(uuid,text,text)", "may_answer_request(uuid,text)", "check_invite_tries()"];
    const signedIn = ["find_invite_code(text)", "peek_invite_link(text)", "hidden_from_staff(uuid,text,jsonb)", "make_invite_link(uuid,text,text)",
        "join_with_link(text)", "approve_join_request(uuid)", "deny_join_request(uuid)"];

    test("nobody calls the inside ones; only signed-in people call the rest", async () => {
        for (const fn of closed) expect([fn, await can("anon", "public." + fn), await can("authenticated", "public." + fn)]).toEqual([fn, false, false]);
        for (const fn of signedIn) expect([fn, await can("anon", "public." + fn), await can("authenticated", "public." + fn)]).toEqual([fn, false, true]);
        await expect(as(null, "select public.find_invite_code('AAAA-AAAA')")).rejects.toThrow(/permission denied/);
    });
    test("a new function starts closed to signed-out people, and open to signed-in ones", async () => {
        await db.exec("create function public.brand_new() returns int language sql as 'select 1'");
        expect([await can("anon", "public.brand_new()"), await can("authenticated", "public.brand_new()")]).toEqual([false, true]);
    });
    test("the triggers still run without the grants", async () => {
        const code = await link();
        expect((await admin("select short_code from public.invite_links where code = $1", [code]))[0].short_code).toMatch(/^[A-Z0-9]{8}$/);
        await expect(as(STAFF, "insert into public.records (bar_id, kind, id, data) values ($1, 'eightySix', 'e1', '{\"createdBy\":\"someone\"}')", [bar])).rejects.toThrow(/as themselves/);
    });
});

describe("part 2: a staff code asks, a manager approves", () => {
    test("the hand-over link from before still works directly", async () => {
        expect(await join(OTHER_BOSS, oldLinks.handoff)).toBe(bar);
        expect([await roleOf(OTHER_BOSS), await roleOf(BOSS)]).toEqual(["owner", "manager"]);
        await db.exec(`update public.members set role = 'owner' where bar_id = '${bar}' and user_id = '${BOSS}'; delete from public.members where bar_id = '${bar}' and user_id = '${OTHER_BOSS}'`);
    });
    test("asking gives no access at all; approving does", async () => {
        const code = await link();
        expect(await join(JESS, code)).toBeNull();
        expect(await join(JESS, code)).toBeNull();      // again: still one request, one use
        expect(await roleOf(JESS)).toBeNull();
        expect(await as(JESS, "select * from public.members where bar_id = $1", [bar])).toEqual([]);
        expect((await admin("select uses from public.invite_links where code = $1", [code]))[0].uses).toBe(1);
        const mine = await as(JESS, "select display_name, email, status from public.join_requests");
        expect(mine).toEqual([{ display_name: "Jess Park", email: "jess@b.com", status: "pending" }]);
        await approve(LEAD, (await waiting(JESS)).id);
        expect(await roleOf(JESS)).toBe("staff");
        expect((await admin("select display_name from public.members where user_id = $1", [JESS]))[0].display_name).toBe("Jess Park");    // the member triggers ran
        await db.exec(`delete from public.members where user_id = '${JESS}'`);
    });
    test("who sees and answers requests", async () => {
        await join(JESS, await link());
        const { id: request } = await waiting(JESS);
        for (const who of [BOSS, GM, LEAD]) expect(await as(who, "select id from public.join_requests")).toHaveLength(1);
        for (const who of [STAFF, OTHER_BOSS]) {
            expect(await as(who, "select id from public.join_requests")).toEqual([]);
            await expect(approve(who, request)).rejects.toThrow(/can't answer/);
            await expect(deny(who, request)).rejects.toThrow(/can't answer/);
        }
        await expect(approve(JESS, request)).rejects.toThrow(/can't answer/);
        await expect(as(JESS, "update public.join_requests set status = 'approved'")).rejects.toThrow(/permission denied/);
        await deny(LEAD, request);
        await expect(approve(BOSS, request)).rejects.toThrow(/already answered/);
        expect(await roleOf(JESS)).toBeNull();
    });
    test("the alert: managers see requests to join, never prices; staff see neither", async () => {
        await db.exec(`insert into public.alerts (bar_id, kind, recipe_id) values ('${bar}', 'price', 'r1')`);
        await join(JESS, await link());
        const kinds = async (who: string) => (await as(who, "select distinct kind from public.alerts order by kind")).map((r) => r.kind);
        expect([await kinds(BOSS), await kinds(GM), await kinds(LEAD), await kinds(STAFF), await kinds(JESS)])
            .toEqual([["join_request", "price"], ["join_request", "price"], ["join_request"], [], []]);
    });
    test("a deleted location takes no requests", async () => {
        const code = await link();
        await db.exec(`update public.bars set deleted_at = now() where id = '${bar}'`);
        await expect(join(JESS, code)).rejects.toThrow(/doesn't work anymore/);
        await db.exec(`update public.bars set deleted_at = null where id = '${bar}'`);
    });
    test("in a recipe book, where staff become managers, a manager can't approve", async () => {
        await join(JESS, await link());
        await as(BOSS, "insert into public.records (bar_id, kind, id, data) values ($1, 'placeSettings', 'place', '{\"recipesOnly\":true}') on conflict (bar_id, kind, id) do update set data = excluded.data", [bar]);
        await expect(approve(LEAD, (await waiting(JESS)).id)).rejects.toThrow(/can't answer/);
        await as(BOSS, "update public.records set data = '{\"recipesOnly\":false}' where bar_id = $1 and kind = 'placeSettings'", [bar]);
        await db.exec(`update public.members set role = 'staff' where bar_id = '${bar}' and user_id = '${STAFF}'`);
    });
});

describe("parts 3 and 4: 7 days, and one code at a time", () => {
    test("old staff links were capped; the hand-over wasn't", async () => {
        const days = async (code: string) => Math.round((await admin("select extract(epoch from expires_at - created_at) / 86400 as d from public.invite_links where code = $1", [code]))[0].d);
        expect([await days(oldLinks.fresh), await days(oldLinks.old), await days(oldLinks.handoff)]).toEqual([7, 7, 14]);
        expect(await days(await link())).toBe(7);
    });
    test("a new staff link turns off the old one, but not a hand-over or manager link, and requests stay", async () => {
        const handoff = (await as(BOSS, "select public.make_handoff_link($1) as c", [bar]))[0].c as string;
        const manager = await link(BOSS, "manager", "new@b.com");
        const first = await link();
        await join(JESS, first);
        await link(LEAD);
        await expect(join(SAM, first)).rejects.toThrow(/doesn't work anymore/);
        const on = async (code: string) => !(await admin("select revoked from public.invite_links where code = $1", [code]))[0].revoked;
        expect([await on(first), await on(handoff), await on(manager)]).toEqual([false, true, true]);
        await approve(LEAD, (await waiting(JESS)).id);
        expect(await roleOf(JESS)).toBe("staff");
        await db.exec(`delete from public.members where user_id = '${JESS}'`);
    });
});

describe("part 5: manager invites", () => {
    test("needs an email, works once, for 24 hours", async () => {
        await expect(link(BOSS, "manager")).rejects.toThrow(/Add the email/);
        await expect(link(BOSS, "manager", "nope")).rejects.toThrow(/Add the email/);
        await expect(link(LEAD, "manager", "a@b.com")).rejects.toThrow(/can't make/);
        const code = await link(BOSS, "manager", " JESS@b.com ");
        const [row] = await admin("select for_email, max_uses, round(extract(epoch from expires_at - created_at) / 3600)::int as hours from public.invite_links where code = $1", [code]);
        expect(row).toEqual({ for_email: "jess@b.com", max_uses: 1, hours: 24 });
        expect(await join(JESS, code)).toBe(bar);
        expect(await roleOf(JESS)).toBe("manager");
        await expect(join(SAM, code)).rejects.toThrow(/doesn't work anymore/);
        await db.exec(`delete from public.members where user_id = '${JESS}'`);
    });
    test.each([["a hidden email", HIDDEN, "jess@b.com"], ["an email never confirmed", UNSURE, "unsure@b.com"]])("%s asks, and only the owner or GM approves", async (_what, who, email) => {
        expect(await join(who, await link(BOSS, "manager", email))).toBeNull();
        const request = await waiting(who);
        expect(request.role).toBe("manager");
        await expect(approve(LEAD, request.id)).rejects.toThrow(/can't answer/);
        await expect(deny(LEAD, request.id)).rejects.toThrow(/can't answer/);
        await approve(GM, request.id);
        expect(await roleOf(who)).toBe("manager");
    });
});

describe("part 6: guessing", () => {
    test("ten wrong codes, then even the right one waits; others aren't affected", async () => {
        const [{ short_code: short }] = await admin("select short_code from public.invite_links where code = $1", [await link()]);
        const find = async (who: string, typed: string) => (await as(who, "select public.find_invite_code($1) as c", [typed]))[0].c;
        for (let i = 0; i < 10; i++) expect(await find(GUESSER, "ZZZZ-ZZZ" + (i % 10))).toBeNull();
        await expect(find(GUESSER, short)).rejects.toThrow("Too many tries. Wait 15 minutes and try again.");
        await expect(as(GUESSER, "select * from public.peek_invite_link('x')")).rejects.toThrow(/Too many tries/);
        expect(await find(JESS, short.slice(0, 4).toLowerCase() + "-" + short.slice(4))).toMatch(/^[0-9a-f]{64}$/);
        await db.exec("update public.invite_attempts set tried_at = now() - interval '16 minutes'");
        expect(await find(GUESSER, short)).toMatch(/^[0-9a-f]{64}$/);
    });
    test("peeking counts too, and still says what a link is for", async () => {
        const code = await link();
        const peek = (who: string, c: string) => as(who, "select * from public.peek_invite_link($1)", [c]);
        expect(await peek(PEEKER, code)).toEqual([{ bar_name: "Shady's", role: "staff", recipe_book: false, already_in: null }]);
        expect((await peek(LEAD, code))[0].already_in).toBe(bar);
        for (let i = 0; i < 10; i++) expect(await peek(PEEKER, "nope")).toEqual([]);
        await expect(peek(PEEKER, code)).rejects.toThrow(/Too many tries/);
        await expect(as(PEEKER, "select * from public.invite_attempts")).rejects.toThrow(/permission denied/);
    });
    test("tries older than a day are cleared", async () => {
        await db.exec(`insert into public.invite_attempts values ('${SAM}', now() - interval '2 days', false)`);
        await as(JESS, "select public.find_invite_code('ZZZZZZZZ')");
        expect((await admin("select count(*)::int as n from public.invite_attempts"))[0].n).toBe(1);
    });
});
