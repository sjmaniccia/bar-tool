// ===== upFrom.test.ts =====
import { describe, expect, test } from "vitest";
import { upFrom } from "./upFrom";

const manager = { staff: false, book: false };
const staff = { staff: true, book: false };
const book = { staff: false, book: true };

describe("the arrow at the top of a list", () => {
    test("goes to the section's tiles", () => {
        expect(upFrom("/orders", manager)?.to).toBe("/hub/stock");
        expect(upFrom("/menus", manager)?.to).toBe("/hub/recipes");
        expect(upFrom("/sales", manager)?.to).toBe("/hub/numbers");
    });
    test("one thing on a list has its own arrow", () => {
        expect(upFrom("/orders/o1", manager)).toBeNull();
        expect(upFrom("/team", manager)).toBeNull();
    });
    test("staff never get sent to a page they can't open", () => {
        expect(upFrom("/prep", staff)?.to).toBe("/hub/recipes");
        expect(upFrom("/training", staff)).toBeNull();
        expect(upFrom("/waste", staff)?.to).toBe("/");
    });
    test("a recipe book has no tiles: back to Home", () => {
        expect(upFrom("/recipes", book)).toBeNull();
        expect(upFrom("/menus", book)?.to).toBe("/");
    });
});
