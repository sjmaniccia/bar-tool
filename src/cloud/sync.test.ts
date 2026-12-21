// ===== sync.test.ts =====
// Two devices syncing through a fake server: edits go both ways, offline edits
// survive, different rows never clash, and staff limits hold.
// Also: a late answer after switching locations changes nothing, and one refused change
// doesn't hold up the rest.

import { describe, expect, test } from "vitest";
import { sampleData } from "../data/sampleData";
import { emptyData } from "../data/storage";
import type { Database } from "../data/types";
import { stable, type Change, type RemoteRow, type Snapshot } from "./records";
import { refusalFrom, RefusedError, SyncEngine, type DataPort, type Role, type Transport } from "./sync";

// A server that keeps rows in memory and tells subscribers about every write
class FakeServer {
    rows = new Map<string, RemoteRow & { seq: number }>();
    seq = 0;
    online = true;
    wait: Promise<void> | null = null;              // set = sends hang until this finishes
    refuses: (change: Change) => boolean = () => false;
    listeners: ((row: RemoteRow) => void)[] = [];

    transport(): Transport {
        return {
            fetchAll: async () => {
                if (!this.online) throw new Error("offline");
                return [...this.rows.values()].sort((a, b) => a.seq - b.seq).map((r) => structuredClone(r));
            },
            push: async (_placeId: string, changes: Change[], signal?: AbortSignal) => {
                if (this.wait) await Promise.race([this.wait, new Promise((_, stop) => signal?.addEventListener("abort", () => stop(new Error("given up"))))]);
                if (!this.online) throw new Error("offline");
                if (changes.some(this.refuses)) throw new RefusedError("Only a manager can do that");   // all or nothing, like the real one
                for (const c of changes) {
                    const key = c.kind + "/" + c.id;
                    const row = { kind: c.kind, id: c.id, data: c.data, deleted: c.data === null, seq: this.rows.get(key)?.seq ?? ++this.seq };
                    this.rows.set(key, row);
                    for (const listener of this.listeners) listener(structuredClone(row));
                }
            },
            subscribe: (_placeId, onRow, onLive) => {
                this.listeners.push(onRow);
                onLive(true);
                return () => { this.listeners = this.listeners.filter((l) => l !== onRow); };
            }
        };
    }
}

// One device: its own data and its own saved copy
// `disk` is the device's storage, so a "reopened app" can share it
type Disk = { cache: Saved | null };
type Saved = { base: Snapshot; unsent: Change[] };

// The saving half of a device: `at` finds (or makes) a location's copy
function saving(find: (id: string) => Saved | null, at: (id: string) => Saved): Pick<DataPort, "loadCopy" | "saveUnsent" | "saveBase"> {
    return {
        loadCopy: async (id) => { const c = find(id); return c ? { base: new Map(c.base), unsent: structuredClone(c.unsent) } : null; },
        saveUnsent: async (id, changes) => { at(id).unsent = structuredClone(changes); return true; },
        saveBase: async (id, base) => { at(id).base = new Map(base); return true; }
    };
}

function device(server: FakeServer, role: Role = "owner", disk: Disk = { cache: null }) {
    let data: Database = emptyData();
    const port: DataPort = {
        get: () => data,
        show: (next) => { data = next; },
        ...saving(() => disk.cache, () => (disk.cache ??= { base: new Map(), unsent: [] }))
    };
    const engine = new SyncEngine(server.transport(), port, "bar-1", role);
    return {
        engine,
        get data() { return data; },
        set data(d: Database) { data = d; },
        // Change the data the way the app does, then send
        async edit(change: (d: Database) => void) {
            change(data);
            engine.changed();
            await engine.push();
        }
    };
}

