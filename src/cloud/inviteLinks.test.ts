// ===== inviteLinks.test.ts =====
// Opening an invite link with the real sign-in code: the location's id decides, never its name.
// And what happens next: they're in, or they wait for a manager (migrations/..._lock_down_invites.sql).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({
    tell: (() => {}) as (event: string, auth: unknown) => void,
    mine: [] as { role: string; bars: { id: string; name: string } }[],
    link: null as null | { id: string; name: string; role: string },
    updated: true,                                    // has invites.sql been run?
    asks: false,                                      // a staff code: joining only asks
    request: null as null | { bar_id: string; status: string },
    limited: false,                                   // ten wrong codes already
    calls: [] as string[]                             // every database and server function asked for
}));

vi.mock("./client", () => {
    const user = { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } };
    return {
        cloudEnabled: true,
        supabase: {
            auth: {
                onAuthStateChange: (run: typeof server.tell) => { server.tell = run; },
                getSession: async () => ({ data: { session: null }, error: null }),
                getUser: async () => ({ data: { user } }),
                signOut: async () => {}
            },
            functions: { invoke: async (name: string) => { server.calls.push(name); return {}; } },
            rpc: async (name: string) => {
                server.calls.push(name);
                if (server.limited && /find_invite_code|peek_invite_link/.test(name)) return { data: null, error: { message: "Too many tries. Wait 15 minutes and try again." } };
                const link = server.link;
                const inIt = link !== null && server.mine.some((m) => m.bars.id === link.id);
                if (name === "find_invite_code") return { data: "a".repeat(64), error: null };
                if (name === "peek_invite_link") {
                    const row = link && { bar_name: link.name, role: link.role, recipe_book: false };
                    return { data: row ? [server.updated ? { ...row, already_in: inIt ? link.id : null } : row] : [], error: null };
                }
                if (name === "join_with_link" && link && server.asks) {
                    server.request = { bar_id: link.id, status: "pending" };
                    return { data: null, error: null };
                }
                if (name === "join_with_link" && link) {
                    if (!inIt) server.mine.push({ role: link.role, bars: { id: link.id, name: link.name } });
                    return { data: link.id, error: null };
                }
                return { data: [], error: null };
            },
            from: (table: string) => ({
                select: () => ({
                    eq: () => table === "join_requests"
                        ? { order: () => ({ limit: async () => ({ data: server.request ? [server.request] : [], error: null }) }) }
                        : Promise.resolve({ data: server.mine, error: null })
                })
            })
        },
        supabaseTransport: { fetchAll: async () => [], push: async () => {}, subscribe: () => () => {} }
    };
});

function fakeStorage() {
    const kept = new Map<string, string>();
    return {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => { kept.set(k, v); },
        removeItem: (k: string) => { kept.delete(k); },
        key: (i: number) => [...kept.keys()][i] ?? null,
        get length() { return kept.size; }
    };
}

const wait = () => vi.advanceTimersByTimeAsync(2000);
const works = (...places: [string, string][]) => { server.mine = places.map(([id, name]) => ({ role: "staff", bars: { id, name } })); };

const jess = { user: { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } } };

