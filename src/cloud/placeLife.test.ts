import { beforeEach, expect, test, vi } from "vitest";

// A pretend server: what each call answers, and the order they came in
const server = vi.hoisted(() => ({
    calls: [] as string[],
    paid: true,
    stop: { data: { stopped: true }, error: null } as { data: unknown; error: unknown },
    resume: { data: { resumed: true }, error: null } as { data: unknown; error: unknown },
    deleteError: null as { message: string } | null
}));
vi.mock("./client", () => ({
    supabase: {
        rpc: async (name: string) => {
            if (name === "my_plan") return { data: [{ has_billing: server.paid }], error: null };
            server.calls.push(name);
            if (name === "delete_place") return { data: null, error: server.deleteError };
            return { data: [{ bar_id: "p1", bar_name: "Shady's" }], error: null };
        },
        functions: {
            invoke: async (name: string, { body }: { body: { action?: "stop" | "resume" } }) => {
                server.calls.push(name + (body.action ? " " + body.action : ""));
                return body.action ? server[body.action] : { data: { emailed: true }, error: null };
            }
        }
    }
}));
const gone = vi.hoisted(() => vi.fn());
vi.mock("./session", () => ({ goneFrom: gone, refreshPlaces: async () => {}, switchPlace: async () => {} }));

import { deletePlace, restorePlace } from "./placeLife";

beforeEach(() => {
    Object.assign(server, { calls: [], paid: true, stop: { data: { stopped: true }, error: null }, resume: { data: { resumed: true }, error: null }, deleteError: null });
    gone.mockClear();
});

test("payments stop before the location is deleted, and it says so", async () => {
    expect(await deletePlace("p1", "Shady's")).toEqual({ emailed: true });
    expect(server.calls).toEqual(["billing stop", "delete_place", "place-deleted"]);
    expect(gone.mock.calls[0][1]).toContain("You won't be charged again.");
});

test("IF payments can't be stopped, nothing is deleted", async () => {
    server.stop = { data: null, error: new Error("down") };
    expect(await deletePlace("p1", "Shady's")).toMatch(/nothing was deleted/);
    expect(server.calls).toEqual(["billing stop"]);
    expect(gone).not.toHaveBeenCalled();
});

test("IF the delete is refused, the plan goes back on", async () => {
    server.deleteError = { message: "Only an owner can delete this place." };
    expect(await deletePlace("p1", "Shady's")).toBe("Only an owner can delete this place.");
    expect(server.calls).toEqual(["billing stop", "delete_place", "billing resume"]);
});

test("a free location never waits on billing", async () => {
    server.paid = false;
    server.stop = { data: null, error: new Error("down") };
    await deletePlace("p1", "Shady's");
    expect(server.calls).toEqual(["delete_place", "place-deleted"]);
    expect(gone.mock.calls[0][1]).not.toContain("charged");
});

test("restoring brings Pro back; if that fails, the location is still restored", async () => {
    expect(await restorePlace({ id: "p1" })).toEqual({ name: "Shady's", pro: true });
    expect(server.calls).toEqual(["restore_place", "billing resume"]);
    server.resume = { data: null, error: new Error("down") };
    expect(await restorePlace({ code: "abc" })).toEqual({ name: "Shady's", pro: false });
});