describe("sync", () => {
    test("one device's data reaches another", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        await a.edit((d) => Object.assign(d, sampleData()));
        const b = device(server);
        await b.engine.start();
        expect(stable(b.data)).toBe(stable(a.data));
        // Recipe lines keep their order
        expect(b.data.recipeLines.map((l) => l.id)).toEqual(a.data.recipeLines.map((l) => l.id));
        a.engine.stop(); b.engine.stop();
    });

    test("live edits show up on the other device, deletes too", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        await a.edit((d) => Object.assign(d, sampleData()));
        const b = device(server);
        await b.engine.start();
        await a.edit((d) => { d.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice = 13; });
        expect(b.data.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice).toBe(13);
        await b.edit((d) => { d.wasteEntries = []; });
        expect(a.data.wasteEntries).toEqual([]);
        a.engine.stop(); b.engine.stop();
    });

    test("two people counting different products at once both keep their counts", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        await a.edit((d) => Object.assign(d, sampleData()));
        const b = device(server);
        await b.engine.start();
        server.online = false;
        await a.edit((d) => { d.countLines.find((l) => l.formatId === "f-rum")!.units = 9; });
        await b.edit((d) => { d.countLines.find((l) => l.formatId === "f-tequila")!.units = 4; });
        server.online = true;
        await a.engine.refresh();
        await b.engine.refresh();
        await a.engine.refresh();
        for (const d of [a.data, b.data]) {
            expect(d.countLines.find((l) => l.formatId === "f-rum")!.units).toBe(9);
            expect(d.countLines.find((l) => l.formatId === "f-tequila")!.units).toBe(4);
        }
        a.engine.stop(); b.engine.stop();
    });

    test("edits made offline are kept on the device and sent later", async () => {
        const server = new FakeServer();
        const disk: Disk = { cache: null };
        const phone = device(server, "owner", disk);
        await phone.engine.start();
        await phone.edit((d) => Object.assign(d, sampleData()));
        // Lose the connection, keep counting, close the app
        server.online = false;
        await phone.edit((d) => { d.countLines[0].units = 7; });
        expect(phone.engine.status.state).toBe("offline");
        expect(phone.engine.status.pending).toBe(1);
        phone.engine.stop();
        // Reopen with no connection: the count is still there
        const reopened = device(server, "owner", disk);
        await reopened.engine.start();
        expect(reopened.data.countLines[0].units).toBe(7);
        reopened.engine.stop();
        // Connection back: reopening sends it, and a laptop sees it
        server.online = true;
        const online = device(server, "owner", disk);
        await online.engine.start();
        expect(online.engine.status).toMatchObject({ state: "saved", pending: 0 });
        const laptop = device(server);
        await laptop.engine.start();
        expect(laptop.data.countLines[0].units).toBe(7);
        online.engine.stop(); laptop.engine.stop();
    });

    test("staff can't change recipes, but can count", async () => {
        const server = new FakeServer();
        const owner = device(server);
        await owner.engine.start();
        await owner.edit((d) => Object.assign(d, sampleData()));
        const staff = device(server, "staff");
        await staff.engine.start();
        await staff.edit((d) => { d.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice = 1; });
        expect(staff.data.recipes.find((r) => r.id === "r-daiquiri")!.menuPrice).toBe(11);   // undone
        expect(staff.engine.status.state).toBe("error");
        await staff.edit((d) => { d.countLines[0].units = 99; });
        expect(owner.data.countLines[0].units).toBe(99);
        owner.engine.stop(); staff.engine.stop();
    });
});

// One phone that opens different locations: one screen, one saved copy per location (like the app)
function phone(servers: Record<string, FakeServer>) {
    let data: Database = emptyData();
    const disk = new Map<string, Saved>();
    const port: DataPort = {
        get: () => data,
        show: (next) => { data = next; },
        ...saving((id) => disk.get(id) ?? null, (id) => { if (!disk.has(id)) disk.set(id, { base: new Map(), unsent: [] }); return disk.get(id)!; })
    };
    return {
        disk,
        get data() { return data; },
        async open(id: string) {
            data = emptyData();
            const engine = new SyncEngine(servers[id].transport(), port, id, "owner");
            await engine.start();
            return engine;
        }
    };
}

const liveRows = (server: FakeServer) => [...server.rows.values()].filter((r) => !r.deleted).length;