// Signed in, with or without the link in the address
async function open(withLink = true, signedIn = true) {
    vi.stubGlobal("location", { search: withLink ? "?join=" + "a".repeat(64) : "", pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("history", { replaceState: () => {} });
    vi.resetModules();
    const app = await import("./session");
    app.startSession();
    server.tell("INITIAL_SESSION", signedIn ? jess : null);
    await wait();
    return app;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("sessionStorage", fakeStorage());
    Object.assign(server, { mine: [], link: null, updated: true, asks: false, request: null, limited: false, calls: [] });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("a different location with the same name: asks, says it's a different one, and joins it", async () => {
    works(["a", "The Rooftop"]);
    server.link = { id: "b", name: "the rooftop", role: "staff" };
    const app = await open();
    expect(app.currentSession()).toMatchObject({ mode: "join-ask", invite: { placeName: "the rooftop", sameName: true } });
    expect(await app.acceptInvite()).toBeNull();
    await wait();
    expect(app.currentSession().place?.id).toBe("b");
    expect(app.currentSession().places.map((p) => p.id)).toEqual(expect.arrayContaining(["a", "b"]));
});

test("the same with a typed code", async () => {
    works(["a", "The Rooftop"]);
    server.link = { id: "b", name: "The Rooftop", role: "staff" };
    const app = await open(false);
    expect(app.currentSession().place?.id).toBe("a");
    expect(await app.joinWithCode("KM7Q-2PXR")).toBeNull();
    expect(app.currentSession()).toMatchObject({ mode: "join-ask", invite: { sameName: true } });
});

test("already in both: opens the one the link is for, without asking", async () => {
    works(["a", "The Rooftop"], ["b", "The Rooftop"]);
    server.link = { id: "b", name: "The Rooftop", role: "staff" };
    const app = await open();
    expect(app.currentSession().place?.id).toBe("b");
    expect(app.pendingJoinCode()).toBeNull();
});

test("another name: the usual question, with nothing extra", async () => {
    works(["a", "The Rooftop"]);
    server.link = { id: "b", name: "Anchor", role: "staff" };
    expect((await open()).currentSession()).toMatchObject({ mode: "join-ask", invite: { sameName: false } });
});

test("taking over as owner of a location I'm in still asks", async () => {
    works(["a", "The Rooftop"]);
    server.link = { id: "a", name: "The Rooftop", role: "owner" };
    expect((await open()).currentSession()).toMatchObject({ mode: "join-ask", invite: { role: "owner", sameName: false } });
});

test("IF invites.sql hasn't been run yet, it asks instead of guessing, and joining again is harmless", async () => {
    server.updated = false;
    works(["a", "The Rooftop"]);
    server.link = { id: "a", name: "The Rooftop", role: "staff" };
    const app = await open();
    expect(app.currentSession()).toMatchObject({ mode: "join-ask", invite: { sameName: false } });
    expect(await app.acceptInvite()).toBeNull();
    await wait();
    expect(app.currentSession().place?.id).toBe("a");
    expect(server.mine).toHaveLength(1);
});

describe("a staff code only asks", () => {
    const rooftop = { id: "b", name: "The Rooftop", role: "staff" };

    test("in no location yet: the waiting screen, the managers are told, and approval opens it", async () => {
        Object.assign(server, { link: rooftop, asks: true });
        const app = await open();
        expect(await app.acceptInvite()).toBeNull();
        expect(app.currentSession()).toMatchObject({ mode: "waiting", waitingFor: "The Rooftop", place: null });
        expect(server.calls).toContain("push-alerts");
        expect(await app.checkWaiting()).toBe(false);
        expect(app.currentSession().mode).toBe("waiting");

        works(["b", "The Rooftop"]);
        server.request!.status = "approved";
        expect(await app.checkWaiting()).toBe(true);
        expect(app.currentSession()).toMatchObject({ mode: "ready", place: { id: "b" }, notice: "You joined The Rooftop. Welcome to the team." });
    });

    test("opening the app again still waits; denied says so and starts over", async () => {
        Object.assign(server, { link: rooftop, asks: true });
        await (await open()).acceptInvite();
        const app = await open(false);
        expect(app.currentSession()).toMatchObject({ mode: "waiting", waitingFor: "The Rooftop" });
        server.request!.status = "denied";
        expect(await app.checkWaiting()).toBe(true);
        expect(app.currentSession()).toMatchObject({ mode: "no-place", notice: "The Rooftop didn't approve your request. Check with your manager." });
    });

    test("already working somewhere else: carry on there, with a note", async () => {
        works(["a", "Anchor"]);
        Object.assign(server, { link: rooftop, asks: true });
        const app = await open();
        await app.acceptInvite();
        expect(app.currentSession()).toMatchObject({ mode: "ready", place: { id: "a" }, notice: "You asked to join The Rooftop. A manager has to approve you first." });
    });
});

test("signed out, nothing about the invite is asked for; it's checked right after signing in", async () => {
    server.link = { id: "b", name: "The Rooftop", role: "staff" };
    const app = await open(true, false);
    expect(app.currentSession().mode).toBe("signed-out");
    expect(app.hasInvite()).toBe(true);
    expect(server.calls).toEqual([]);
    server.tell("SIGNED_IN", jess);
    await wait();
    expect(app.currentSession()).toMatchObject({ mode: "join-ask", invite: { placeName: "The Rooftop" } });
});

test("a code typed in the demo waits for sign-in too", async () => {
    server.link = { id: "b", name: "The Rooftop", role: "staff" };
    const app = await open(false, false);
    app.startDemo();
    expect(await app.joinWithCode("KM7Q-2PXR")).toBeNull();
    await wait();
    expect(server.calls).toEqual([]);
    expect(app.currentSession().mode).toBe("signed-out");
    server.tell("SIGNED_IN", jess);
    await wait();
    expect(app.currentSession()).toMatchObject({ mode: "join-ask", invite: { placeName: "The Rooftop" } });
});

test("too many wrong codes: says so as is, and a good link isn't thrown away", async () => {
    works(["a", "Anchor"]);
    server.limited = true;
    const app = await open();
    expect(app.currentSession().notice).toBe("Too many tries. Wait 15 minutes and try again.");
    expect(app.pendingJoinCode()).not.toBeNull();
    expect(await app.joinWithCode("KM7Q-2PXR")).toBe("Too many tries. Wait 15 minutes and try again.");
});

test("days left on a code, counting today", async () => {
    const { daysLeft } = await import("./team");
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(["2026-12-29T12:00:00Z", "2026-12-23T13:00:00Z", "2026-12-22T12:05:00Z"].map((at) => daysLeft(at, now))).toEqual([7, 2, 1]);
});
