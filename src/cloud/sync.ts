// ===== sync.ts =====
// Keeps one place's data in step between this device and the server.
//
//     OPEN      show the copy saved on this device right away (works offline),
//               then fetch the server's copy and put any unsent changes on top
//     EDIT      every commit() saves the unsent changes here, then sends them a moment
//               later (typing a price doesn't send one request per keystroke)
//     LIVE      another device's changes arrive over a live connection and show up
//     OFFLINE   changes wait on this device; when the connection is back, they're sent
//     REFUSED   the server got a change and said no (a rule): undo that one, say why, send the rest
//     FULL      the device has no room to save: say so, and never claim it's saved here
//     STOPPED   another location was opened, or they signed out: a late answer from the server
//               is ignored, because the data on screen isn't this location's anymore
//
// The network part is a Transport, so tests can swap in a fake server.

import type { Database } from "../data/types";
import { applyRemote, diff, keepNewer, rebase, recordKey, revert, snapshot, stable, withChanges, type Change, type RemoteRow, type Snapshot } from "./records";
import { familyBlocked } from "./familyRules";
import { isRecipesOnly } from "../data/place";

export type Role = "owner" | "manager" | "staff";

export interface Transport {
    fetchAll(placeId: string): Promise<RemoteRow[]>;
    // signal: give up on this send (the same changes are about to be sent again)
    push(placeId: string, changes: Change[], signal?: AbortSignal): Promise<void>;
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
    warning: string;      // this device couldn't save ("" = all good)
}

// What to say when the device can't save
//     UNSENT   changes that are only in memory: closing the app loses them
//     COPY     nothing to lose, but opening with no signal would show older info
export const KEEP_OPEN = "This device is out of space, so your latest changes aren't saved yet. Keep Agave open until you're back online.";
//     UNREAD   there's a copy here, but the device wouldn't open it
export const CANT_OPEN = "Couldn't open the copy saved on this device. Close Agave and open it again, or wait until you're back online.";
export const OLD_COPY = "This device is out of space. With no signal, Agave may show older info.";

// How the engine reads and shows the app's data (storage.ts in the app, plain objects in tests)
export interface DataPort {
    get(): Database;
    show(data: Database): void;                                   // swap in new data and redraw
    // The copy on this device (deviceCopy.ts). The saves answer TRUE if it's really saved.
    loadCopy(placeId: string): Promise<{ base: Snapshot; unsent: Change[]; unreadable?: boolean } | null>;
    saveUnsent(placeId: string, changes: Change[]): Promise<boolean>;
    saveBase(placeId: string, base: Snapshot): Promise<boolean>;
}

// Staff can only change counting, waste, the 86 list, their own "Heard!", their own training and today's prep (the database enforces this too)
const STAFF_KINDS = new Set(["stockCounts", "countLines", "wasteEntries", "eightySix", "heard", "trainingCards", "prepCounts"]);
const PUSH_DELAY = 700;      // ms to wait after the last edit before sending
const RETRY_DELAY = 15000;   // ms between tries while offline

export class SyncEngine {
    private base: Snapshot = new Map();
    private timer: ReturnType<typeof setTimeout> | null = null;
    private running: Promise<void> | null = null;      // the send going on now, if any
    private again = false;
    private stopped = false;
    private unsubscribe: (() => void) | null = null;
    private wasLive = false;
    private asked = 0;                      // numbers each fetch, so an old answer can't replace a newer one
    private answered = 0;
    private sending: AbortController | null = null;
    private fetching = new Set<Set<string>>();     // for each fetch on its way: rows that changed on the server since it was asked
    private opened = false;                 // this device's copy has been looked for
    private complete = false;               // base is a whole copy, not the first few rows to arrive
    private unsentKeys = new Set<string>(); // the rows in the saved list of unsent changes
    private saves = 0;                      // only the latest save says whether changes are safe
    private unreadable = false;
    private unsentSafe = true;
    private baseSafe = true;
    status: SyncStatus = { state: "loading", pending: 0, message: "", warning: "" };
    onStatus: (status: SyncStatus) => void = () => {};
    onOpened: () => void = () => {};        // this device's copy is on screen (or there isn't one)

