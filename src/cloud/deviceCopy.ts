// ===== deviceCopy.ts =====
// The copy of each location kept on this device, so Agave opens and works with no signal.
// It's kept in two parts:
//
//     BASE      what the server has, as far as we know. Big, so it goes in the large storage
//               (bigStore.ts), and it's only saved again when the server's side changes.
//     UNSENT    changes made here that the server doesn't have yet. Tiny, so they go in the
//               small storage, which saves instantly: closing the app right after still keeps them.
//
//     what's on screen = BASE with UNSENT on top
//
// Why two parts: IF the device is full and BASE can't be saved, the old BASE stays behind. That's
// safe, because only UNSENT is ever sent, and UNSENT is cleared the moment the server has it.
// (It used to be one big copy. An out-of-date one sent old prices again, over newer ones.)
//
//     Two tabs        each keeps its own UNSENT list. The next time the location opens, they're
//                     joined together.
//     Signing out     the small storage lists which copies may be opened. Clearing that list is
//                     instant, so a copy can't be opened again even if the app closes mid-wipe.
//                     Leftovers are deleted the next time the app starts (sweep).
//     Signed out by   nobody chose it (the sign-in ran out, or was ended), so UNSENT is set aside
//     the server      under that person's name. It can't be opened, and it's handed back only when
//                     the same person signs in here again.

import { loadData } from "../data/storage";
import { bigStore } from "./bigStore";
import { diff, recordKey, snapshot, stable, type Change, type Snapshot } from "./records";

const OLD = "agave.cache.";         // the one big copy from before (moved over by moveOldCopy)
const HAS = "agave.copy.";          // "1" = this location's BASE is in the large storage
const UNSENT = "agave.unsent.";     // + location + "." + tab
const ASIDE = "agave.aside.";       // + person + "/" + location + "." + tab: UNSENT waiting for them to sign in again
const TAB = Math.random().toString(36).slice(2, 10);

export interface DeviceCopy {
    base: Snapshot;
    unsent: Change[];
    unreadable?: boolean;       // there is a BASE, but the device couldn't open it
}

const READ_WAIT = 5000;         // ms: opening the app never waits longer than this for the copy

// What an UNSENT list looks like when saved
//     big -> there were too many for the small storage, so they're in the large one under this name
interface SavedUnsent {
    at: number;
    changes?: Change[];
    big?: string;
    count?: number;     // how many are in the large one
}


// ===== Is there a copy? =====

// Every location with anything kept on this device
export function copiedPlaces(): string[] {
    const places = new Set<string>();
    for (const key of keysStarting("agave.")) {
        if (key.startsWith(OLD)) places.add(key.slice(OLD.length));
        else if (key.startsWith(HAS)) places.add(key.slice(HAS.length));
        else if (key.startsWith(UNSENT)) places.add(key.slice(UNSENT.length, key.lastIndexOf(".")));
    }
    return [...places];
}

export function hasCopy(placeId: string): boolean {
    return copiedPlaces().includes(placeId);
}


// ===== Opening =====

// Read a location's copy -> null if there's nothing here
//     IF BASE can't be read -> the unsent changes still come back on their own, and get sent
export async function loadCopy(placeId: string): Promise<DeviceCopy | null> {
    const old = moveOldCopy(placeId);
    let base = old?.base ?? null;
    let unreadable = false;
    if (base === null && read(HAS + placeId) !== null) {
        try {
            const saved = await within(READ_WAIT, bigStore.get("base/" + placeId));
            if (saved instanceof Map) base = saved as Snapshot;
            else unreadable = true;
        } catch (error) {
            unreadable = true;
            console.log("Couldn't read the saved copy:", error);
        }
    }
    const unsent = await loadUnsent(placeId, old?.unsent ?? []);
    if (base === null && unsent.length === 0 && !unreadable) return null;
    return { base: base ?? new Map(), unsent, unreadable };
}

