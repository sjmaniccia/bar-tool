// ===== practice.test.ts =====
// Checks training that remembers: boxes, what's due, spec changes, sign-offs, build it.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { setMe } from "./me";
import { cardsFor } from "./training";
import {
    cardOf, drinkFamily, partsOf, recallMissed, spotQuestion, twinOf, shouldSpot, hearSpec, isLearned, mostMissed, needsRelearn, practiceLabel, practiceQueue,
    progressOn, readyForSignOff, recentChanges, recordResult, signOff, signOffOf, specChanges, specKey, stampSpecs
} from "./practice";
import { findById } from "./utils";

const JESS = "u-jess";
const DANI = "u-dani";

// A fixed "random" so questions come out the same every run
function seeded(seed = 7) {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

beforeEach(() => {
    Object.assign(db, sampleData());
    setMe(JESS);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 16, 0));    // Sun Nov 29, 4pm
});
afterEach(() => vi.useRealTimers());

const daiquiri = () => findById(db.recipes, "r-daiquiri")!;
const limeLine = () => db.recipeLines.find((l) => l.recipeId === "r-daiquiri" && db.ingredients.find((i) => i.id === l.ingredientId)?.name.match(/lime/i))!;

describe("boxes", () => {
    test("right moves a drink up and further out; wrong brings it back today", () => {
        recordResult("r-daiquiri", true);
        expect(cardOf("r-daiquiri")).toMatchObject({ box: 1, due: "2026-11-30", right: 1 });
        expect(isLearned(cardOf("r-daiquiri"), daiquiri())).toBe(true);
        vi.setSystemTime(new Date(2026, 10, 30, 16, 0));
        recordResult("r-daiquiri", true);
        expect(cardOf("r-daiquiri")).toMatchObject({ box: 2, due: "2026-12-03" });
        recordResult("r-daiquiri", false, "glass");
        expect(cardOf("r-daiquiri")).toMatchObject({ box: 0, due: "2026-11-30", wrong: 1, missed: "glass" });
    });

    test("each person has their own cards", () => {
        recordResult("r-daiquiri", true);
        setMe(DANI);
        expect(cardOf("r-daiquiri")).toBeNull();
        expect(progressOn(["r-daiquiri"], JESS).learned).toBe(1);
        expect(progressOn(["r-daiquiri"], DANI).learned).toBe(0);
    });
});

describe("what to practice", () => {
    test("changed specs first, then what's due, then up to 3 new", () => {
        stampSpecs();
        const cards = cardsFor(null).filter((c) => c.lines.length > 0);
        expect(cards.length).toBeGreaterThanOrEqual(2);
        // Never practiced: new ones, at most 3
        expect(practiceQueue(cards, JESS, db, seeded())).toHaveLength(Math.min(3, cards.length));
        // Learn the Daiquiri, then the lime changes
        recordResult("r-daiquiri", true);
        limeLine().amount += 0.25;
        stampSpecs();
        const next = practiceQueue(cards, JESS, db, seeded());
        expect(next[0].id).toBe("r-daiquiri");
        expect(needsRelearn(cardOf("r-daiquiri"), daiquiri())).toBe(true);
        expect(isLearned(cardOf("r-daiquiri"), daiquiri())).toBe(false);
    });

    test("the label says how long it takes", () => {
        expect(practiceLabel(4)).toBe("Practice 4 drinks · 1 min");
        expect(practiceLabel(8)).toBe("Practice 8 drinks · 3 min");
        expect(practiceLabel(1)).toBe("Practice 1 drink · 1 min");
    });
});