    constructor(
        private transport: Transport,
        private port: DataPort,
        readonly placeId: string,
        readonly role: Role,
        readonly userId = ""
    ) {}

    // Open the place: cached copy first, then the server's
    async start() {
        const copy = await this.port.loadCopy(this.placeId);
        if (this.stopped) return;
        // Anything typed in the moment before the copy opened goes on top of it
        const early = diff(new Map(), snapshot(this.port.get()));
        this.opened = true;
        if (copy !== null) {
            this.base = copy.base;
            this.complete = copy.base.size > 0;
            this.unreadable = copy.unreadable === true;
            // A deleted row the copy doesn't have: note that it exists, so the delete still gets sent
            for (const change of copy.unsent) {
                const key = recordKey(change.kind, change.id);
                if (change.data === null && !this.base.has(key)) this.base.set(key, stable({ id: change.id }));
            }
            this.port.show(withChanges(this.base, [...copy.unsent, ...early]));
            this.unsentKeys = new Set(copy.unsent.map((c) => recordKey(c.kind, c.id)));
        }
        if (early.length > 0) this.keepUnsent();
        this.onOpened();
        this.listen();
        await this.refresh();
    }

    private listen() {
        this.unsubscribe?.();
        this.wasLive = false;
        this.unsubscribe = this.transport.subscribe(this.placeId, (row) => this.receive(row), (live) => {
            // WHEN the live connection comes back after a drop, catch up on what was missed
            if (live && this.wasLive === false && this.status.state !== "loading") void this.refresh();
            this.wasLive = live;
        });
    }

    // There's a working connection now: start over with it, keeping what's on screen
    //     A send or fetch stuck on the old connection isn't waited for
    async reconnect() {
        if (this.stopped || !this.opened) return;       // still opening: start() is about to connect
        this.sending?.abort();
        this.listen();
        await this.refresh();
    }

    stop() {
        this.stopped = true;
        this.unsubscribe?.();
        if (this.timer !== null) clearTimeout(this.timer);
    }

    // Fetch everything from the server and put this device's unsent changes on top
    async refresh() {
        const turn = ++this.asked;
        const newer = new Set<string>();
        this.fetching.add(newer);
        try {
            const rows = await this.transport.fetchAll(this.placeId);
            if (this.stopped || turn < this.answered) return;
            this.answered = turn;
            const result = rebase(this.port.get(), this.base, keepNewer(rows, this.base, newer));
            this.base = result.base;
            this.complete = true;
            this.port.show(result.data);
            this.keepUnsent();
            this.keepBase();
            await this.push();
        } catch (error) {
            if (this.stopped || turn < this.answered) return;
            this.setStatus("offline", "Working offline." + (this.unsentSafe ? " Changes are saved on this device." : ""), error);
            this.retryLater();
        } finally {
            this.fetching.delete(newer);
        }
    }

