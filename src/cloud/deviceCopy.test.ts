// ===== deviceCopy.test.ts =====
// The copy kept on this device: what happens when it's full, when the app closes partway through
// a save, with two tabs, at sign-out, and when an old-style copy is moved over.
// The sync engine and the saving code are the real ones. Only the storage is a stand-in, so it
// can be filled up, broken or slowed down.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sampleData } from "../data/sampleData";
import type { Database } from "../data/types";
import { diff, recordKey, snapshot, type Change, type RemoteRow } from "./records";
import type { Transport } from "./sync";

const big = vi.hoisted(() => ({
    rows: new Map<string, unknown>(),
    full: false,
    broken: false,
    hold: null as Promise<void> | null,     // set = saves hang until this finishes
    holdRemove: null as Promise<void> | null
}));

vi.mock("./bigStore", () => ({
    bigStore: {
        get: async (key: string) => { if (big.broken) throw new Error("broken"); return structuredClone(big.rows.get(key)); },
        put: async (key: string, value: unknown) => {
            const copy = structuredClone(value);
            if (big.hold) await big.hold;
            if (big.full || big.broken) throw new Error("full");
            big.rows.set(key, copy);
        },
        remove: async (key: string) => { if (big.holdRemove) await big.holdRemove; big.rows.delete(key); },
        keys: async () => [...big.rows.keys()]
    }
}));

const small = new Map<string, string>();
let room = Infinity;        // characters the small storage can hold
const used = () => [...small].reduce((sum, [k, v]) => sum + k.length + v.length, 0);

const server = { online: true, rows: new Map<string, RemoteRow>(), sent: [] as Change[] };
const transport: Transport = {
    fetchAll: async () => {
        if (!server.online) throw new Error("offline");
        return structuredClone([...server.rows.values()]);
    },
    push: async (_id, changes) => {
        if (!server.online) throw new Error("offline");
        for (const c of changes) {
            server.sent.push(structuredClone(c));
            if (c.data === null) server.rows.delete(recordKey(c.kind, c.id));
            else server.rows.set(recordKey(c.kind, c.id), { kind: c.kind, id: c.id, data: structuredClone(c.data), deleted: false });
        }
    },
    subscribe: () => () => {}
};

const wait = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

// Open the app (or another tab): its memory is fresh, the device's storage isn't
async function open(placeId = "bar-1") {
    vi.resetModules();
    const copy = await import("./deviceCopy");
    const { SyncEngine } = await import("./sync");
    const { emptyData } = await import("../data/storage");
    let data: Database = emptyData();
    const engine = new SyncEngine(transport, {
        get: () => data, show: (next) => { data = next; },
        loadCopy: copy.loadCopy, saveUnsent: copy.saveUnsent, saveBase: copy.saveBase
    }, placeId, "owner");
    void engine.start();
    await wait();
    return {
        engine, copy,
        get data() { return data; },
        // Change something. The app could close the instant this returns.
        edit(change: (d: Database) => void) { change(data); engine.changed(); },
        price: () => data.recipes.find((r) => r.id === "r-daiquiri")?.menuPrice,
        setPrice(price: number) { this.edit((d) => { d.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice = price; }); }
    };
}

const serverPrice = () => server.rows.get("recipes/r-daiquiri")!.data!.menuPrice;
const someoneElseSets = (price: number) => { server.rows.get("recipes/r-daiquiri")!.data!.menuPrice = price; };
const unsentKeys = () => [...small.keys()].filter((k) => k.startsWith("agave.unsent."));

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    small.clear();
    big.rows.clear();
    Object.assign(big, { full: false, broken: false, hold: null, holdRemove: null });
    room = Infinity;
    Object.assign(server, { online: true, rows: new Map(), sent: [] });
    for (const c of diff(new Map(), snapshot(sampleData()))) {
        server.rows.set(recordKey(c.kind, c.id), { kind: c.kind, id: c.id, data: c.data, deleted: false });
    }
    vi.stubGlobal("localStorage", {
        getItem: (k: string) => small.get(k) ?? null,
        setItem: (k: string, v: string) => {
            const before = small.has(k) ? k.length + small.get(k)!.length : 0;
            if (used() - before + k.length + v.length > room) throw new Error("QuotaExceededError");
            small.set(k, v);
        },
        removeItem: (k: string) => { small.delete(k); },
        key: (i: number) => [...small.keys()][i] ?? null,
        get length() { return small.size; }
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});


