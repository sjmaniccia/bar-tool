// ===== session.test.ts =====
// Opening the app with no connection: the saved copy opens, unsent changes are kept, and only
// a real sign-out wipes the device. A sign-in that ends by itself keeps what wasn't sent. Supabase is a stand-in that can go offline.

import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Auth = { user: { id: string; email: string; user_metadata: object } } | null;

const server = vi.hoisted(() => ({
    online: true,
    gate: null as Promise<void> | null,
    slow: null as Promise<void> | null,     // set = every answer waits for this
    fetches: 0,
    member: true,
    lists: 0,                               // times the list of locations was asked for
    slowFrom: Infinity,                     // the first of those that has to wait for `slow`
    signedIn: null as unknown,          // what getSession finds
    tell: (() => {}) as (event: string, auth: unknown) => void,
    rows: [] as { kind: string; id: string; data: Record<string, unknown> | null; deleted: boolean }[]
}));

vi.mock("./client", () => ({
    cloudEnabled: true,
    supabase: {
        auth: {
            onAuthStateChange: (run: typeof server.tell) => { server.tell = run; },
            getSession: async () => (await server.slow, server.online)
                ? { data: { session: server.signedIn }, error: null }
                : { data: { session: null }, error: new AuthRetryableFetchError("Failed to fetch", 0) },
            signOut: async () => {},
            updateUser: async () => ({ data: { user: server.signedIn && (server.signedIn as { user: object }).user }, error: null })
        },
        rpc: async () => (await server.slow, server.online) ? { data: [], error: null } : { data: null, error: { message: "Failed to fetch" } },
        from: () => ({ select: () => ({ eq: async () => (++server.lists >= server.slowFrom && await server.gate, await server.slow, server.online)
            ? { data: server.member === false ? [] : [{ role: "owner", bars: { id: "bar-1", name: "Shady's" } }], error: null }
            : { data: null, error: { message: "Failed to fetch" } } }) })
    },
    supabaseTransport: {
        fetchAll: async () => { server.fetches++; await server.slow; if (!server.online) throw new Error("offline"); return structuredClone(server.rows); },
        push: async (_id: string, changes: { kind: string; id: string; data: Record<string, unknown> | null }[]) => {
            await server.slow;
            if (!server.online) throw new Error("offline");
            for (const c of changes) {
                server.rows = server.rows.filter((r) => r.kind !== c.kind || r.id !== c.id);
                server.rows.push({ ...c, deleted: c.data === null });
            }
        },
        subscribe: () => () => {}
    }
}));

const JESS: Auth = { user: { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } } };
const SAM: Auth = { user: { id: "sam", email: "sam@bar.com", user_metadata: { name: "Sam" } } };
const disk = new Map<string, string>();

// Open the app fresh (its memory is gone, the device's storage isn't)
async function openApp() {
    vi.resetModules();
    const session = await import("./session");
    const storage = await import("../data/storage");
    session.startSession();
    return { ...session, ...storage };
}

// Supabase says something, and the app deals with it
async function tell(event: string, auth: Auth) {
    server.signedIn = auth;
    server.tell(event, auth);
    await vi.advanceTimersByTimeAsync(50);
}

