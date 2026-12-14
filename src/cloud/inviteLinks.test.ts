// ===== inviteLinks.test.ts =====
// Opening an invite link with the real sign-in code: the location's id decides, never its name.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({
    tell: (() => {}) as (event: string, auth: unknown) => void,
    mine: [] as { role: string; bars: { id: string; name: string } }[],
    link: null as null | { id: string; name: string; role: string },
    updated: true                                     // has invites.sql been run?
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
            rpc: async (name: string) => {
                const link = server.link;
                const inIt = link !== null && server.mine.some((m) => m.bars.id === link.id);
                if (name === "find_invite_code") return { data: "a".repeat(64), error: null };
                if (name === "peek_invite_link") {
                    const row = link && { bar_name: link.name, role: link.role, recipe_book: false };
                    return { data: row ? [server.updated ? { ...row, already_in: inIt ? link.id : null } : row] : [], error: null };
                }
                if (name === "join_with_link" && link) {
                    if (!inIt) server.mine.push({ role: link.role, bars: { id: link.id, name: link.name } });
                    return { data: link.id, error: null };
                }
                return { data: [], error: null };
            },
            from: () => ({ select: () => ({ eq: async () => ({ data: server.mine, error: null }) }) })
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

// Signed in, with or without the link in the address
async function open(withLink = true) {
    vi.stubGlobal("location", { search: withLink ? "?join=" + "a".repeat(64) : "", pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("history", { replaceState: () => {} });
    vi.resetModules();
    const app = await import("./session");
    app.startSession();
    server.tell("INITIAL_SESSION", { user: { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } } });
    await wait();
    return app;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("sessionStorage", fakeStorage());
    Object.assign(server, { mine: [], link: null, updated: true });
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