describe("spec changes", () => {
    test("say what changed, in a few words", () => {
        stampSpecs();
        const before = daiquiri().specStamp!.key;
        limeLine().amount += 0.25;
        daiquiri().glass = "Rocks";
        expect(stampSpecs()).toBe(true);
        const stamp = daiquiri().specStamp!;
        expect(stamp.previous).toBe(before);
        const changes = specChanges(stamp.previous, stamp.key);
        expect(changes.some((c) => /lime/i.test(c) && c.includes("→"))).toBe(true);
        expect(changes).toContain("Glass: Coupe → Rocks");
        expect(recentChanges(["r-daiquiri", "r-margarita"]).map((r) => r.id)).toEqual(["r-daiquiri"]);
        // Two weeks later it's no longer "recent"
        vi.setSystemTime(new Date(2026, 11, 20, 16, 0));
        expect(recentChanges(["r-daiquiri"])).toEqual([]);
    });

    test("a price change isn't a spec change", () => {
        stampSpecs();
        const key = specKey("r-daiquiri");
        daiquiri().menuPrice = 14;
        expect(specKey("r-daiquiri")).toBe(key);
        expect(stampSpecs()).toBe(false);
    });

    test("Heard! catches them up on the new spec, and it comes up today", () => {
        stampSpecs();
        recordResult("r-daiquiri", true);
        limeLine().amount += 0.25;
        stampSpecs();
        hearSpec("r-daiquiri");
        expect(needsRelearn(cardOf("r-daiquiri"), daiquiri())).toBe(false);
        expect(cardOf("r-daiquiri")!.due).toBe("2026-11-29");
        // heard isn't learned: practicing it right is
        expect(isLearned(cardOf("r-daiquiri"), daiquiri())).toBe(false);
        recordResult("r-daiquiri", true);
        expect(isLearned(cardOf("r-daiquiri"), daiquiri())).toBe(true);
    });
});

describe("sign-offs", () => {
    test("ready once every drink is learned; a manager signs off once", () => {
        const ids = ["r-daiquiri", "r-margarita"];
        recordResult("r-daiquiri", true);
        expect(readyForSignOff(JESS, "m-1", ids)).toBe(false);
        recordResult("r-margarita", true);
        expect(readyForSignOff(JESS, "m-1", ids)).toBe(true);
        setMe("u-manager");
        signOff(JESS, "m-1");
        signOff(JESS, "m-1");
        expect(db.signOffs).toHaveLength(1);
        expect(signOffOf(JESS, "m-1")!.by).toBe("u-manager");
        expect(readyForSignOff(JESS, "m-1", ids)).toBe(false);
    });

    test("most missed adds up the team's misses", () => {
        recordResult("r-daiquiri", false, "Lime juice amount");
        setMe(DANI);
        recordResult("r-daiquiri", false, "glass");
        recordResult("r-margarita", false, "garnish");
        const missed = mostMissed(["r-daiquiri", "r-margarita"]);
        expect(missed[0]).toMatchObject({ misses: 2 });
        expect(missed[0].recipe.id).toBe("r-daiquiri");
    });
});

describe("recall", () => {
    test("graded part by part; what was missed is named", () => {
        const card = cardsFor(null).find((c) => c.id === "r-daiquiri")!;
        expect(partsOf(card)).toEqual(["ingredients", "amounts", "glass", "garnish"]);
        expect(recallMissed(card, { ingredients: true, amounts: true, glass: true, garnish: true })).toBe("");
        expect(recallMissed(card, { ingredients: true, amounts: false, glass: true, garnish: false })).toBe("amounts, garnish");
    });
});

describe("families", () => {
    test("a daiquiri is a sour, with its ratio", () => {
        const card = cardsFor(null).find((c) => c.id === "r-daiquiri")!;
        const family = drinkFamily(card)!;
        expect(family.name).toBe("The sour");
        expect(family.pattern).toMatch(/^spirit 2 · citrus 1 · sweet 3\/4$/);
    });
});

describe("spot the mistake", () => {
    test("near-twins are found; exactly one line is changed, with the fix", () => {
        const cards = cardsFor(null).filter((c) => c.lines.length > 0);
        const daiquiri = cards.find((c) => c.id === "r-daiquiri")!;
        expect(twinOf(daiquiri, cards)?.id).toBe("r-margarita");     // both sours with lime and syrup
        for (let seed = 1; seed < 30; seed++) {
            const q = spotQuestion(daiquiri, cards, seeded(seed));
            const right = [...daiquiri.lines.map((l) => l.amount + " " + l.name), [daiquiri.glass, daiquiri.garnish].filter(Boolean).join(" · ")];
            const differ = q.rows.filter((r, i) => r !== right[i]).length;
            expect(differ).toBe(1);
            expect(q.rows[q.wrong]).not.toBe(right[q.wrong]);
            expect(q.fix).not.toBe("");
        }
    });

    test("only for drinks they already know", () => {
        const cards = cardsFor(null).filter((c) => c.lines.length > 0);
        const daiquiri = cards.find((c) => c.id === "r-daiquiri")!;
        expect(shouldSpot(daiquiri, cards)).toBe(false);
        recordResult("r-daiquiri", true);
        expect(shouldSpot(daiquiri, cards)).toBe(true);
    });
});
