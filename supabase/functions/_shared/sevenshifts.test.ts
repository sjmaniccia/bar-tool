// ===== sevenshifts.test.ts =====
// Checks the business-day window and turning 7shifts shifts into tonight's crew.

import { describe, expect, test } from "vitest";
import { businessWindow, crewOf, offsetMinutes } from "./sevenshifts";

describe("7shifts", () => {
    test("a business day is 5am to 5am in the place's own time", () => {
        expect(offsetMinutes("America/New_York", new Date("2026-11-29T12:00:00Z"))).toBe(-300);
        expect(businessWindow("2026-11-29", "America/New_York")).toEqual({ from: "2026-11-29T10:00:00.000Z", to: "2026-11-30T10:00:00.000Z" });
        // The night the clocks change: still 5am to 5am local
        expect(businessWindow("2026-11-01", "America/New_York")).toEqual({ from: "2026-11-01T10:00:00.000Z", to: "2026-11-02T10:00:00.000Z" });
        expect(businessWindow("2026-03-08", "America/New_York")).toEqual({ from: "2026-03-08T09:00:00.000Z", to: "2026-03-09T09:00:00.000Z" });
        expect(businessWindow("2026-07-04", "America/Los_Angeles").from).toBe("2026-07-04T12:00:00.000Z");
    });

    test("crew: published, assigned shifts, earliest first, first name and last initial", () => {
        const people = [
            { id: 1, first_name: "Jess", last_name: "Moreno", email: "Jess@Bar.com" },
            { id: 2, first_name: "Dani", last_name: "", email: null },
            { id: 3, first_name: "Sam", last_name: "Lee" }
        ];
        const roles = [{ id: 10, name: "Bartender" }];
        const shifts = [
            { id: 1, user_id: 1, role_id: 10, start: "2026-11-29T22:00:00Z", end: "2026-11-30T07:00:00Z", close: true },
            { id: 2, user_id: 2, role_id: null, start: "2026-11-29T20:00:00Z", end: "2026-11-30T02:00:00Z" },
            { id: 3, user_id: 3, role_id: 10, start: "2026-11-29T19:00:00Z", end: "2026-11-30T01:00:00Z", draft: true },
            { id: 4, user_id: 0, role_id: 10, start: "2026-11-29T19:00:00Z", end: "2026-11-30T01:00:00Z", open: true }
        ];
        const crew = crewOf(shifts, people, roles);
        expect(crew.map((c) => c.name)).toEqual(["Dani", "Jess M."]);
        expect(crew[1]).toMatchObject({ role: "Bartender", email: "jess@bar.com", close: true });
        expect(crew[0].role).toBe("");
    });
});