    // Called after every commit(): save here now, send soon
    changed() {
        if (this.stopped || !this.opened) return;       // still opening: start() picks it up
        this.setStatus("saving", "", undefined, this.keepUnsent());
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.push(), PUSH_DELAY);
    }

    // Keep the changes the server doesn't have on this device -> how many there are
    //     IF the device can't -> the warning says so (and goes away once they're sent or saved)
    private keepUnsent(): number {
        const changes = diff(this.base, snapshot(this.port.get()));
        this.unsentKeys = new Set(changes.map((c) => recordKey(c.kind, c.id)));
        const turn = ++this.saves;
        void this.port.saveUnsent(this.placeId, changes).then((safe) => {
            if (this.stopped || turn !== this.saves || safe === this.unsentSafe) return;
            this.unsentSafe = safe;
            this.tellSafety();
        });
        return changes.length;
    }

    // Keep what the server has on this device
    //     IF only a few rows have arrived so far -> don't: they'd replace a whole copy
    private keepBase() {
        if (!this.complete) return;
        void this.port.saveBase(this.placeId, this.base).then((safe) => {
            if (this.stopped || safe === this.baseSafe) return;
            this.baseSafe = safe;
            this.tellSafety();
        });
    }

    // The device just started or stopped being able to save: update what the screen says
    private tellSafety() {
        const { state, pending, message } = this.status;
        const honest = this.unsentSafe ? message : message.replace(/ Changes are saved on this device.*$/, "");
        this.status = { state, pending, message: honest, warning: this.warning(pending) };
        this.onStatus(this.status);
    }

    private warning(pending: number): string {
        if (!this.unsentSafe && pending > 0) return KEEP_OPEN;
        if (this.unreadable && !this.complete) return CANT_OPEN;
        return this.baseSafe ? "" : OLD_COPY;
    }

    // Send everything that's different from the server
    //     IF already sending, send again when that finishes -> waiting for it waits for both
    //     Staff changes outside counting/waste are undone (they'd be refused anyway)
    //     IF the server refuses something, undo just that and keep sending the rest
    push(): Promise<void> {
        if (this.stopped) return Promise.resolve();
        if (this.running !== null) {
            this.again = true;
            return this.running;
        }
        this.running = (async () => {
            // FOR EACH round: send what's changed; IF more changed meanwhile, go round again
            do {
                this.again = false;
                await this.pushOnce();
            } while (this.again && !this.stopped);
        })().finally(() => { this.running = null; });
        return this.running;
    }

    // Everything that's changed, sent once
    private async pushOnce(): Promise<void> {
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
            if (notice) this.keepUnsent();      // the undone ones mustn't come back next time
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
                this.keepUnsent();
                notice = (refused.length === 1 ? "One change was undone: " : refused.length + " changes were undone: ") + reason;
            }
            this.setStatus(notice ? "error" : "saved", notice);
        } catch (error) {
            if (this.stopped) return;
            this.setStatus("offline", "Couldn't reach the server." + (this.unsentSafe ? " Changes are saved on this device and will be sent." : ""), error);
            this.retryLater();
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
                this.sending = new AbortController();
                await this.transport.push(this.placeId, batch, this.sending.signal);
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
            // IF stopped while waiting: the screen shows another location now, so comparing with it here
            // would list THAT data as this location's changes (and the next open would delete everything).
            // This location's saved list still has the change, so it's just sent again next time.
            if (this.stopped) break;
            // Sent: the server now has these versions
            for (const change of batch) {
                const key = recordKey(change.kind, change.id);
                if (change.data === null) this.base.delete(key);
                else this.base.set(key, stable(change.data));
                for (const newer of this.fetching) newer.add(key);
            }
            this.keepUnsent();      // first: what's been sent must never be sent again later
            this.keepBase();
        }
        return { refused, reason };
    }

    // Another device changed something
    private receive(row: RemoteRow) {
        if (this.stopped || !this.opened) return;       // still opening: refresh() fetches it
        const data = this.port.get();
        if (applyRemote(data, this.base, row)) this.port.show(data);
        for (const newer of this.fetching) newer.add(recordKey(row.kind, row.id));
        if (this.unsentKeys.has(recordKey(row.kind, row.id))) this.keepUnsent();     // it may have been our own, arriving
        this.keepBase();
    }

    private retryLater() {
        if (this.stopped) return;
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.refresh(), RETRY_DELAY);
    }

    private setStatus(state: SyncStatus["state"], message: string, error?: unknown, sending?: number) {
        if (error !== undefined) console.log("Sync:", error);
        const pending = sending ?? diff(this.base, snapshot(this.port.get())).length;
        this.status = { state, pending, message, warning: this.warning(pending) };
        this.onStatus(this.status);
    }
}
