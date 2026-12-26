// ===== access.test.ts =====
// Which pages staff can open

import { describe, expect, test } from "vitest";
import { canOpen } from "./access";

describe("pages staff can open", () => {
    test("the team, and one person on it", () => {
        expect(canOpen("/team", "staff")).toBe(true);
        expect(canOpen("/team/u3", "staff")).toBe(true);
    });
    test("not costs, ordering or anything deeper", () => {
        for (const path of ["/dashboard", "/orders", "/products", "/sales", "/team/u3/more"]) expect(canOpen(path, "staff")).toBe(false);
    });
    test("managers and owners open everything", () => {
        expect(canOpen("/orders", "manager")).toBe(true);
        expect(canOpen("/sales", "owner")).toBe(true);
    });
});
