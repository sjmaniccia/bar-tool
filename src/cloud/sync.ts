// ===== sync.ts =====
// Keeps one place's data in step between this device and the server.
//
//     OPEN      show the copy saved on this device right away (works offline),
//               then fetch the server's copy and put any unsent changes on top
//     EDIT      every commit() saves a local copy, then sends the changes a moment
//               later (typing a price doesn't send one request per keystroke)
//     LIVE      another device's changes arrive over a live connection and show up
//     OFFLINE   changes wait on this device; when the connection is back, they're sent
//     REFUSED   the server got a change and said no (a rule): undo that one, say why, send the rest
//     STOPPED   another location was opened, or they signed out: a late answer from the server
//               is ignored, because the data on screen isn't this location's anymore
//
// The network part is a Transport, so tests can swap in a fake server.

import type { Database } from "../data/types";
import { applyRemote, diff, rebase, recordKey, revert, snapshot, stable, type Change, type RemoteRow, type Snapshot } from "./records";
import { familyBlocked } from "./familyRules";
import { isRecipesOnly } from "../data/place";

export type Role = "owner" | "manager" | "staff";

export interface Transport {
    fetchAll(placeId: string): Promise<RemoteRow[]>;
    push(placeId: string, changes: Change[]): Promise<void>;
    // Calls onRow for each change from the server. onLive(true) when connected.
    // Returns a function that disconnects.
    subscribe(placeId: string, onRow: (row: RemoteRow) => void, onLive: (live: boolean) => void): () => void;
}

// The server got the change and said no, so sending it again won't help.
// Anything else that goes wrong (no signal, a timeout, an expired sign-in) is worth another try.
export class RefusedError extends Error {}

// A database error -> the refusal to show, or null if it should be tried again
//     P0001          one of our own rules (supabase/*.sql): its message is already plain English
//     42501          no permission, but ONLY from Row Level Security: "permission denied for table"
//                    means the sign-in has run out, and those changes must wait, not be undone
//     22..., 23...   the data itself doesn't fit (a bad value, a missing row)
export function refusalFrom(error: { code?: string; message?: string }): RefusedError | null {
    const code = error.code ?? "";
    const message = error.message ?? "";
    if (code === "P0001") return new RefusedError(message);
    if (code === "42501" && /row-level security/i.test(message)) return new RefusedError("You don't have permission to change that.");
    if (/^2[23]...$/.test(code)) return new RefusedError("The server couldn't save it.");
    return null;
}

// What the app shows the person about syncing
export interface SyncStatus {
    state: "loading" | "saved" | "saving" | "offline" | "error";
    pending: number;      // changes not on the server yet
    message: string;
}

// How the engine reads and shows the app's data (storage.ts in the app, plain objects in tests)
export interface DataPort {
    get(): Database;
    show(data: Database): void;                                   // swap in new data and redraw
    loadCache(placeId: string): { data: Database; base: Snapshot } | null;
    saveCache(placeId: string, data: Database, base: Snapshot): void;
}

// Staff can only change counting, waste, the 86 list, their own "Heard!", their own training and today's prep (the database enforces this too)
const STAFF_KINDS = new Set(["stockCounts", "countLines", "wasteEntries", "eightySix", "heard", "trainingCards", "prepCounts"]);
const PUSH_DELAY = 700;      // ms to wait after the last edit before sending
const RETRY_DELAY = 15000;   // ms between tries while offline

export class SyncEngine {
    private base: Snapshot = new Map();
    private timer: ReturnType<typeof setTimeout> | null = null;
    private pushing = false;
    private again = false;
    private stopped = false;
    private unsubscribe: (() => void) | null = null;
    private wasLive = false;
    status: SyncStatus = { state: "loading", pending: 0, message: "" };
    onStatus: (status: SyncStatus) => void = () => {};

    constructor(
        private transport: Transport,
        private port: DataPort,
        readonly placeId: string,
        readonly role: Role,
        readonly userId = ""
    ) {}

    // Open the place: cached copy first, then the server's
    async start() {
        const cached = this.port.loadCache(this.placeId);
        if (cached !== null) {
            this.base = cached.base;
            this.port.show(cached.data);
        }
        this.unsubscribe = this.transport.subscribe(this.placeId, (row) => this.receive(row), (live) => {
            // WHEN the live connection comes back after a drop, catch up on what was missed
            if (live && this.wasLive === false && this.status.state !== "loading") void this.refresh();
            this.wasLive = live;
        });
        await this.refresh();
    }

    stop() {
        this.stopped = true;
        this.unsubscribe?.();
        if (this.timer !== null) clearTimeout(this.timer);
    }

    // Fetch everything from the server and put this device's unsent changes on top
    async refresh() {
        try {
            const rows = await this.transport.fetchAll(this.placeId);
            if (this.stopped) return;
            const result = rebase(this.port.get(), this.base, rows);
            this.base = result.base;
            this.port.show(result.data);
            this.port.saveCache(this.placeId, result.data, this.base);
            await this.push();
        } catch (error) {
            if (this.stopped) return;
            this.setStatus("offline", "Working offline. Changes are saved on this device.", error);
            this.retryLater();
        }
    }

