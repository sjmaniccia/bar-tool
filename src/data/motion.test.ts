// ===== motion.test.ts =====
// The stylesheet's times, read as milliseconds, and which way a page change goes.

import { describe, expect, it } from "vitest";
import { milliseconds, pageMove } from "./motion";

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

describe("which way a page goes", () => {
    it("in when it's deeper, out when it's back up", () => {
        expect(pageMove("/", "/hub/recipes")).toBe("in");
        expect(pageMove("/hub/recipes", "/recipes")).toBe("in");
        expect(pageMove("/recipes", "/recipes/abc")).toBe("in");
        expect(pageMove("/menus/abc", "/menus")).toBe("out");
        expect(pageMove("/training", "/")).toBe("out");
        expect(pageMove("/account/profile", "/account")).toBe("out");
    });

    it("across between tabs, and between two of the same kind", () => {
        expect(pageMove("/tonight", "/hub/recipes")).toBe("across");
        expect(pageMove("/recipes", "/menus")).toBe("across");
        expect(pageMove("/recipes/a", "/recipes/b")).toBe("across");
    });
});
