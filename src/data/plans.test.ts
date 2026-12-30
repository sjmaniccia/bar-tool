// ===== plans.test.ts =====
// The prices agree with each other, so the Upgrade page never promises the wrong amount.

import { expect, test } from "vitest";
import { PRICES, YEARLY_SAVES } from "./plans";

test("a year is twelve of the yearly price, and the saving is what's left over", () => {
    expect(PRICES.yearTotal).toBeCloseTo(PRICES.year * 12, 2);
    expect(PRICES.month * 12 - PRICES.yearTotal).toBeCloseTo(YEARLY_SAVES, 2);
    expect(YEARLY_SAVES).toBe(60);
});
