// ===== storage.test.ts =====
// The demo keeps everything in this browser, so a save that didn't fit has to be noticed.

import { afterEach, expect, test, vi } from "vitest";
import { commit, couldNotSave } from "./storage";

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("the demo notices when a save doesn't fit, and when there's room again", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    let full = true;
    vi.stubGlobal("localStorage", { setItem: () => { if (full) throw new Error("QuotaExceededError"); } });
    commit();
    expect(couldNotSave()).toBe(true);
    full = false;
    commit();
    expect(couldNotSave()).toBe(false);
});
