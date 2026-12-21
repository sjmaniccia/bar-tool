// ===== push.test.ts =====
// A price alert or pre-shift note goes out once the change has reached the server,
// however long that takes (a weak signal, the walk-in cooler), and only once.

import { beforeEach, describe, expect, test, vi } from "vitest";

const invoke = vi.fn(async () => ({ data: null, error: null }));
vi.mock("./client", () => ({ supabase: { functions: { invoke } } }));

const { allSent, nudgeAlerts } = await import("./push");

beforeEach(() => invoke.mockClear());

describe("sending alerts after syncing", () => {
    test("nothing goes out until everything has reached the server", () => {
        nudgeAlerts("bar-1");
        expect(invoke).not.toHaveBeenCalled();
        allSent("bar-1");
        expect(invoke).toHaveBeenCalledTimes(1);
        expect(invoke).toHaveBeenCalledWith("push-alerts", { body: { barId: "bar-1" } });
    });

    test("only once, and only for the location that asked", () => {
        nudgeAlerts("bar-1");
        allSent("bar-2");
        expect(invoke).not.toHaveBeenCalled();
        allSent("bar-1");
        allSent("bar-1");
        expect(invoke).toHaveBeenCalledTimes(1);
    });

    test("syncing with nothing asked for sends nothing", () => {
        allSent("bar-1");
        expect(invoke).not.toHaveBeenCalled();
    });
});
