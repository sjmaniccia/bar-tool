// ===== photoSwitch.test.ts =====
// Opening another location while a picture uploads: the old picture must never be deleted, and
// nothing may land in the other location. Runs the real sign-in, sync and picture code against a
// stand-in server with two bars, where each upload finishes only when the test says so.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { RecipeDraft } from "../data/recipeScan";

interface Row { kind: string; id: string; data: Record<string, unknown> | null; deleted: boolean }
interface Upload { path: string; finish: () => void; fail: () => void; drop: () => void }

const server = vi.hoisted(() => ({
    tell: (() => {}) as (event: string, auth: unknown) => void,
    rows: {} as Record<string, Row[]>,
    files: new Set<string>(),       // the pictures in storage
    uploads: [] as Upload[]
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
        storage: {
            from: () => ({
                upload: (path: string) => new Promise((resolve, reject) => {
                    server.uploads.push({
                        path,
                        finish: () => { server.files.add(path); resolve({ error: null }); },
                        fail: () => resolve({ error: { message: "Too big" } }),
                        drop: () => reject(new Error("network"))
                    });
                }),
                remove: async (paths: string[]) => { for (const p of paths) server.files.delete(p); },
                getPublicUrl: (path: string) => ({ data: { publicUrl: url(path) } })
            })
        }
    },
    supabaseTransport: {
        fetchAll: async (id: string) => structuredClone(server.rows[id] ?? []),
        push: async (id: string, changes: Omit<Row, "deleted">[]) => {
            for (const c of changes) {
                server.rows[id] = (server.rows[id] ?? []).filter((r) => r.kind !== c.kind || r.id !== c.id);
                server.rows[id].push({ ...structuredClone(c), deleted: c.data === null });
            }
        },
        subscribe: () => () => {}
    }
}));

function url(path: string) { return "https://pics/recipe-photos/" + path; }
const JESS = { user: { id: "jess", email: "jess@bar.com", user_metadata: { name: "Jess" } } };
const PICTURE = new Blob(["new"]);
const OLD = "bar-a/old.jpg", OLD_LOGO = "bar-a/logo-old.png", BRASS_LOGO = "bar-b/logo.png";
const wait = (ms = 2000) => vi.advanceTimersByTimeAsync(ms);
const at = (bar: string, kind: string) => (server.rows[bar] ?? []).filter((r) => r.kind === kind && !r.deleted).map((r) => r.data!);

const recipe = (id: string, photo: string) => ({ kind: "recipes", id, deleted: false, data: { id, name: id, type: "Cocktail", yieldAmount: 1, yieldUnit: "serving", photo } });
const settings = (logo: string) => ({ kind: "placeSettings", id: "place", deleted: false, data: { id: "place", recipesOnly: false, logo } });

async function openAnchor() {
    vi.resetModules();
    const session = await import("./session");
    const photos = await import("./photos");
    const scan = await import("../data/recipeScan");
    const storage = await import("../data/storage");
    session.startSession();
    server.tell("INITIAL_SESSION", JESS);
    await wait();
    await session.pickPlace("bar-a");
    await wait();
    return { ...session, ...photos, ...scan, ...storage };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    server.uploads = [];
    server.files = new Set([OLD, OLD_LOGO, BRASS_LOGO]);
    server.rows = { "bar-a": [recipe("daiquiri", url(OLD)), settings(url(OLD_LOGO))], "bar-b": [recipe("old-fashioned", ""), settings(url(BRASS_LOGO))] };
    const disk = new Map<string, string>();
    vi.stubGlobal("location", { search: "", pathname: "/", hash: "", origin: "http://localhost" });
    vi.stubGlobal("localStorage", {
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => { disk.set(k, v); },
        removeItem: (k: string) => { disk.delete(k); },
        key: (i: number) => [...disk.keys()][i] ?? null,
        get length() { return disk.size; }
    });
    // Just enough of a browser to shrink a logo
    vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 100, close() {} }));
    vi.stubGlobal("document", {
        visibilityState: "visible", addEventListener() {},
        createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: (done: (b: Blob) => void) => done(PICTURE) })
    });
    vi.stubGlobal("window", { addEventListener() {} });
});
afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("a new recipe picture replaces the old one", async () => {
    const app = await openAnchor();
    const change = app.changeRecipePhoto("bar-a", "daiquiri", PICTURE);
    server.uploads[0].finish();
    expect(await change).toBe(null);
    await wait();
    expect(at("bar-a", "recipes")[0].photo).toBe(url(server.uploads[0].path));
    expect(server.files.has(OLD)).toBe(false);
});

