// ===== posSwitch.test.ts =====
// Switching locations while sales are on their way from Square or Toast: they must never land in
// the wrong one. Runs the real sign-in, sync and sales code against a stand-in server with two
// bars, where each answer arrives only when the test says so.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

interface Row { kind: string; id: string; data: Record<string, unknown> | null; deleted: boolean }
interface Call { barId: string; provider: string; body: Record<string, unknown>; answer: (data: unknown) => void; fail: () => void }

const server = vi.hoisted(() => ({
    tell: (() => {}) as (event: string, auth: unknown) => void,
    rows: {} as Record<string, Row[]>,
    holdLoading: null as Promise<void> | null,      // set = opening a location waits for this
    calls: [] as Call[]
}));

vi.mock("./client", () => ({
    cloudEnabled: true,
    supabase: {
        auth: {
            onAuthStateChange: (run: typeof server.tell) => { server.tell = run; },
            getSession: async () => ({ data: { session: null }, error: null }),
            signOut: async () => {}
        },
        rpc: async () => ({ data: [], error: null }),
        from: () => ({ select: () => ({ eq: async () => ({
            data: [{ role: "owner", bars: { id: "bar-a", name: "Anchor" } }, { role: "owner", bars: { id: "bar-b", name: "Brass" } }], error: null
        }) }) }),
        functions: {
            invoke: (provider: string, { body }: { body: Record<string, unknown> }) => new Promise((resolve) => {
                server.calls.push({
                    barId: String(body.barId), provider, body,
                    answer: (data) => resolve({ data, error: null }),
                    fail: () => resolve({ data: null, error: { message: "Square is down" } })
                });
            })
        }
    },
    supabaseTransport: {
        fetchAll: async (id: string) => {
            if (server.holdLoading) await server.holdLoading;
            return structuredClone(server.rows[id] ?? []);
        },
        push: async (id: string, changes: Omit<Row, "deleted">[]) => {
            for (const c of changes) {
                server.rows[id] = (server.rows[id] ?? []).filter((r) => r.kind !== c.kind || r.id !== c.id);
                server.rows[id].push({ ...structuredClone(c), deleted: c.data === null });
            }
        },
        subscribe: () => () => {}
    }
}));

const JESS = { user: { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } } };
const wait = (ms = 2000) => vi.advanceTimersByTimeAsync(ms);

// What one day of sales looks like coming back
const day = (date: string, itemName: string) => ({ days: [{ date, rows: [{ itemName, quantity: 3, revenue: 36 }] }], orders: 1 });

// The sales a location has on the server
function salesAt(bar: string) {
    const live = (server.rows[bar] ?? []).filter((r) => !r.deleted);
    return {
        days: live.filter((r) => r.kind === "salesImports").map((r) => r.data!.name),
        items: live.filter((r) => r.kind === "salesLines").map((r) => r.data!.itemName)
    };
}
const NONE = { days: [], items: [] };

async function openAnchor() {
    vi.resetModules();
    const session = await import("./session");
    const pos = await import("./pos");
    session.startSession();
    server.tell("INITIAL_SESSION", JESS);
    await wait();
    await session.pickPlace("bar-a");
    await wait();
    expect(session.currentSession().place?.id).toBe("bar-a");
    return { ...session, ...pos };
}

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

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-21T18:00:00"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    Object.assign(server, { rows: {}, holdLoading: null, calls: [] });
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("sessionStorage", fakeStorage());
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("no switch: the sales are saved", async () => {
    const app = await openAnchor();
    const sync = app.syncSquare("bar-a");
    await wait();
    server.calls[0].answer(day("2026-11-20", "Anchor Daiquiri"));
    expect(await sync).toMatchObject({ days: 1 });
    await wait();
    expect(salesAt("bar-a")).toEqual({ days: ["Square 2026-11-20"], items: ["Anchor Daiquiri"] });
    expect(app.syncDue("bar-a")).toBe(false);
});

test.each(["square", "toast"] as const)("switching while %s answers: nothing lands in the other location, and it comes in next time", async (provider) => {
    const app = await openAnchor();
    const sync = app.syncPos("bar-a", provider);
    await wait();
    await app.switchPlace("bar-b");
    server.calls[0].answer(day("2026-11-20", "Anchor Daiquiri"));
    expect(await sync).toContain("Another location was opened");
    await wait();
    expect(salesAt("bar-a")).toEqual(NONE);
    expect(salesAt("bar-b")).toEqual(NONE);

    // Back at the first one: it's due, asks for the same days, and saves them
    await app.switchPlace("bar-a");
    await wait();
    expect(app.syncDue("bar-a", provider)).toBe(true);
    const again = app.syncPos("bar-a", provider);
    await wait();
    expect(server.calls[1].body.start).toBe(server.calls[0].body.start);
    server.calls[1].answer(day("2026-11-20", "Anchor Daiquiri"));
    await again;
    await wait();
    expect(salesAt("bar-a").items).toEqual(["Anchor Daiquiri"]);
});

test("the other location's unfinished day isn't replaced", async () => {
    const app = await openAnchor();
    server.rows["bar-b"] = [
        { kind: "salesImports", id: "b1", deleted: false, data: { id: "b1", name: "Square 2026-11-21", startDate: "2026-11-21", endDate: "2026-11-21", importedAt: new Date().toISOString() } },
        { kind: "salesLines", id: "b2", deleted: false, data: { id: "b2", importId: "b1", itemName: "Brass Old Fashioned", quantity: 5, revenue: 70, recipeId: null } }
    ];
    const sync = app.syncSquare("bar-a");
    await wait();
    await app.switchPlace("bar-b");
    await wait();
    server.calls[0].answer(day("2026-11-21", "Anchor Daiquiri"));
    await sync;
    await wait();
    expect(salesAt("bar-b")).toEqual({ days: ["Square 2026-11-21"], items: ["Brass Old Fashioned"] });
});