// Every tab's unsent changes joined together, oldest first (the newest change to a row wins)
//     Then this tab looks after them all
//     extra -> ones an old-style copy is still holding, because they didn't fit anywhere else yet
async function loadUnsent(placeId: string, extra: Change[]): Promise<Change[]> {
    const lists: { key: string; text: string; at: number; changes: Change[]; big?: string }[] = [];
    let unreadable = false;
    for (const key of keysStarting(UNSENT + placeId + ".")) {
        const text = read(key);
        if (text === null) continue;
        try {
            const saved = JSON.parse(text) as SavedUnsent;
            lists.push({ key, text, at: saved.at, changes: await changesIn(saved), big: saved.big });
        } catch (error) {
            unreadable = true;
            console.log("Couldn't read unsent changes:", error);
        }
    }
    lists.sort((a, b) => a.at - b.at);
    const joined = new Map<string, Change>(extra.map((c) => [recordKey(c.kind, c.id), c]));
    for (const list of lists) {
        for (const change of list.changes) joined.set(recordKey(change.kind, change.id), change);
    }
    const changes = [...joined.values()];
    const mine = UNSENT + placeId + "." + TAB;
    const others = lists.filter((list) => list.key !== mine);
    // A list that couldn't be read is left alone, to try again next time
    if (others.length > 0 && !unreadable && await saveUnsent(placeId, changes)) {
        for (const list of others) {
            if (read(list.key) !== list.text) continue;     // that tab is open and just saved again
            remove(list.key);
            if (list.big) dropBig(list.big);
        }
    }
    return changes;
}

async function changesIn(saved: SavedUnsent): Promise<Change[]> {
    if (!saved.big) return saved.changes ?? [];
    const big = await within(READ_WAIT, bigStore.get(saved.big));
    if (!Array.isArray(big)) throw new Error("The large list of changes is missing");
    return big as Change[];
}


// ===== Saving =====

const saves = new Map<string, number>();        // counts saves, so a slow one can tell it's been replaced
const bigLists = new Map<string, string>();     // location -> this tab's list in the large storage
const forgotten = new Map<string, number>();    // counts wipes, so a save on its way doesn't bring a copy back

// Keep the changes the server doesn't have yet -> TRUE if they're safe on this device
//     The usual small list is saved before this function returns.
export async function saveUnsent(placeId: string, changes: Change[]): Promise<boolean> {
    const key = UNSENT + placeId + "." + TAB;
    const turn = bump(saves, placeId);
    const oldBig = bigLists.get(placeId);
    const text = JSON.stringify({ at: Date.now(), changes } satisfies SavedUnsent);
    if (changes.length === 0) remove(key);
    // IF there's no room: an old-style copy can go, since the server has everything in it
    if (changes.length === 0 || write(key, text) || (dropOldCopy(placeId) && write(key, text))) {
        bigLists.delete(placeId);
        if (oldBig) dropBig(oldBig);
        return true;
    }

    // Too many for the small storage: use the large one, then point to it
    const big = "unsent/" + placeId + "/" + TAB + "/" + turn;
    let kept = false;
    try {
        await bigStore.put(big, changes);
        kept = true;
    } catch (error) {
        console.log("Couldn't keep the unsent changes:", error);
    }
    if (saves.get(placeId) !== turn) {          // a newer save, or a wipe, came first
        if (kept) dropBig(big);
        return false;
    }
    if (kept) {
        const pointer = JSON.stringify({ at: Date.now(), big, count: changes.length } satisfies SavedUnsent);
        if (!write(key, pointer)) {
            remove(key);
            kept = write(key, pointer);
        }
    }
    if (kept) {
        bigLists.set(placeId, big);
        if (oldBig) dropBig(oldBig);
        return true;
    }
    dropBig(big);
    await keepWhatsStillTrue(placeId, key, changes, turn);
    return false;
}

