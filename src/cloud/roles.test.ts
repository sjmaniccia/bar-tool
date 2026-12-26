// ===== roles.test.ts =====
// Who can change or remove whom on the Team page (the same rules as supabase/gm.sql).

import { describe, expect, test } from "vitest";
import { levelChoices, mayOpenPerson, mayRemove, type Level } from "./roles";

const ALL: Level[] = ["owner", "gm", "manager", "staff"];
const other = { me: false, book: false };

describe("opening someone's page", () => {
    test("owners and the GM open anyone's", () => {
        expect(ALL.filter((mine) => mayOpenPerson(mine, false))).toEqual(["owner", "gm"]);
    });
    test("everyone opens their own", () => {
        expect(ALL.filter((mine) => mayOpenPerson(mine, true))).toEqual(ALL);
    });
});

describe("changing someone's role", () => {
    test("an owner can move anyone to anything, themselves included", () => {
        for (const theirs of ALL) expect(levelChoices("owner", theirs, other)).toEqual(ALL);
        expect(levelChoices("owner", "owner", { me: true, book: false })).toEqual(ALL);
    });
    test("the GM only moves managers and staff, and can't make another GM", () => {
        expect(levelChoices("gm", "manager", other)).toEqual(["manager", "staff"]);
        expect(levelChoices("gm", "staff", other)).toEqual(["manager", "staff"]);
        expect(levelChoices("gm", "gm", other)).toEqual([]);
        expect(levelChoices("gm", "owner", other)).toEqual([]);
        expect(levelChoices("gm", "gm", { me: true, book: false })).toEqual([]);
    });
    test("managers and staff can only look", () => {
        for (const mine of ["manager", "staff"] as Level[]) {
            for (const theirs of ALL) expect(levelChoices(mine, theirs, other)).toEqual([]);
        }
    });
    test("a recipe book has two levels, and only its owner picks", () => {
        expect(levelChoices("owner", "manager", { me: false, book: true })).toEqual(["owner", "manager"]);
        expect(levelChoices("manager", "manager", { me: false, book: true })).toEqual([]);
    });
});

describe("removing someone", () => {
    const removable = (mine: Level, book = false) => ALL.filter((theirs) => mayRemove(mine, theirs, book));
    test("each level removes the ones below it, and owners anyone", () => {
        expect(removable("owner")).toEqual(ALL);
        expect(removable("gm")).toEqual(["manager", "staff"]);
        expect(removable("manager")).toEqual(["staff"]);
        expect(removable("staff")).toEqual([]);
    });
    test("in a recipe book, only the owner", () => {
        expect(removable("owner", true)).toEqual(ALL);
        expect(removable("manager", true)).toEqual([]);
    });
});