// Signed in with a connection, then 5 bottles counted with no signal
async function countOffline() {
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    expect(app.currentSession().mode).toBe("ready");
    server.online = false;
    app.db.countLines.push({ id: "line-1", countId: "c", areaId: null, formatId: "f", cases: 0, units: 5 });
    app.commit();
    await vi.advanceTimersByTimeAsync(1000);
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    disk.clear();
    Object.assign(server, { online: true, slow: null, gate: null, slowFrom: Infinity, lists: 0, member: true, fetches: 0, signedIn: null, rows: [] });
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("localStorage", {
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => { disk.set(k, v); },
        removeItem: (k: string) => { disk.delete(k); },
        key: (i: number) => [...disk.keys()][i] ?? null,
        get length() { return disk.size; }
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("no signal and an old sign-in: the saved copy opens, and the count is sent later", async () => {
    await countOffline();
    const app = await openApp();
    await tell("INITIAL_SESSION", null);        // what Supabase says when it can't renew the sign-in
    expect(app.currentSession()).toMatchObject({ mode: "ready", userId: "jess", name: "Jess", place: { id: "bar-1" } });
    expect(app.db.countLines[0].units).toBe(5);
    // Signal comes back
    server.online = true;
    await tell("TOKEN_REFRESHED", JESS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.rows.find((r) => r.id === "line-1")?.data?.units).toBe(5);
    expect(app.currentSession().sync.state).toBe("saved");
});

test("no signal but the sign-in is still good: the saved copy opens, not a stuck loading screen", async () => {
    await countOffline();
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    expect(app.currentSession().mode).toBe("ready");
    expect(app.db.countLines[0].units).toBe(5);
});

test("the phone knows it's offline: opens right away, before Supabase answers", async () => {
    await countOffline();
    vi.stubGlobal("navigator", { onLine: false });
    const app = await openApp();
    expect(app.currentSession()).toMatchObject({ mode: "ready", opening: true });      // "Opening Agave…", not an empty Home
    await vi.advanceTimersByTimeAsync(0);
    expect(app.currentSession().opening).toBe(false);
    expect(app.db.countLines[0].units).toBe(5);
});

test("no signal and nothing saved to open: says so, and wipes nothing", async () => {
    disk.set("agave.cache.bar-1", "from an older version of the app");
    server.online = false;
    const app = await openApp();
    await tell("INITIAL_SESSION", null);
    expect(app.currentSession().mode).toBe("signed-out");
    expect(app.currentSession().notice).toMatch(/connection/);
    expect(disk.has("agave.cache.bar-1")).toBe(true);
});

test("really signed out, or the sign-in was ended: the device is wiped", async () => {
    for (const event of ["SIGNED_OUT", "INITIAL_SESSION"]) {
        server.online = true;
        await countOffline();
        server.online = true;
        const app = await openApp();
        await tell(event, null);
        expect(app.currentSession().mode).toBe("signed-out");
        expect([...disk.keys()].filter((k) => /^agave\.(cache|copy|unsent|account|bar)/.test(k))).toEqual([]);
    }
});

const unsentHere = () => [...disk.keys()].filter((k) => /^agave\.(unsent|aside)/.test(k));

test("the sign-in ended while counting in the walk-in: the count is kept, and sent when they sign in again", async () => {
    for (const event of ["SIGNED_OUT", "INITIAL_SESSION"]) {
        disk.clear();
        Object.assign(server, { online: true, rows: [] });
        await countOffline();
        server.online = true;
        const app = await openApp();
        await tell(event, null);
        expect(app.currentSession()).toMatchObject({ mode: "signed-out", notice: expect.stringMatching(/1 change .* safe on this device/) });
        expect(app.db.countLines).toEqual([]);              // not on screen while signed out
        await tell("SIGNED_IN", JESS);
        await vi.advanceTimersByTimeAsync(1000);
        expect(app.currentSession()).toMatchObject({ mode: "ready", sync: { state: "saved", pending: 0 } });
        expect(server.rows.find((r) => r.id === "line-1")?.data?.units).toBe(5);
        expect(unsentHere()).toEqual([]);
    }
});

test("a shared tablet: the next person never sees the kept count, and it's still there for its owner", async () => {
    await countOffline();
    server.online = true;
    const app = await openApp();
    await tell("SIGNED_OUT", null);
    await tell("SIGNED_IN", SAM);
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.db.countLines).toEqual([]);
    expect(server.rows).toEqual([]);
    const leaving = app.signOut();                          // Sam signs out on purpose
    await vi.advanceTimersByTimeAsync(50);
    await leaving;
    await tell("SIGNED_IN", JESS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.rows.find((r) => r.id === "line-1")?.data?.units).toBe(5);
});

test("tapping Sign out still wipes everything, whichever message comes first", async () => {
    await countOffline();
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    const leaving = app.signOut();
    server.tell("SIGNED_OUT", null);
    await vi.advanceTimersByTimeAsync(50);
    await leaving;
    expect(app.currentSession()).toMatchObject({ mode: "signed-out", notice: "" });
    expect(unsentHere()).toEqual([]);
});

test("kept changes for a location they've been removed from are dropped, not sent", async () => {
    await countOffline();
    server.online = true;
    await openApp();
    await tell("SIGNED_OUT", null);
    server.member = false;
    await tell("SIGNED_IN", JESS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.rows).toEqual([]);
    expect(unsentHere()).toEqual([]);
});

test("someone else signs in on the same device: the first person's unsent changes don't come along", async () => {
    await countOffline();
    server.online = true;
    const app = await openApp();
    await tell("SIGNED_IN", SAM);
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.currentSession().userId).toBe("sam");
    expect(app.db.countLines).toEqual([]);
    expect(server.rows).toEqual([]);
});

test("leaving a location that's still syncing: no copy of it comes back", async () => {
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    const leaving = app.goneFrom("bar-1", "You left Shady's.");
    // It's still open while the list of locations loads, and something gets saved
    app.db.countLines.push({ id: "late", countId: "c", areaId: null, formatId: "f", cases: 0, units: 1 });
    app.commit();
    await leaving;
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.currentSession().mode).toBe("no-place");
    expect([...disk.keys()].filter((k) => /^agave\.(cache|copy|unsent)/.test(k))).toEqual([]);
});


// ===== One bar of signal: the phone thinks it's online, but answers don't come =====

// Nothing is answered until the returned function is called
function goSlow() {
    let answer = () => {};
    server.slow = new Promise((done) => { answer = () => { server.slow = null; done(); }; });
    return async () => { answer(); await vi.advanceTimersByTimeAsync(1000); };
}