// ===== The everyday case =====

test("offline: the whole location opens, with a change made the instant before the app closed", async () => {
    const a = await open();
    server.online = false;
    a.setPrice(14);
    a.engine.stop();                    // closed with no time for anything else
    const b = await open();
    expect(b.price()).toBe(14);
    expect(b.data.recipes.length).toBe(sampleData().recipes.length);
    expect(b.engine.status).toMatchObject({ state: "offline", pending: 1, warning: "" });
    server.online = true;
    await wait(16000);
    expect(serverPrice()).toBe(14);
    expect(unsentKeys()).toEqual([]);
    b.engine.stop();
});

test("things added and deleted offline both survive closing the app", async () => {
    const a = await open();
    const gone = a.data.wasteEntries[0].id;
    server.online = false;
    a.edit((d) => { d.wasteEntries.push({ ...d.wasteEntries[0], id: "new-waste" }); });
    a.edit((d) => { d.wasteEntries = d.wasteEntries.filter((w) => w.id !== gone); });
    a.engine.stop();
    server.online = true;
    const b = await open();
    expect(server.rows.has("wasteEntries/new-waste")).toBe(true);
    expect(server.rows.has("wasteEntries/" + gone)).toBe(false);
    expect(server.sent.length).toBe(2);         // only those two, nothing else
    b.engine.stop();
});

test("an edit only saves the edit, not the whole location again", async () => {
    const a = await open();
    server.online = false;
    const before = big.rows.get("base/bar-1");
    a.setPrice(14);
    await wait();
    expect(big.rows.get("base/bar-1")).toBe(before);
    expect(used()).toBeLessThan(1000);
    a.engine.stop();
});

test("typing before the copy has opened isn't lost, and doesn't replace the copy", async () => {
    const first = await open();
    first.engine.stop();
    server.online = false;
    vi.resetModules();
    const copy = await import("./deviceCopy");
    const { SyncEngine } = await import("./sync");
    const { emptyData } = await import("../data/storage");
    let data = emptyData();
    const engine = new SyncEngine(transport, { get: () => data, show: (d) => { data = d; }, ...copy }, "bar-1", "owner");
    void engine.start();
    data.wasteEntries.push({ ...sampleData().wasteEntries[0], id: "quick" });
    engine.changed();
    expect(engine.status.state).toBe("loading");        // still opening: other code waits for this (whenLoaded)
    await wait();
    expect(data.wasteEntries.some((w) => w.id === "quick")).toBe(true);
    expect(data.recipes.length).toBe(sampleData().recipes.length);
    engine.stop();
    const again = await open();
    expect(again.data.wasteEntries.some((w) => w.id === "quick")).toBe(true);
    again.engine.stop();
});


// ===== A full device =====

test("the large storage is full: an unsent change still survives, and old ones are never sent again", async () => {
    const a = await open();
    server.online = false;
    a.setPrice(14);
    big.full = true;                    // from here the big copy can't be updated
    server.online = true;
    await wait(16000);
    expect(serverPrice()).toBe(14);
    const { OLD_COPY } = await import("./sync");
    expect(a.engine.status.warning).toBe(OLD_COPY);
    a.engine.stop();
    someoneElseSets(16);
    const b = await open();
    await wait();
    expect(serverPrice()).toBe(16);     // was: my old 14 went over it
    expect(b.price()).toBe(16);
    server.online = false;
    b.setPrice(17);
    b.engine.stop();
    const c = await open();
    expect(c.price()).toBe(17);
    c.engine.stop();
});

