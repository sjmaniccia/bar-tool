// ===== aiConsent.test.ts =====
// Nothing goes to Anthropic until the person says yes: one sheet, asked once, and Not now sends
// nothing. The server is a stand-in.

import { beforeEach, describe, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({ ok: null as string | null, broken: null as null | { code: string }, enforces: true, scans: 0, user: "jess" }));
vi.mock("./client", () => ({
    supabase: {
        from: () => ({
            select: () => ({ eq: () => ({ maybeSingle: async () => (server.broken ? { data: null, error: server.broken } : { data: { ai_scan_ok_at: server.ok }, error: null }) }) }),
            upsert: async (row: { ai_scan_ok_at: string | null }) => {
                if (server.broken) return { error: server.broken };
                server.ok = row.ai_scan_ok_at;
                return { error: null };
            }
        }),
        functions: {
            invoke: async () => {
                if (server.enforces && server.ok === null) return { data: null, error: { message: "403", context: new Response(JSON.stringify({ error: "Allow it first", consent: true })) } };
                server.scans++;
                return { data: { recipes: [], invoice: {}, lines: [] }, error: null };
            }
        }
    }
}));
vi.mock("./session", () => ({ currentSession: () => ({ userId: server.user }) }));

import { allowIt, allowScan, forgetAiConsent, notNow, stopAiScanning } from "./aiConsent";
import { readTypedRecipe, scanRecipePage, scanWaste } from "./scan";

const page = { mediaType: "image/jpeg" as const, data: "abcd" };
const settle = () => new Promise((done) => setTimeout(done, 0));

// Is this still waiting for an answer on the sheet?
async function waiting(work: Promise<unknown>): Promise<boolean> {
    let done = false;
    void work.then(() => { done = true; });
    await settle();
    return !done;
}

beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
        getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); }
    });
    forgetAiConsent();
    Object.assign(server, { ok: null, broken: null, enforces: true, scans: 0, user: "jess" });
});

describe("before the first scan", () => {
    test("Allow: saved on the server, then the scan goes, and it's never asked again", async () => {
        const scan = scanWaste("bar", [page]);
        expect(await waiting(scan)).toBe(true);
        expect(server.scans).toBe(0);
        expect(await allowIt("jess")).toBeNull();
        expect((await scan).ok).toBe(true);
        expect(server.ok).not.toBeNull();
        expect((await scanWaste("bar", [page])).ok).toBe(true);
        expect(server.scans).toBe(2);
    });

    test("Not now: nothing is sent, and the next scan asks again", async () => {
        const scan = scanWaste("bar", [page]);
        await settle();
        notNow();
        expect(await scan).toMatchObject({ ok: false, declined: true });
        expect(server.scans).toBe(0);
        const again = scanWaste("bar", [page]);
        expect(await waiting(again)).toBe(true);
        notNow();
        await again;
    });

    test("two pages at once share one sheet", async () => {
        const both = [scanRecipePage("bar", page), scanRecipePage("bar", page)];
        await settle();
        await allowIt("jess");
        expect((await Promise.all(both)).map((r) => r.ok)).toEqual([true, true]);
        expect(server.scans).toBe(2);
    });

    test("a small edit asks once, then stays quiet after Not now", async () => {
        const edit = readTypedRecipe("bar", "ajo", true);
        expect(await waiting(edit)).toBe(true);
        notNow();
        await edit;
        expect(await readTypedRecipe("bar", "cebolla", true)).toMatchObject({ ok: false, declined: true });
        expect(server.scans).toBe(0);
    });

    test("allowed on another device: no sheet", async () => {
        server.ok = "2026-12-29";
        expect((await scanWaste("bar", [page])).ok).toBe(true);
    });
});

describe("when it can't be saved or checked", () => {
    test("Allow that doesn't save: the scan keeps waiting", async () => {
        const scan = scanWaste("bar", [page]);
        await settle();
        server.broken = { code: "" };
        expect(await allowIt("jess")).not.toBeNull();
        expect(await waiting(scan)).toBe(true);
        expect(server.scans).toBe(0);
        notNow();
        await scan;
    });

    test("no signal, or ai-consent.sql not run: refused, not counted as a no", async () => {
        for (const code of ["", "PGRST205"]) {
            server.broken = { code };
            expect(await scanWaste("bar", [page])).toMatchObject({ ok: false, declined: false });
        }
        expect(server.scans).toBe(0);
    });
});

describe("turning it off", () => {
    test("in Settings: the next scan asks", async () => {
        server.ok = "2026-12-29";
        await allowScan("jess");
        expect(await stopAiScanning("jess")).toBeNull();
        expect(server.ok).toBeNull();
        const scan = scanWaste("bar", [page]);
        expect(await waiting(scan)).toBe(true);
        notNow();
        await scan;
    });

    test("on another device: the server refuses, and this one asks again", async () => {
        server.ok = "2026-12-29";
        await allowScan("jess");
        server.ok = null;
        const scan = scanWaste("bar", [page]);
        expect(await waiting(scan)).toBe(true);
        expect(server.scans).toBe(0);
        await allowIt("jess");
        expect((await scan).ok).toBe(true);
        expect(server.scans).toBe(1);
    });

    test("signing out: the open sheet closes, nothing is sent, and the next person is asked", async () => {
        const scan = scanWaste("bar", [page]);
        await settle();
        forgetAiConsent();
        expect((await scan).ok).toBe(false);
        server.ok = "2026-12-29";
        await allowScan("jess");
        forgetAiConsent();
        Object.assign(server, { ok: null, user: "marco" });
        const next = scanWaste("bar", [page]);
        expect(await waiting(next)).toBe(true);
        expect(server.scans).toBe(0);
        notNow();
        await next;
    });
});