test("switching during the upload keeps the old picture and throws the new one away", async () => {
    const app = await openAnchor();
    const change = app.changeRecipePhoto("bar-a", "daiquiri", PICTURE);
    await app.switchPlace("bar-b");
    server.uploads[0].finish();
    expect(await change).toMatchObject({ switched: true });
    await wait();
    expect([...server.files].sort()).toEqual([OLD, OLD_LOGO, BRASS_LOGO].sort());
    expect(at("bar-a", "recipes")[0].photo).toBe(url(OLD));
    expect(at("bar-b", "recipes").map((r) => r.id)).toEqual(["old-fashioned"]);
});

test("an old picture another recipe shows is kept", async () => {
    server.rows["bar-a"].push(recipe("my-daiquiri", url(OLD)));
    const app = await openAnchor();
    const change = app.changeRecipePhoto("bar-a", "daiquiri", PICTURE);
    server.uploads[0].finish();
    await change;
    expect(server.files.has(OLD)).toBe(true);
});

test("a failed upload, a dropped connection or a deleted recipe changes nothing", async () => {
    const app = await openAnchor();
    const failed = app.changeRecipePhoto("bar-a", "daiquiri", PICTURE);
    server.uploads[0].fail();
    expect(await failed).toEqual({ error: "Too big" });
    const dropped = app.changeRecipePhoto("bar-a", "daiquiri", PICTURE);
    server.uploads[1].drop();
    expect(await dropped).toEqual({ error: "Couldn't reach the server." });
    const gone = app.changeRecipePhoto("bar-a", "deleted", PICTURE);
    server.uploads[2].finish();
    expect(await gone).toEqual({ error: "That recipe was deleted." });
    expect([...server.files].sort()).toEqual([OLD, OLD_LOGO, BRASS_LOGO].sort());
});

test("switching during a logo upload leaves both logos alone", async () => {
    const app = await openAnchor();
    const change = app.changeLogo("bar-a", PICTURE);
    await wait(0);
    await app.switchPlace("bar-b");
    server.uploads[0].finish();
    expect(await change).toMatchObject({ switched: true });
    await wait();
    expect(at("bar-a", "placeSettings")[0].logo).toBe(url(OLD_LOGO));
    expect(at("bar-b", "placeSettings")[0].logo).toBe(url(BRASS_LOGO));
    expect([...server.files].sort()).toEqual([OLD, OLD_LOGO, BRASS_LOGO].sort());
});

test("a new logo replaces the old one", async () => {
    const app = await openAnchor();
    const change = app.changeLogo("bar-a", PICTURE);
    await wait(0);
    server.uploads[0].finish();
    expect(await change).toBe(null);
    await wait();
    expect(at("bar-a", "placeSettings")[0].logo).toBe(url(server.uploads[0].path));
    expect(server.files.has(OLD_LOGO)).toBe(false);
});

test("scanned recipes stay in their own location even if it's switched the moment they're saved", async () => {
    const app = await openAnchor();
    const draft = (name: string, type: RecipeDraft["type"]): RecipeDraft => ({
        ...app.buildRecipeDrafts([{
            name, type, glass: "", garnish: "", directions: "", description: "", menuPrice: null, yieldAmount: 1, yieldUnit: "serving",
            serves: null, hasPhoto: true, photoBox: null, ingredients: []
        }], 1)[0], include: true
    });
    const ready = app.savingOrder([draft("Spritz", "Cocktail"), draft("Honey syrup", "Prep")]);
    const ids = app.saveRecipeDrafts(ready);
    // Each id belongs to the draft in the same spot, so each picture goes on the right recipe
    expect(ids.map((id) => app.db.recipes.find((r) => r.id === id)!.name)).toEqual(ready.map((d) => d.name));
    const change = app.changeRecipePhoto("bar-a", ids[0], PICTURE);
    await app.switchPlace("bar-b");                          // before they've even been sent
    server.uploads[0].finish();
    expect(await change).toMatchObject({ switched: true });
    await wait();
    expect(at("bar-b", "recipes").map((r) => r.id)).toEqual(["old-fashioned"]);
    await app.switchPlace("bar-a");
    await wait();
    expect(at("bar-a", "recipes").map((r) => r.name).sort()).toEqual(["Honey syrup", "Spritz", "daiquiri"]);
});

test("a picture started in the demo isn't put into a location", async () => {
    const app = await openAnchor();
    expect(await app.stillOpen(null)).toBe(false);
    expect(await app.stillOpen("bar-a")).toBe(true);
    expect(await app.stillOpen("bar-b")).toBe(false);
});