test("nothing fits at all: the app never says it's saved, and the warning goes once it's sent", async () => {
    const a = await open();
    const { KEEP_OPEN } = await import("./sync");
    server.online = false;
    big.full = true;
    room = used();
    a.setPrice(14);
    await wait();
    expect(a.engine.status).toMatchObject({ state: "offline", pending: 1, warning: KEEP_OPEN });
    expect(a.engine.status.message).not.toMatch(/saved/);
    await wait(16000);                  // the next try says the same
    expect(a.engine.status.message).not.toMatch(/saved/);
    server.online = true;
    big.full = false;
    await wait(16000);
    expect(serverPrice()).toBe(14);
    expect(a.engine.status).toMatchObject({ state: "saved", pending: 0, warning: "" });
    a.engine.stop();
});

test("the device takes a while to say no: the message stops claiming it's saved", async () => {
    const a = await open();
    server.online = false;
    room = used();
    let finish = () => {};
    big.hold = new Promise((done) => { finish = done; });
    a.setPrice(14);
    await wait();
    big.full = true;
    finish();
    await wait(100);
    expect(a.engine.status.state).toBe("offline");
    expect(a.engine.status.message).not.toMatch(/saved/);
    a.engine.stop();
});

test("my change arrived but the answer got lost: someone's newer one isn't undone later", async () => {
    let arrive: (row: RemoteRow) => void = () => {};
    transport.subscribe = (_id, onRow) => { arrive = onRow; return () => {}; };
    const a = await open();
    const push = transport.push;
    transport.push = async (id, changes) => { await push(id, changes); throw new Error("offline"); };
    a.setPrice(14);
    await wait();
    transport.push = push;
    const row = () => structuredClone(server.rows.get("recipes/r-daiquiri")!);
    arrive(row());
    someoneElseSets(16);
    arrive(row());
    await wait(100);
    expect(a.price()).toBe(16);
    a.engine.stop();
    transport.subscribe = () => () => {};
    const b = await open();
    await wait();
    expect(serverPrice()).toBe(16);
    b.engine.stop();
});

test("a change that was sent leaves the list even when the next change can't be saved", async () => {
    const a = await open();
    server.online = false;
    a.setPrice(14);
    await wait();
    room = used();
    big.full = true;
    server.online = true;
    // The 14 gets through, and in the same moment a big change that can't be saved is made
    const push = transport.push;
    transport.push = async (id, changes) => {
        await push(id, changes);
        server.online = false;
        a.data.recipes[1].directions = "x".repeat(5000);
    };
    await wait(16000);
    transport.push = push;
    expect(serverPrice()).toBe(14);
    a.engine.stop();
    someoneElseSets(16);
    server.online = true;
    const b = await open();
    await wait();
    expect(serverPrice()).toBe(16);
    b.engine.stop();
});

test("too many unsent changes for the small storage: they go in the large one, and come back", async () => {
    const a = await open();
    server.online = false;
    room = used() + 1500;
    a.edit((d) => { for (let i = 0; i < 50; i++) d.wasteEntries.push({ ...d.wasteEntries[0], id: "w" + i }); });
    await wait();
    expect(a.engine.status.warning).toBe("");
    a.edit((d) => { d.wasteEntries.push({ ...d.wasteEntries[0], id: "w50" }); });
    await wait();
    expect([...big.rows.keys()].filter((k) => k.startsWith("unsent/")).length).toBe(1);     // the one before was deleted
    a.engine.stop();
    const b = await open();
    expect(b.data.wasteEntries.filter((w) => /^w\d+$/.test(w.id)).length).toBe(51);
    server.online = true;
    await wait(16000);
    expect(server.rows.has("wasteEntries/w50")).toBe(true);
    expect([...big.rows.keys()]).toEqual(["base/bar-1"]);
    b.engine.stop();
});

test("a slow save that finishes after a newer one doesn't bring the old list back", async () => {
    const a = await open();
    server.online = false;
    const { saveUnsent, loadCopy } = a.copy;
    const change = (id: string): Change => ({ kind: "wasteEntries", id, data: { id, note: "x".repeat(3000) } });
    room = used() + 500;
    let finish = () => {};
    big.hold = new Promise((done) => { finish = done; });
    const slow = saveUnsent("bar-1", [change("old")]);
    await saveUnsent("bar-1", []);
    finish();
    expect(await slow).toBe(false);
    expect((await loadCopy("bar-1"))!.unsent).toEqual([]);
    a.engine.stop();
});