// The new list couldn't be saved, so the one from before is still there. Anything in it that has
// been sent since must go, or it would be sent again later, over someone's newer change.
async function keepWhatsStillTrue(placeId: string, key: string, changes: Change[], turn: number) {
    const before = read(key);
    if (before === null) return;
    const now = new Map(changes.map((c) => [recordKey(c.kind, c.id), stable(c.data)]));
    let saved: Change[] = [];
    try {
        saved = await changesIn(JSON.parse(before) as SavedUnsent);
    } catch { /* can't tell what's in it: let it go */ }
    if (saves.get(placeId) !== turn) return;
    const still = saved.filter((c) => now.get(recordKey(c.kind, c.id)) === stable(c.data));
    if (still.length > 0 && still.length === saved.length) return;
    remove(key);
    if (still.length > 0) write(key, JSON.stringify({ at: Date.now(), changes: still } satisfies SavedUnsent));
}

const nextBase = new Map<string, { base: Snapshot; done: Promise<boolean> }>();
let baseLine: Promise<unknown> = Promise.resolve();

// Keep what the server has -> TRUE if it's on this device
//     IF one is already waiting its turn -> it takes the newest, instead of saving twice
export function saveBase(placeId: string, base: Snapshot): Promise<boolean> {
    const waiting = nextBase.get(placeId);
    if (waiting) {
        waiting.base = base;
        return waiting.done;
    }
    const wipes = forgotten.get(placeId) ?? 0;
    const gone = () => (forgotten.get(placeId) ?? 0) !== wipes;
    const entry = { base, done: Promise.resolve(false) };
    entry.done = baseLine.then(async () => {
        if (nextBase.get(placeId) === entry) nextBase.delete(placeId);
        if (gone()) return false;
        try {
            await bigStore.put("base/" + placeId, entry.base);
        } catch (error) {
            console.log("Couldn't keep a copy on this device:", error);
            return false;
        }
        if (gone()) return false;       // wiped meanwhile: the sweep waiting behind this deletes it
        remove(OLD + placeId);
        return write(HAS + placeId, "1");
    });
    baseLine = entry.done;
    nextBase.set(placeId, entry);
    return entry.done;
}


// ===== Forgetting =====

// Take a location off this device
export function forgetCopy(placeId: string) {
    bump(forgotten, placeId);
    bump(saves, placeId);
    nextBase.delete(placeId);
    const big = bigLists.get(placeId);
    if (big) dropBig(big);
    bigLists.delete(placeId);
    remove(OLD + placeId);
    remove(HAS + placeId);
    for (const key of keysStarting(UNSENT + placeId + ".")) remove(key);
    void sweep();
}

// Take every location off this device, even one whose first save is still on its way
export function forgetAllCopies() {
    for (const placeId of new Set([...copiedPlaces(), ...nextBase.keys(), ...saves.keys()])) forgetCopy(placeId);
}

// Their sign-in ended without them asking: set their unsent changes aside, then forget every copy
//     -> how many changes are waiting for them
//     Written before the wipe, so closing the app in the middle can't lose them
export function setAsideUnsent(userId: string): number {
    let count = 0;
    const kept = new Set<string>();
    for (const key of userId === "" ? [] : keysStarting(UNSENT)) {
        const text = read(key);
        if (text === null) continue;
        const aside = ASIDE + userId + "/" + key.slice(UNSENT.length);
        // IF there's no room for both -> move it instead
        if (!write(aside, text)) {
            remove(key);
            if (!write(aside, text)) write(key, text);
        }
        if (read(aside) !== text) continue;
        const saved = parseSaved(text);
        count += saved?.changes?.length ?? saved?.count ?? 1;
        if (saved?.big) kept.add(saved.big);
    }
    // The wipe below deletes this tab's large lists: not the ones just set aside
    for (const [placeId, big] of bigLists) if (kept.has(big)) bigLists.delete(placeId);
    forgetAllCopies();
    return count;
}