describe("waiting for everything to be sent (before switching location or signing out)", () => {
    test("asking while a send is going waits for it, and for anything changed meanwhile", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        await a.edit((d) => Object.assign(d, sampleData()));

        // The first send hangs; a second change comes in while it's going
        let answer = () => {};
        server.wait = new Promise((done) => { answer = done; });
        a.data.recipes[0].menuPrice = 50;
        a.engine.changed();
        const first = a.engine.push();
        a.data.recipes[1].menuPrice = 60;
        a.engine.changed();
        let done = false;
        const all = a.engine.push().then(() => { done = true; });
        await new Promise((r) => setTimeout(r, 10));
        expect(done).toBe(false);                   // it really waits
        server.wait = null;
        answer();
        await Promise.all([first, all]);
        expect(a.engine.status).toMatchObject({ state: "saved", pending: 0 });
        const onServer = (id: string) => (server.rows.get("recipes/" + id)!.data as { menuPrice: number }).menuPrice;
        expect(onServer(a.data.recipes[0].id)).toBe(50);
        expect(onServer(a.data.recipes[1].id)).toBe(60);
        a.engine.stop();
    });

    test("with no signal, it doesn't keep trying round and round", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        server.online = false;
        a.data.recipes.push({ ...sampleData().recipes[0] });
        a.engine.changed();
        await a.engine.push();
        expect(a.engine.status.state).toBe("offline");
        a.engine.stop();
    });
});

describe("switching locations while a save is still sending", () => {
    for (const result of ["goes through", "fails"]) {
        test("the first location keeps everything when the save " + result, async () => {
            const servers = { a: new FakeServer(), b: new FakeServer() };
            const p = phone(servers);
            const first = await p.open("a");
            Object.assign(p.data, sampleData());
            first.changed();
            await first.push();
            const before = liveRows(servers.a);
            expect(before).toBeGreaterThan(50);

            // Change a price; the save hangs
            let answer = () => {};
            servers.a.wait = new Promise((done) => { answer = done; });
            p.data.recipes[0].menuPrice = 99;
            first.changed();
            const sending = first.push();
            let told = 0;
            first.onStatus = () => { told++; };

            // Open the other location, THEN the answer arrives
            first.stop();
            const second = await p.open("b");
            if (result === "fails") servers.a.online = false;
            answer();
            await sending;
            expect(told).toBe(0);                       // the old location doesn't report on the new one's screen
            expect(p.data.recipes).toEqual([]);
            second.stop();

            // Back to the first: nothing was deleted, and the new price made it
            servers.a.wait = null;
            servers.a.online = true;
            const again = await p.open("a");
            expect(liveRows(servers.a)).toBe(before);
            expect(p.data.recipes[0].menuPrice).toBe(99);
            expect(liveRows(servers.b)).toBe(0);
            again.stop();
        });
    }

    test("signing out mid-save leaves no copy behind", async () => {
        const servers = { a: new FakeServer() };
        const p = phone(servers);
        const engine = await p.open("a");
        let answer = () => {};
        servers.a.wait = new Promise((done) => { answer = done; });
        Object.assign(p.data, sampleData());
        engine.changed();
        const sending = engine.push();
        engine.stop();
        p.disk.clear();
        answer();
        await sending;
        expect(p.disk.size).toBe(0);
    });
});

test("an old answer that arrives late doesn't replace a newer one", async () => {
    const server = new FakeServer();
    const a = device(server);
    await a.engine.start();
    await a.edit((d) => Object.assign(d, sampleData()));
    // One fetch gets its answer ready, but it's held up on the way
    const transport = (a.engine as unknown as { transport: Transport }).transport;
    const fetchAll = transport.fetchAll;
    let arrive = () => {};
    transport.fetchAll = async (id) => {
        const rows = await fetchAll(id);
        await new Promise<void>((done) => { arrive = done; });
        return rows;
    };
    const late = a.engine.refresh();
    await Promise.resolve();
    transport.fetchAll = fetchAll;
    // Someone else's change, and no live connection to bring it
    const row = server.rows.get("recipes/" + a.data.recipes[0].id)!;
    server.rows.set("recipes/" + row.id, { ...row, data: { ...row.data, menuPrice: 14 } });
    await a.engine.refresh();
    await new Promise((done) => setTimeout(done, 0));
    arrive();
    await late;
    expect(a.data.recipes[0].menuPrice).toBe(14);
    a.engine.stop();
});

