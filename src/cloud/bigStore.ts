// ===== bigStore.ts =====
// The device's large storage (IndexedDB), as four plain actions: get, put, remove, keys.
// The small storage (localStorage) holds about 5 MB for everything. This one holds far more.
//
//     One at a time    actions run in the order they were asked for, so a "remove" at sign-out
//                      always lands after a save that was already on its way
//     Never stuck      IF the device doesn't answer in time, the action fails instead of hanging
//     Try again once   iPhones can drop the connection while the app is in the background:
//                      open it again and retry. A full device isn't retried: it's still full.
//
// What gets kept here, and when, is decided in deviceCopy.ts.

const NAME = "agave";
const STORE = "copies";
const WAIT = 10000;     // ms before giving up on one action

export interface BigStore {
    get(key: string): Promise<unknown>;             // undefined = nothing there
    put(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
    keys(): Promise<string[]>;
}

let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(NAME, 1);
        request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
        request.onsuccess = () => {
            const database = request.result;
            database.onclose = () => { opened = null; };
            database.onversionchange = () => { database.close(); opened = null; };
            resolve(database);
        };
        request.onerror = () => reject(request.error);
    });
    return opened;
}

// Run one action -> its answer, once the device says it's really saved
async function act<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open();
    return new Promise<T>((resolve, reject) => {
        const work = database.transaction(STORE, mode);
        const request = run(work.objectStore(STORE));
        work.oncomplete = () => resolve(request.result);
        work.onabort = () => reject(work.error ?? request.error ?? new Error("The device stopped the save"));
    });
}

function inTime<T>(work: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("The device's storage didn't answer")), WAIT);
        work.then(resolve, reject).finally(() => clearTimeout(timer));
    });
}

let line: Promise<unknown> = Promise.resolve();

function inTurn<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const turn = line.then(async () => {
        try {
            return await inTime(act(mode, run));
        } catch (error) {
            opened = null;
            if ((error as Error | null)?.name === "QuotaExceededError" || typeof indexedDB === "undefined") throw error;
            return inTime(act(mode, run));
        }
    });
    line = turn.catch(() => {});
    return turn;
}

export const bigStore: BigStore = {
    get: (key) => inTurn("readonly", (store) => store.get(key) as IDBRequest<unknown>),
    put: async (key, value) => { await inTurn("readwrite", (store) => store.put(value, key)); },
    remove: async (key) => { await inTurn("readwrite", (store) => store.delete(key)); },
    keys: async () => (await inTurn("readonly", (store) => store.getAllKeys())).map(String)
};