test("a slow server: the saved copy opens after a few seconds, and the late answer doesn't disturb a count", async () => {
    await countOffline();
    server.online = true;
    const answer = goSlow();
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    await vi.advanceTimersByTimeAsync(2000);
    expect(app.currentSession().mode).toBe("loading");
    await vi.advanceTimersByTimeAsync(1500);
    expect(app.currentSession()).toMatchObject({ mode: "ready", opening: false, place: { id: "bar-1" } });
    expect(app.db.countLines[0].units).toBe(5);
    // Keep counting; its send is stuck too. Then the server answers.
    app.db.countLines[0].units = 8;
    app.commit();
    await vi.advanceTimersByTimeAsync(2000);
    // Note every time the data on screen is replaced
    const seen: (number | undefined)[] = [];
    let lines = app.db.countLines;
    Object.defineProperty(app.db, "countLines", {
        enumerable: true, configurable: true,
        get: () => lines,
        set: (next: typeof lines) => { lines = next; seen.push(next[0]?.units); }
    });
    await answer();
    expect(new Set(seen)).toEqual(new Set([8]));        // never blank, never the old number
    expect(server.rows.find((r) => r.id === "line-1")?.data?.units).toBe(8);
    expect(app.currentSession()).toMatchObject({ mode: "ready", email: "jess@bar.com", sync: { state: "saved", pending: 0 } });
});

test("renewing the sign-in is what's slow: the same, and it syncs once it's renewed", async () => {
    await countOffline();
    server.online = true;
    const answer = goSlow();
    const app = await openApp();
    await vi.advanceTimersByTimeAsync(3500);
    expect(app.currentSession().mode).toBe("ready");
    expect(app.db.countLines[0].units).toBe(5);
    await answer();
    await tell("SIGNED_IN", JESS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.currentSession()).toMatchObject({ mode: "ready", sync: { state: "saved", pending: 0 } });
    expect(server.rows.find((r) => r.id === "line-1")?.data?.units).toBe(5);
});

test("the late answer is that they're signed out, or not in that location anymore: the copy is wiped", async () => {
    for (const how of ["signed out", "removed"]) {
        server.online = true;
        server.member = true;
        server.rows = [];
        await countOffline();
        server.online = true;
        const answer = goSlow();
        const app = await openApp();
        if (how === "removed") await tell("INITIAL_SESSION", JESS);
        await vi.advanceTimersByTimeAsync(3500);
        expect(app.currentSession().mode).toBe("ready");
        server.member = false;
        await answer();
        if (how === "signed out") await tell("SIGNED_OUT", null);
        expect(app.currentSession().mode).toBe(how === "removed" ? "no-place" : "signed-out");
        expect(app.db.countLines).toEqual([]);
        expect([...disk.keys()].filter((k) => /^agave\.(cache|copy|unsent)/.test(k))).toEqual([]);
    }
});

test("a quick answer opens as usual, and nothing opens twice", async () => {
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    expect(app.currentSession().mode).toBe("ready");
    const before = server.fetches;
    await vi.advanceTimersByTimeAsync(10000);
    expect(server.fetches).toBe(before);
});

test("someone who tapped an invite link isn't sent to their old location while it loads", async () => {
    await countOffline();
    server.online = true;
    vi.stubGlobal("location", { search: "?join=" + "a".repeat(64), pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("history", { replaceState: () => {} });
    goSlow();
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    await vi.advanceTimersByTimeAsync(10000);
    expect(app.currentSession().mode).toBe("loading");
});

test("the late answer doesn't put the \"About you\" question over a count", async () => {
    await countOffline();
    server.online = true;
    const answer = goSlow();
    const app = await openApp();
    await tell("INITIAL_SESSION", { user: { ...JESS!.user, created_at: new Date().toISOString() } as NonNullable<Auth>["user"] });
    await vi.advanceTimersByTimeAsync(3500);
    await answer();
    expect(app.currentSession()).toMatchObject({ mode: "ready", sync: { state: "saved" } });
});

test("slow only at the last step: it still doesn't open a second time", async () => {
    await countOffline();
    server.online = true;
    server.lists = 0;
    server.slowFrom = 2;
    let open = () => {};
    server.gate = new Promise((done) => { open = done; });
    const app = await openApp();
    await tell("INITIAL_SESSION", JESS);
    await vi.advanceTimersByTimeAsync(3500);
    expect(app.currentSession().mode).toBe("ready");
    let blanked = false;
    let lines = app.db.countLines;
    Object.defineProperty(app.db, "countLines", {
        enumerable: true, configurable: true,
        get: () => lines,
        set: (next: typeof lines) => { lines = next; blanked ||= next.length === 0; }
    });
    open();
    await vi.advanceTimersByTimeAsync(1000);
    expect(blanked).toBe(false);
    expect(app.currentSession().sync.state).toBe("saved");
});

test("a new password set after the saved copy opened: the app still opens", async () => {
    await countOffline();
    const app = await openApp();
    await tell("INITIAL_SESSION", null);
    expect(app.currentSession().mode).toBe("ready");
    server.online = true;
    await tell("PASSWORD_RECOVERY", JESS);
    expect(app.currentSession().mode).toBe("recovery");
    expect(await app.setNewPassword("a new password")).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.currentSession()).toMatchObject({ mode: "ready", sync: { state: "saved" } });
});
