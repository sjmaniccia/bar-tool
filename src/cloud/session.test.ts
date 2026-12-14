// ===== session.test.ts =====
// Opening the app with no connection: the saved copy opens, unsent changes are kept, and only
// a real sign-out wipes the device. Supabase is a stand-in that can go offline.

import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Auth = { user: { id: string; email: string; user_metadata: object } } | null;

const server = vi.hoisted(() => ({
    online: true,
    signedIn: null as unknown,          // what getSession finds
    tell: (() => {}) as (event: string, auth: unknown) => void,
    rows: [] as { kind: string; id: string; data: Record<string, unknown> | null; deleted: boolean }[]
}));

vi.mock("./client", () => ({
    cloudEnabled: true,
    supabase: {
        auth: {
            onAuthStateChange: (run: typeof server.tell) => { server.tell = run; },
            getSession: async () => server.online
                ? { data: { session: server.signedIn }, error: null }
                : { data: { session: null }, error: new AuthRetryableFetchError("Failed to fetch", 0) },
            signOut: async () => {}
        },
        rpc: async () => server.online ? { data: [], error: null } : { data: null, error: { message: "Failed to fetch" } },
        from: () => ({ select: () => ({ eq: async () => server.online
            ? { data: [{ role: "owner", bars: { id: "bar-1", name: "Shady's" } }], error: null }
            : { data: null, error: { message: "Failed to fetch" } } }) })
    },
    supabaseTransport: {
        fetchAll: async () => { if (!server.online) throw new Error("offline"); return structuredClone(server.rows); },
        push: async (_id: string, changes: { kind: string; id: string; data: Record<string, unknown> | null }[]) => {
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
    Object.assign(server, { online: true, signedIn: null, rows: [] });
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
