import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { findById } from "./utils";
import { searchMatch, staffCanSee, visibleMenus, visibleRecipes } from "./visibility";

beforeEach(() => {
    Object.assign(db, sampleData());
});

const recipe = (id: string) => findById(db.recipes, id)!;

describe("searching recipes", () => {
    test("by name", () => {
        expect(searchMatch(db, recipe("r-daiquiri"), "daiq")).toBe("");
        expect(searchMatch(db, recipe("r-lager"), "daiq")).toBeNull();
    });

    test("by what's in it, and says which ingredient matched", () => {
        expect(searchMatch(db, recipe("r-daiquiri"), "rum")).toBe("White rum");
        expect(searchMatch(db, recipe("r-lager"), "rum")).toBeNull();
    });

    test("every word has to fit the name or an ingredient", () => {
        expect(searchMatch(db, recipe("r-daiquiri"), "daiquiri rum")).toBe("White rum");
        expect(searchMatch(db, recipe("r-daiquiri"), "rum tequila")).toBeNull();
    });

    test("an empty search matches everything", () => {
        expect(searchMatch(db, recipe("r-lager"), "  ")).toBe("");
    });
});

describe("who sees what", () => {
    test("archived recipes are off everyone's list unless asked for", () => {
        recipe("r-lager").archived = true;
        expect(visibleRecipes(db, false).map((r) => r.id)).not.toContain("r-lager");
        expect(visibleRecipes(db, false, true).map((r) => r.id)).toContain("r-lager");
    });

    test("staff don't see managers-only or archived recipes, even when asked", () => {
        recipe("r-daiquiri").staffCanSee = false;
        recipe("r-lager").archived = true;
        const seen = visibleRecipes(db, true, true).map((r) => r.id);
        expect(seen).not.toContain("r-daiquiri");
        expect(seen).not.toContain("r-lager");
        expect(seen).toContain("r-margarita");
        expect(visibleRecipes(db, false).map((r) => r.id)).toContain("r-daiquiri");     // managers still do
    });

    test("old recipes without the switch are shared with staff", () => {
        expect(staffCanSee(recipe("r-margarita"))).toBe(true);
    });

    test("archived menus are off the list", () => {
        db.menus[0].archived = true;
        expect(visibleMenus(db, false).map((m) => m.id)).not.toContain(db.menus[0].id);
        expect(visibleMenus(db, false, true).map((m) => m.id)).toContain(db.menus[0].id);
        // managers only: still on their list, not on staff's
        Object.assign(db.menus[0], { archived: false, staffCanSee: false });
        expect(visibleMenus(db, false).map((m) => m.id)).toContain(db.menus[0].id);
        expect(visibleMenus(db, true).map((m) => m.id)).not.toContain(db.menus[0].id);
    });
});