// They signed in again: put their changes back, so opening the location sends them
//     IF they can't get into that location anymore -> forgetPlacesNotIn (session.ts) clears them
export function bringBackUnsent(userId: string) {
    const start = ASIDE + userId + "/";
    for (const key of keysStarting(start)) {
        const text = read(key);
        if (text === null) continue;
        const back = UNSENT + key.slice(start.length);
        if (write(back, text)) {
            remove(key);
            continue;
        }
        remove(key);                                // no room for both: move it
        if (!write(back, text)) write(key, text);   // still no room: try again next time
    }
}

function parseSaved(text: string): SavedUnsent | null {
    try { return JSON.parse(text) as SavedUnsent; } catch { return null; }
}

// Large lists that are set aside for someone: the sweep must leave them alone
function bigListsAside(): Set<string> {
    const names = new Set<string>();
    for (const key of keysStarting(ASIDE)) {
        const big = parseSaved(read(key) ?? "")?.big;
        if (big) names.add(big);
    }
    return names;
}

// Delete anything in the large storage that isn't a listed location's
//     (what's left if the app closed in the middle of a wipe)
//     It waits its turn with saveBase, so it can't delete a copy that's just being saved.
//     This tab's own unsent lists are skipped: forgetCopy and saveUnsent delete those themselves.
export function sweep(): Promise<void> {
    const done = baseLine.then(async () => {
        try {
            for (const key of await bigStore.keys()) {
                const [, placeId, tab] = key.split("/");
                if (tab !== TAB && !hasCopy(placeId) && !bigListsAside().has(key)) await bigStore.remove(key);
            }
        } catch (error) {
            console.log("Couldn't clear old copies:", error);
        }
    });
    baseLine = done;
    return done;
}


// ===== Moving over from the old way =====

// Every location's old copy, when the app starts: they're what fills up the small storage
export function moveOldCopies() {
    for (const key of keysStarting(OLD)) moveOldCopy(key.slice(OLD.length));
    void sweep();
}

// One old copy -> its BASE (null if there isn't one), and any changes that had to stay in it
//     It held everything twice: the data on screen, and BASE. What's different is UNSENT.
//     Slimmed down to only BASE right away. It's deleted once BASE is in the large storage.
function moveOldCopy(placeId: string): DeviceCopy | null {
    const text = read(OLD + placeId);
    if (text === null) return null;
    let base: Snapshot;
    let unsent: Change[] = [];
    try {
        const old = JSON.parse(text) as { data?: unknown; base: [string, string][] };
        base = new Map(old.base);
        if (old.data !== undefined) unsent = diff(base, snapshot(loadData(JSON.stringify(old.data))));
        if (old.data !== undefined) {
            const slim = JSON.stringify({ base: old.base });
            const list = JSON.stringify({ at: Date.now(), changes: unsent } satisfies SavedUnsent);
            const key = UNSENT + placeId + ".old";
            write(OLD + placeId, slim);
            if (unsent.length > 0 && !write(key, list)) {
                // No room even now: put it back as it was, and try again next time
                write(OLD + placeId, text);
                return { base, unsent };
            }
        }
    } catch {
        return null;        // unreadable: replaced the next time the server answers
    }
    void saveBase(placeId, base);
    return { base, unsent: [] };
}

// Make room by dropping an old-style copy -> TRUE if there was one
function dropOldCopy(placeId: string): boolean {
    const had = read(OLD + placeId) !== null;
    remove(OLD + placeId);
    return had;
}

function within<T>(wait: number, work: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("The device's storage didn't answer")), wait);
        work.then(resolve, reject).finally(() => clearTimeout(timer));
    });
}

function dropBig(name: string) {
    bigStore.remove(name).catch(() => {});
}


// ===== The small storage, without crashing when it's blocked or full =====

function bump(counts: Map<string, number>, key: string): number {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
}

function keysStarting(start: string): string[] {
    const keys: string[] = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key !== null && key.startsWith(start)) keys.push(key);
        }
    } catch { /* storage blocked: nothing saved */ }
    return keys;
}

function read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string): boolean {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
}

function remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* nothing to do */ }
}