// ===== The copy can't be read =====

test("the copy won't open: it says so, keeps unsent changes, and a few live rows don't replace it", async () => {
    const a = await open();
    server.online = false;
    a.setPrice(14);
    a.engine.stop();
    const saved = big.rows.get("base/bar-1");
    big.broken = true;
    let arrive: (row: RemoteRow) => void = () => {};
    transport.subscribe = (_id, onRow) => { arrive = onRow; return () => {}; };
    const b = await open();
    const { CANT_OPEN } = await import("./sync");
    expect(b.engine.status.warning).toBe(CANT_OPEN);
    big.broken = false;
    arrive(structuredClone(server.rows.get("recipes/r-daiquiri")!));
    await wait(100);
    expect(big.rows.get("base/bar-1")).toBe(saved);
    server.online = true;
    await wait(16000);
    expect(serverPrice()).toBe(14);
    expect(server.sent.length).toBe(1);         // nothing was mistaken for deleted
    expect(b.engine.status.warning).toBe("");
    transport.subscribe = () => () => {};
    b.engine.stop();
});

test("a delete made offline is still sent when the copy is missing", async () => {
    const a = await open();
    const gone = a.data.wasteEntries[0].id;
    server.online = false;
    a.edit((d) => { d.wasteEntries = d.wasteEntries.filter((w) => w.id !== gone); });
    a.engine.stop();
    big.rows.clear();
    server.online = true;
    const b = await open();
    expect(server.rows.has("wasteEntries/" + gone)).toBe(false);
    expect(server.sent.length).toBe(1);
    b.engine.stop();
});


// ===== Two tabs, and two locations =====

test("two tabs offline: both tabs' changes are there after closing both", async () => {
    const a = await open();
    const b = await open();
    server.online = false;
    a.setPrice(14);
    b.edit((d) => { d.wasteEntries.push({ ...d.wasteEntries[0], id: "from-b" }); });
    a.engine.stop();
    b.engine.stop();
    const c = await open();
    expect(c.price()).toBe(14);
    expect(c.data.wasteEntries.some((w) => w.id === "from-b")).toBe(true);
    expect(unsentKeys().length).toBe(1);        // joined into one list
    server.online = true;
    await wait(16000);
    expect(unsentKeys()).toEqual([]);
    c.engine.stop();
});

test("each location keeps its own copy", async () => {
    const a = await open("bar-1");
    server.online = false;
    a.setPrice(14);
    a.engine.stop();
    const b = await open("bar-2");
    expect(b.data.recipes).toEqual([]);
    b.engine.stop();
    const again = await open("bar-1");
    expect(again.price()).toBe(14);
    again.engine.stop();
});


// ===== Wiping =====

test("signing out while saves are on their way leaves nothing behind", async () => {
    const a = await open();
    server.online = false;
    let finish = () => {};
    big.hold = new Promise((done) => { finish = done; });
    void a.copy.saveBase("bar-1", new Map([["recipes/x", "{}"]]));
    void a.copy.saveBase("bar-9", new Map([["recipes/x", "{}"]]));      // never saved before
    await Promise.resolve();
    room = used() + 500;
    a.edit((d) => { for (let i = 0; i < 50; i++) d.wasteEntries.push({ ...d.wasteEntries[0], id: "w" + i }); });
    a.engine.stop();
    a.copy.forgetAllCopies();
    expect(a.copy.copiedPlaces()).toEqual([]);          // right away
    finish();
    await wait();
    expect([...big.rows.keys()]).toEqual([]);
    expect([...small.keys()]).toEqual([]);
});