for (const live of [true, false]) test("a change made while a fetch is on its way isn't undone by its answer, live updates " + (live ? "on" : "off"), async () => {
    const server = new FakeServer();
    const a = device(server);
    await a.engine.start();
    await a.edit((d) => Object.assign(d, sampleData()));
    const b = device(server);
    await b.engine.start();
    const order = a.data.recipes.map((r) => r.id);
    const gone = a.data.wasteEntries[0];
    // The answer is made now, and arrives after the changes below
    const transport = (a.engine as unknown as { transport: Transport }).transport;
    const fetchAll = transport.fetchAll;
    let arrive = () => {};
    transport.fetchAll = async (id) => {
        const rows = await fetchAll(id);
        await new Promise<void>((done) => { arrive = done; });
        return rows;
    };
    if (!live) server.listeners = [];
    const fetching = a.engine.refresh();
    await new Promise((done) => setTimeout(done, 0));
    await a.edit((d) => { d.recipes[0].menuPrice = 14; });
    await a.edit((d) => { d.wasteEntries = [...d.wasteEntries.slice(1), { ...gone, id: "new-waste" }]; });
    await b.edit((d) => { d.recipes[1].menuPrice = 16; });
    arrive();
    await fetching;
    expect(a.data.recipes[0].menuPrice).toBe(14);
    if (live) expect(a.data.recipes[1].menuPrice).toBe(16);
    expect(a.data.recipes.map((r) => r.id)).toEqual(order);
    expect(a.data.wasteEntries.some((w) => w.id === gone.id)).toBe(false);
    expect(a.data.wasteEntries.some((w) => w.id === "new-waste")).toBe(true);
    expect(a.engine.status).toMatchObject({ state: "saved", pending: 0 });
    a.engine.stop(); b.engine.stop();
});

test("reconnecting gives up on a stuck send, sends again, and listens only once", async () => {
    const server = new FakeServer();
    const a = device(server);
    await a.engine.start();
    await a.edit((d) => Object.assign(d, sampleData()));
    server.wait = new Promise(() => {});                // this one never gets an answer
    const stuck = a.edit((d) => { d.recipes[0].menuPrice = 14; });
    await Promise.resolve();
    server.wait = null;
    await a.engine.reconnect();
    await stuck;
    expect(server.rows.get("recipes/" + a.data.recipes[0].id)!.data!.menuPrice).toBe(14);
    expect(a.engine.status).toMatchObject({ state: "saved", pending: 0 });
    expect(server.listeners.length).toBe(1);
    a.engine.stop();
});

describe("a change the server refuses", () => {
    test("only that one is undone; the rest is saved", async () => {
        const server = new FakeServer();
        const a = device(server);
        await a.engine.start();
        await a.edit((d) => Object.assign(d, sampleData()));
        const old = a.data.recipes[0].menuPrice;
        const id = a.data.recipes[0].id;
        server.refuses = (c) => c.kind === "recipes" && c.id === id;
        await a.edit((d) => {
            d.recipes[0].menuPrice = 99;
            for (const line of d.countLines) line.units = 42;
        });
        expect(a.data.recipes[0].menuPrice).toBe(old);
        expect(a.data.countLines.every((l) => l.units === 42)).toBe(true);
        expect(server.rows.get("countLines/" + a.data.countLines[0].id)!.data!.units).toBe(42);
        expect(a.engine.status).toMatchObject({ state: "error", pending: 0, message: "One change was undone: Only a manager can do that" });
        // And the next change goes through as usual
        await a.edit((d) => { d.countLines[0].units = 7; });
        expect(a.engine.status.state).toBe("saved");
        a.engine.stop();
    });

    test("only real refusals count: a lost connection or an expired sign-in is tried again", () => {
        expect(refusalFrom({ code: "P0001", message: "Only an owner can do that" })?.message).toBe("Only an owner can do that");
        expect(refusalFrom({ code: "42501", message: 'new row violates row-level security policy for table "records"' })).not.toBeNull();
        expect(refusalFrom({ code: "23503", message: "violates foreign key constraint" })).not.toBeNull();
        expect(refusalFrom({ code: "42501", message: "permission denied for table records" })).toBeNull();
        expect(refusalFrom({ code: "PGRST303", message: "JWT expired" })).toBeNull();
        expect(refusalFrom({ code: "57014", message: "canceling statement due to statement timeout" })).toBeNull();
        expect(refusalFrom({ code: "", message: "TypeError: Failed to fetch" })).toBeNull();
    });
});