test("the second location syncs its own sales while the first is still waiting", async () => {
    const app = await openAnchor();
    const first = app.syncSquare("bar-a");
    await wait();
    await app.switchPlace("bar-b");
    await wait();
    expect(app.syncDue("bar-b")).toBe(true);
    const second = app.syncSquare("bar-b");
    await wait();
    expect(server.calls.map((c) => c.barId)).toEqual(["bar-a", "bar-b"]);
    server.calls[1].answer(day("2026-11-20", "Brass Old Fashioned"));
    server.calls[0].answer(day("2026-11-20", "Anchor Daiquiri"));
    await Promise.all([first, second]);
    await wait();
    expect(salesAt("bar-a")).toEqual(NONE);
    expect(salesAt("bar-b").items).toEqual(["Brass Old Fashioned"]);
});

test("pressing Sync twice in one location still asks once", async () => {
    const app = await openAnchor();
    const both = [app.syncSquare("bar-a"), app.syncSquare("bar-a")];
    await wait();
    expect(server.calls.length).toBe(1);
    server.calls[0].answer(day("2026-11-20", "Anchor Daiquiri"));
    await Promise.all(both);
    await wait();
    expect(salesAt("bar-a").days.length).toBe(1);
});

test("there and back, with the data still loading: a day that's already in isn't added twice", async () => {
    const app = await openAnchor();
    const sync = app.syncSquare("bar-a");
    await wait();
    await app.switchPlace("bar-b");
    await wait();
    // Another phone brought the day in meanwhile, and this one has no saved copy to show
    server.rows["bar-a"] = [{ kind: "salesImports", id: "other", deleted: false, data: { id: "other", name: "Square 2026-11-19", startDate: "2026-11-19", endDate: "2026-11-19", importedAt: "2026-11-20T18:00:00Z" } }];
    localStorage.removeItem("agave.cache.bar-a");
    let letLoad = () => {};
    server.holdLoading = new Promise((resolve) => { letLoad = resolve; });
    void app.switchPlace("bar-a");
    await wait();
    server.calls[0].answer(day("2026-11-19", "Anchor Daiquiri"));
    await wait();
    letLoad();
    await sync;
    await wait();
    expect(salesAt("bar-a").days).toEqual(["Square 2026-11-19"]);
});

test("a sync started before the location has loaded waits, then asks only for the missing days", async () => {
    const app = await openAnchor();
    server.rows["bar-b"] = [{ kind: "salesImports", id: "b1", deleted: false, data: { id: "b1", name: "Square 2026-11-19", startDate: "2026-11-19", endDate: "2026-11-19", importedAt: "2026-11-20T18:00:00Z", split: "night" } }];
    let letLoad = () => {};
    server.holdLoading = new Promise((resolve) => { letLoad = resolve; });
    void app.switchPlace("bar-b");
    const sync = app.syncSquare("bar-b");
    await wait();
    expect(server.calls.length).toBe(0);
    letLoad();
    await wait();
    expect(server.calls[0].body.start).toBe(new Date(2026, 10, 20, 5).toISOString());
    server.calls[0].answer({ days: [], orders: 0 });
    await sync;
});

test("signing out while waiting saves nothing", async () => {
    const app = await openAnchor();
    const { db } = await import("../data/storage");
    const sync = app.syncSquare("bar-a");
    await wait();
    server.tell("SIGNED_OUT", null);
    await wait();
    server.calls[0].answer(day("2026-11-20", "Anchor Daiquiri"));
    await sync;
    await wait();
    expect(db.salesImports).toEqual([]);
    expect(salesAt("bar-a")).toEqual(NONE);
});

test("an error from Square is still shown, and isn't tried again for an hour", async () => {
    const app = await openAnchor();
    const sync = app.syncSquare("bar-a");
    await wait();
    server.calls[0].fail();
    expect(await sync).toContain("Square is down");
    expect(app.syncDue("bar-a")).toBe(false);
});

test("IF the clocks changed in between, Square is asked in parts and it's all saved as one answer", async () => {
    vi.stubEnv("TZ", "America/New_York");
    vi.setSystemTime(new Date("2026-11-03T18:00:00"));
    const app = await openAnchor();
    const sync = app.syncSquare("bar-a");
    await wait();
    server.calls[0].answer(day("2026-10-31", "Daiquiri"));
    await wait();
    expect(server.calls.map((c) => c.body.offsetMinutes)).toEqual([-540, -600]);
    expect(server.calls[1].body.start).toBe(server.calls[0].body.end);       // no gap
    server.calls[1].answer(day("2026-10-31", "Daiquiri"));                   // 4am to 5am, the extra hour
    expect(await sync).toMatchObject({ days: 1, orders: 2 });
    await wait();
    const lines = server.rows["bar-a"].filter((r) => r.kind === "salesLines" && !r.deleted);
    expect(lines.map((r) => r.data!.quantity)).toEqual([6]);
    vi.unstubAllEnvs();
});

test("IF one part fails, nothing is saved", async () => {
    vi.stubEnv("TZ", "America/New_York");
    vi.setSystemTime(new Date("2026-11-03T18:00:00"));
    const app = await openAnchor();
    const sync = app.syncSquare("bar-a");
    await wait();
    server.calls[0].answer(day("2026-10-31", "Daiquiri"));
    await wait();
    server.calls[1].fail();
    expect(typeof await sync).toBe("string");
    await wait();
    expect(salesAt("bar-a")).toEqual(NONE);
    vi.unstubAllEnvs();
});