test("the app closed mid-wipe: the copy can't be opened, and is deleted on the next start", async () => {
    const a = await open();
    a.engine.stop();
    expect(big.rows.has("base/bar-1")).toBe(true);
    for (const key of [...small.keys()]) small.delete(key);     // the instant half of a wipe
    vi.resetModules();
    const copy = await import("./deviceCopy");
    expect(await copy.loadCopy("bar-1")).toBeNull();
    copy.moveOldCopies();
    await wait();
    expect(big.rows.size).toBe(0);
});

test("wiped, then opened again by the next person: the new copy isn't swept away", async () => {
    const a = await open();
    a.engine.stop();
    let finish = () => {};
    let finishSave = () => {};
    big.holdRemove = new Promise((done) => { finish = done; });
    big.hold = new Promise((done) => { finishSave = done; });
    a.copy.forgetCopy("bar-1");
    const saved = a.copy.saveBase("bar-1", new Map([["recipes/new", "{}"]]));
    await wait();
    finishSave();
    await wait();
    finish();
    expect(await saved).toBe(true);
    await wait();
    expect([...(big.rows.get("base/bar-1") as Map<string, string>).keys()]).toEqual(["recipes/new"]);
});


// ===== Moving over from the old way =====

// What the app used to save: everything, twice
function oldCopy(change: (d: Database) => void) {
    const data = sampleData();
    const base = [...snapshot(data)];
    change(data);
    small.set("agave.cache.bar-1", JSON.stringify({ data, base }));
}

test("an old copy moves over with its unsent changes, even from a full device", async () => {
    oldCopy((d) => { d.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice = 14; });
    room = used();
    server.online = false;
    const a = await open();
    expect(a.price()).toBe(14);
    expect(a.data.recipes.length).toBe(sampleData().recipes.length);
    expect(a.engine.status.pending).toBe(1);
    await wait();
    expect(small.has("agave.cache.bar-1")).toBe(false);
    expect(used()).toBeLessThan(1000);
    a.engine.stop();
    server.online = true;
    const b = await open();
    expect(serverPrice()).toBe(14);
    expect(server.sent.length).toBe(1);
    b.engine.stop();
});

test("an old copy that can't move yet stays put, and its changes are sent only once", async () => {
    oldCopy((d) => { d.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice = 14; });
    big.full = true;
    server.online = false;
    const a = await open();
    a.engine.stop();
    const b = await open();             // still opens offline, whole
    expect(b.price()).toBe(14);
    expect(b.data.recipes.length).toBe(sampleData().recipes.length);
    server.online = true;
    await wait(16000);
    b.engine.stop();
    someoneElseSets(16);
    const c = await open();
    await wait();
    expect(serverPrice()).toBe(16);
    c.engine.stop();
});

test("an unreadable old copy doesn't stop the app, and is replaced", async () => {
    small.set("agave.cache.bar-1", "not a copy");
    const a = await open();
    expect(a.data.recipes.length).toBe(sampleData().recipes.length);
    await wait();
    expect(small.has("agave.cache.bar-1")).toBe(false);
    a.engine.stop();
});

test("set aside when the sign-in ends: a list too big for the small storage survives the wipe", async () => {
    const tab = await open();
    server.online = false;
    room = used() + 400;        // no room for the list itself, only for a note of where it is
    tab.edit((d) => { for (let i = 0; i < 40; i++) d.recipes.push({ ...d.recipes[0], id: "new-" + i }); });
    await wait();
    expect([...big.rows.keys()].some((k) => k.startsWith("unsent/"))).toBe(true);
    tab.engine.stop();
    expect(tab.copy.setAsideUnsent("jess")).toBe(40);
    await wait();
    expect(tab.copy.hasCopy("bar-1")).toBe(false);          // it can't be opened
    room = Infinity;
    tab.copy.bringBackUnsent("sam");
    expect(tab.copy.hasCopy("bar-1")).toBe(false);          // or handed to someone else
    tab.copy.bringBackUnsent("jess");
    server.online = true;
    const again = await open();
    await wait(2000);
    expect(again.data.recipes.filter((r) => r.id.startsWith("new-"))).toHaveLength(40);
    expect([...server.rows.keys()].filter((k) => k.startsWith("recipes/new-"))).toHaveLength(40);
});
