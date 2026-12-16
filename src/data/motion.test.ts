// ===== motion.test.ts =====
// The stylesheet's times, read as milliseconds.

import { describe, expect, it } from "vitest";
import { milliseconds } from "./motion";

describe("milliseconds", () => {
    it("reads both ways a stylesheet writes a time", () => {
        expect(milliseconds("160ms")).toBe(160);
        expect(milliseconds(" .16s")).toBe(160);
        expect(milliseconds("0.2s ")).toBe(200);
        expect(milliseconds("0ms")).toBe(0);
    });

    it("closes at once when there's no time to read", () => {
        expect(milliseconds("")).toBe(0);
        expect(milliseconds("fast")).toBe(0);
    });
});
