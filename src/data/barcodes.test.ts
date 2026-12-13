// ===== barcodes.test.ts =====
// A scanned barcode finds the right bottle, however the phone reads it.

import { beforeEach, describe, expect, test } from "vitest";
import { bottleWithBarcode, linkBarcode, plainBarcode } from "./barcodes";
import { sampleData } from "./sampleData";
import { db, replaceAll } from "./storage";

beforeEach(() => replaceAll(sampleData()));

describe("barcodes", () => {
    test("the 12 and 13 digit versions of a code are the same bottle", () => {
        expect(bottleWithBarcode(db, "850001234561")?.id).toBe("f-rum");
        expect(bottleWithBarcode(db, "0850001234561")?.id).toBe("f-rum");
    });

    test("an empty code never matches the bottles with no barcode", () => {
        expect(bottleWithBarcode(db, "")).toBeNull();
        expect(bottleWithBarcode(db, "000")).toBeNull();
    });

    test("printed labels with letters are left as they are", () => {
        expect(plainBarcode("00-AB 12")).toBe("00AB12");
    });

    test("linking a barcode makes the next scan find it", () => {
        expect(linkBarcode("f-tequila", "012345678905")).toBe(true);
        expect(bottleWithBarcode(db, "12345678905")?.id).toBe("f-tequila");
    });

    test("a barcode can't be moved off the bottle that has it", () => {
        expect(linkBarcode("f-tequila", "0850001234561")).toBe(false);
        expect(bottleWithBarcode(db, "850001234561")?.id).toBe("f-rum");
    });
});
