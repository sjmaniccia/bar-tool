// ===== squareReturn.test.ts =====
// Back from Square: the code is kept through sign-in, used once, and not after it's too old.

import { afterEach, beforeEach, expect, test, vi } from "vitest";

const finish = vi.hoisted(() => vi.fn());
const said = vi.hoisted(() => [] as string[]);
vi.mock("./pos", () => ({ finishSquare: finish }));
vi.mock("./session", () => ({ useSession: () => ({}) }));
vi.mock("../feedback", () => ({ toast: (words: string) => { said.push(words); } }));

import { catchSquareReturn, finishWaiting, onSquareFinished, readReturn, squareWaiting } from "./squareReturn";

let address = "";
beforeEach(() => {
    vi.useFakeTimers();
    const kept = new Map<string, string>([["agave.demo", "1"]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
    vi.stubGlobal("location", { pathname: "/", search: "", hash: "#/sales?square=finish&code=a%2Bb&state=xyz" });
    vi.stubGlobal("history", { replaceState: (_: unknown, __: string, to: string) => { address = to; } });
    finish.mockReset().mockResolvedValue({ barId: "bar" });
    said.length = 0;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("keeps the code, cleans the address and leaves the demo; finishes once", async () => {
    catchSquareReturn();
    expect(address).toBe("/#/sales");
    expect(localStorage.getItem("agave.demo")).toBeNull();
    expect(squareWaiting()).toBe(true);
    const heard: string[] = [];
    const stop = onSquareFinished((id) => heard.push(id));
    await finishWaiting();
    await finishWaiting();
    stop();
    expect(finish.mock.calls).toEqual([["a+b", "xyz"]]);
    expect(heard).toEqual(["bar"]);
    expect(said).toEqual(["Square is connected."]);
});

test("too old: nothing is sent", async () => {
    catchSquareReturn();
    vi.advanceTimersByTime(16 * 60000);
    expect(squareWaiting()).toBe(false);
    await finishWaiting();
    expect(finish).not.toHaveBeenCalled();
});

test("refused: says why", async () => {
    finish.mockResolvedValue({ error: "Square wasn't connected: only the person who tapped Connect Square can finish it." });
    catchSquareReturn();
    await finishWaiting();
    expect(said[0]).toMatch(/only the person/);
});

test("other addresses are left alone", () => {
    expect(readReturn("#/sales?square=declined")).toBeNull();
    expect(readReturn("#/sales")).toBeNull();
    expect(readReturn("#/sales?square=finish&code=a")).toBeNull();
});
