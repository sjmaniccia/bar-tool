// ===== draft.test.ts =====
// A recipe's changes wait for Save: nobody else gets them before that, Discard puts everything back,
// they survive closing the app, and somebody else's change is never replaced without asking.
// The real sync engine runs here against a fake server.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Change, RemoteRow, Snapshot } from "../cloud/records";
import { SyncEngine, type Transport } from "../cloud/sync";
import { addLine, deleteRecipe, getOrCreateIngredient, removeLine, updateLine, updateRecipe, updateRecipeNow } from "./actions";
import { recipeIngredientCost } from "./costing";
import { changedElsewhere, closeDraft, discardDraft, draftChanged, forgetDrafts, openDraft, saveDraft } from "./draft";
import { sampleData } from "./sampleData";
import { commit, db, emptyData, savedData, setSaveHook, showData, swapData } from "./storage";
import { findById } from "./utils";

const ID = "r-daiquiri";
const ME = "me/bar-1";
const recipe = () => findById(db.recipes, ID)!;
const everyones = () => findById(savedData().recipes, ID)!;
const linesOf = (data: typeof db) => data.recipeLines.filter((l) => l.recipeId === ID);

// localStorage, for tests
const disk = new Map<string, string>();
beforeEach(() => {
    disk.clear();
    const store = new Proxy({
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => void disk.set(k, v),
        removeItem: (k: string) => void disk.delete(k)
    }, { ownKeys: () => [...disk.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
    vi.stubGlobal("localStorage", store);
    setSaveHook(() => {});
    swapData(structuredClone(sampleData()));
});
afterEach(() => {
    swapData(emptyData());
    setSaveHook(null);
    vi.unstubAllGlobals();
});

describe("waiting for Save", () => {
    test("changes show here, costs too, and everyone else keeps the saved recipe", () => {
        const price = recipe().menuPrice, cost = recipeIngredientCost(ID), amount = linesOf(db)[0].amount;
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        updateLine(linesOf(db)[0].id, { amount: 20 });
        expect(recipe().menuPrice).toBe(99);
        expect(recipeIngredientCost(ID)).toBeGreaterThan(cost);
        expect(everyones().menuPrice).toBe(price);
        expect(linesOf(savedData())[0].amount).toBe(amount);
        expect(draftChanged()).toBe(true);
    });

    test("Save makes it everyone's, and gives the old and new price for the alert", () => {
        const price = recipe().menuPrice;
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        expect(saveDraft()).toEqual({ before: price, after: 99 });
        expect(everyones().menuPrice).toBe(99);
        expect(draftChanged()).toBe(false);
        expect([...disk.keys()]).toEqual([]);
    });

    test("Discard puts back the recipe, its lines in order, and takes away a made-up ingredient", () => {
        const before = structuredClone(db);
        openDraft(ME, ID);
        updateRecipe(ID, { name: "Nope" });
        removeLine(linesOf(db)[0].id);
        addLine(ID, getOrCreateIngredient("Dragon fruit").id, null, 1, "oz");
        expect(savedData().ingredients.some((i) => i.name === "Dragon fruit")).toBe(false);
        discardDraft();
        expect(db).toEqual(before);
        expect([...disk.keys()]).toEqual([]);
    });

    test("a new ingredient something else already uses doesn't wait", () => {
        openDraft(ME, ID);
        const id = getOrCreateIngredient("Dragon fruit").id;
        addLine(ID, id, null, 1, "oz");
        addLine("r-margarita", id, null, 1, "oz");
        expect(savedData().ingredients.some((i) => i.id === id)).toBe(true);
        discardDraft();
        expect(db.ingredients.some((i) => i.id === id)).toBe(true);
    });

    test("changing something and changing it back isn't a change", () => {
        const price = recipe().menuPrice;
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        updateRecipe(ID, { menuPrice: price });
        expect(draftChanged()).toBe(false);
    });

    test("hiding it from staff doesn't wait, and the rest still does", () => {
        const name = recipe().name;
        openDraft(ME, ID);
        updateRecipe(ID, { name: "New name" });
        updateRecipeNow(ID, { staffCanSee: false });
        expect(everyones().staffCanSee).toBe(false);
        expect(everyones().name).toBe(name);
        discardDraft();
        expect(recipe().staffCanSee).toBe(false);
        expect(recipe().name).toBe(name);
    });

    test("pairings go on the other recipe too, once saved", () => {
        const other = () => findById(db.recipes, "r-lager")!.pairsWith ?? [];
        openDraft(ME, ID);
        updateRecipe(ID, { pairsWith: ["r-lager"] });
        expect(other()).not.toContain(ID);
        saveDraft();
        expect(other()).toContain(ID);
        expect(recipe().pairsWith).toEqual(["r-lager"]);
    });

    test("other recipes, and recipes with no page open, save right away", () => {
        openDraft(ME, ID);
        updateRecipe("r-margarita", { menuPrice: 50 });
        expect(findById(savedData().recipes, "r-margarita")!.menuPrice).toBe(50);
        closeDraft();
        updateRecipe(ID, { menuPrice: 51 });
        expect(everyones().menuPrice).toBe(51);
    });

    test("deleting it takes its unsaved changes along", () => {
        const id = db.recipes.find((r) => !db.recipeLines.some((l) => l.subRecipeId === r.id) && r.id !== ID)!.id;
        openDraft(ME, id);
        updateRecipe(id, { name: "Gone soon" });
        expect(deleteRecipe(id)).toBe(true);
        expect(savedData().recipes.some((r) => r.id === id)).toBe(false);
        expect([...disk.keys()]).toEqual([]);
    });
});

describe("closing and coming back", () => {
    test("the app closed: the next time it's opened, the changes are back, still unsaved", () => {
        const price = recipe().menuPrice;
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        addLine(ID, getOrCreateIngredient("Dragon fruit").id, null, 1, "oz");
        swapData(structuredClone(sampleData()));        // a fresh start, with the saved data
        expect(recipe().menuPrice).toBe(price);
        expect(openDraft(ME, ID)).toBe(true);
        expect(recipe().menuPrice).toBe(99);
        expect(db.ingredients.some((i) => i.name === "Dragon fruit")).toBe(true);
        expect(everyones().menuPrice).toBe(price);
        saveDraft();
        expect(everyones().menuPrice).toBe(99);
        expect(savedData().ingredients.some((i) => i.name === "Dragon fruit")).toBe(true);
    });

    test("leaving the page without answering shows the saved version everywhere else", () => {
        const price = recipe().menuPrice;
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        closeDraft();
        expect(recipe().menuPrice).toBe(price);
        expect(openDraft(ME, ID)).toBe(true);
    });

    test("somebody else on the same tablet doesn't get them", () => {
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        closeDraft();
        expect(openDraft("them/bar-1", ID)).toBe(false);
    });

    test("signing out, or losing the location, forgets them", () => {
        openDraft(ME, ID);
        updateRecipe(ID, { menuPrice: 99 });
        closeDraft();
        forgetDrafts("me", ["bar-1"]);
        expect(disk.size).toBe(1);
        forgetDrafts("me", ["bar-2"]);
        expect(disk.size).toBe(0);
    });
});

describe("with the cloud", () => {
    // A server with one other device changing things
    function server() {
        const rows = new Map<string, RemoteRow>();
        const sent: Change[] = [];
        let hear: (row: RemoteRow) => void = () => {};
        const state = { online: true };
        const transport: Transport = {
            fetchAll: async () => {
                if (!state.online) throw new Error("offline");
                return structuredClone([...rows.values()]);
            },
            push: async (_place, changes) => {
                if (!state.online) throw new Error("offline");
                for (const c of structuredClone(changes)) {
                    sent.push(c);
                    rows.set(c.kind + "/" + c.id, { kind: c.kind, id: c.id, data: c.data, deleted: c.data === null });
                }
            },
            subscribe: (_place, onRow, onLive) => { hear = onRow; onLive(true); return () => {}; }
        };
        const onServer = (): Record<string, unknown> => rows.get("recipes/" + ID)!.data!;
        function someoneElse(changes: Record<string, unknown> | null) {
            const row: RemoteRow = { kind: "recipes", id: ID, data: changes && { ...onServer(), ...changes }, deleted: changes === null };
            rows.set("recipes/" + ID, row);
            hear(structuredClone(row));
        }
        return { transport, sent, state, onServer, someoneElse };
    }

    const engines: SyncEngine[] = [];
    afterEach(() => engines.splice(0).forEach((e) => e.stop()));

    async function connect() {
        const cloud = server();
        const unsent: { list: Change[] } = { list: [] };
        const engine = new SyncEngine(cloud.transport, {
            get: savedData, show: showData,
            loadCopy: async () => null,
            saveUnsent: async (_id: string, changes: Change[]) => { unsent.list = structuredClone(changes); return true; },
            saveBase: async (_id: string, _base: Snapshot) => true
        }, "bar-1", "owner");
        engines.push(engine);
        setSaveHook(() => engine.changed());
        await engine.start();
        await engine.push();
        cloud.sent.length = 0;
        openDraft(ME, ID);
        return { ...cloud, engine, unsent };
    }

    test("nothing is sent before Save, even when something else is", async () => {
        const { engine, sent } = await connect();
        updateRecipe(ID, { menuPrice: 99 });
        addLine(ID, getOrCreateIngredient("Dragon fruit").id, null, 1, "oz");
        db.vendors[0].notes = "Changed";
        commit();
        await engine.push();
        expect(sent.map((c) => c.kind)).toEqual(["vendors"]);
        sent.length = 0;
        saveDraft();
        await engine.push();
        expect(sent.map((c) => c.kind).sort()).toEqual(["ingredients", "recipeLines", "recipes"]);
    });

    test("saved offline: it waits on this device, then goes up", async () => {
        const { engine, state, unsent, onServer } = await connect();
        state.online = false;
        updateRecipe(ID, { menuPrice: 99 });
        saveDraft();
        await engine.push();
        expect(unsent.list.map((c) => c.id)).toEqual([ID]);
        state.online = true;
        await engine.refresh();
        expect(onServer().menuPrice).toBe(99);
    });

    test("someone else changes it meanwhile: mine stays on screen, and Save knows to ask", async () => {
        const { engine, sent, someoneElse, onServer } = await connect();
        updateRecipe(ID, { menuPrice: 99 });
        someoneElse({ directions: "Theirs" });
        expect(recipe().menuPrice).toBe(99);
        expect(changedElsewhere()).toBe(true);
        await engine.refresh();                     // a full fetch doesn't lose mine either
        expect(recipe().menuPrice).toBe(99);
        expect(sent).toEqual([]);
        discardDraft();                             // "Use theirs"
        expect(recipe().directions).toBe("Theirs");
        expect(onServer().directions).toBe("Theirs");
    });

    test("someone else hides it from staff: that comes through, and isn't a clash", async () => {
        const { engine, someoneElse, onServer } = await connect();
        updateRecipe(ID, { menuPrice: 99 });
        someoneElse({ staffCanSee: false });
        expect(changedElsewhere()).toBe(false);
        saveDraft();
        await engine.push();
        expect(onServer()).toMatchObject({ menuPrice: 99, staffCanSee: false });
    });

    test("with nothing unsaved, someone else's change just shows up", async () => {
        const { someoneElse } = await connect();
        someoneElse({ name: "Theirs" });
        expect(recipe().name).toBe("Theirs");
        expect(draftChanged()).toBe(false);
    });

    test("someone else deletes it: mine stays until I choose", async () => {
        const { someoneElse } = await connect();
        updateRecipe(ID, { menuPrice: 99 });
        someoneElse(null);
        expect(recipe().menuPrice).toBe(99);
        expect(changedElsewhere()).toBe(true);
        discardDraft();
        expect(findById(db.recipes, ID)).toBeNull();
    });
});