    // Called after every commit(): save here now, send soon
    changed() {
        if (this.stopped) return;
        this.port.saveCache(this.placeId, this.port.get(), this.base);
        this.setStatus("saving", "");
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.push(), PUSH_DELAY);
    }

    // Send everything that's different from the server
    //     IF already sending, send again when that finishes
    //     Staff changes outside counting/waste are undone (they'd be refused anyway)
    //     IF the server refuses something, undo just that and keep sending the rest
    async push(): Promise<void> {
        if (this.stopped) return;
        if (this.pushing) {
            this.again = true;
            return;
        }
        this.pushing = true;
        try {
            let changes = diff(this.base, snapshot(this.port.get()));
            let notice = "";
            if (this.role === "staff") {
                const blocked = changes.filter((c) => !STAFF_KINDS.has(c.kind));
                if (blocked.length > 0) {
                    const data = this.port.get();
                    revert(data, this.base, blocked);
                    this.port.show(data);
                    changes = changes.filter((c) => STAFF_KINDS.has(c.kind));
                    notice = "Staff accounts can only change the waste log and the 86 list, so other changes were undone.";
                }
            }
            // Just recipes: family change only their own recipes (familyRules.ts)
            if (this.role === "manager" && isRecipesOnly(this.port.get())) {
                const blocked = familyBlocked(changes, this.port.get(), this.base, this.userId);
                if (blocked.length > 0) {
                    const data = this.port.get();
                    revert(data, this.base, blocked);
                    this.port.show(data);
                    changes = changes.filter((c) => !blocked.includes(c));
                    notice = "You can only change recipes you added, so other changes were undone. Make your own version instead.";
                }
            }
            if (changes.length === 0) {
                this.setStatus(notice ? "error" : "saved", notice);
                return;
            }
            this.setStatus("saving", "", undefined, changes.length);
            const { refused, reason } = await this.send(changes);
            if (this.stopped) return;
            if (refused.length > 0) {
                const data = this.port.get();
                revert(data, this.base, refused);
                this.port.show(data);
                this.port.saveCache(this.placeId, data, this.base);
                notice = (refused.length === 1 ? "One change was undone: " : refused.length + " changes were undone: ") + reason;
            }
            this.setStatus(notice ? "error" : "saved", notice);
        } catch (error) {
            if (this.stopped) return;
            this.setStatus("offline", "Couldn't reach the server. Changes are saved on this device and will be sent.", error);
            this.retryLater();
        } finally {
            this.pushing = false;
            if (this.again) {
                this.again = false;
                await this.push();
            }
        }
    }

    // Send changes -> the ones the server refused, and why
    //     A batch is all or nothing, so one refused change holds up the others in it:
    //     IF a batch is refused -> split it in half and try each half, until the refused one is alone
    //     IF the connection drops -> stop here (what already went through is marked as sent)
    private async send(changes: Change[]): Promise<{ refused: Change[]; reason: string }> {
        const refused: Change[] = [];
        let reason = "";
        const batches = [changes];
        while (batches.length > 0 && !this.stopped) {
            const batch = batches.shift()!;
            try {
                await this.transport.push(this.placeId, batch);
            } catch (error) {
                if (!(error instanceof RefusedError)) throw error;
                if (batch.length === 1) {
                    refused.push(batch[0]);
                    reason = error.message;
                } else {
                    const half = Math.ceil(batch.length / 2);
                    batches.unshift(batch.slice(0, half), batch.slice(half));
                }
                continue;
            }
            // IF stopped while waiting: the screen shows another location now, so saving here would
            // put THAT data in this location's copy (and the next open would delete everything).
            // This location's copy still lists the change as unsent, so it's just sent again next time.
            if (this.stopped) break;
            // Sent: the server now has these versions
            for (const change of batch) {
                const key = recordKey(change.kind, change.id);
                if (change.data === null) this.base.delete(key);
                else this.base.set(key, stable(change.data));
            }
            this.port.saveCache(this.placeId, this.port.get(), this.base);
        }
        return { refused, reason };
    }

    // Another device changed something
    private receive(row: RemoteRow) {
        if (this.stopped) return;
        const data = this.port.get();
        if (applyRemote(data, this.base, row)) this.port.show(data);
        this.port.saveCache(this.placeId, data, this.base);
    }

    private retryLater() {
        if (this.stopped) return;
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.refresh(), RETRY_DELAY);
    }

    private setStatus(state: SyncStatus["state"], message: string, error?: unknown, sending?: number) {
        if (error !== undefined) console.log("Sync:", error);
        const pending = sending ?? diff(this.base, snapshot(this.port.get())).length;
        this.status = { state, pending, message };
        this.onStatus(this.status);
    }
}
