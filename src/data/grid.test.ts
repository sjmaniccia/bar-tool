// ===== grid.test.ts =====
// The grid has to be right or not there at all. So this checks:
//     1. every classic, box by box, against grids read and approved by hand
//     2. recipes written to fool it, which all have to fall back to the list
//     3. a few thousand made-up drinks where the right answer is known
//     4. every spot in the drawn table is covered exactly once

import { afterEach, describe, expect, it } from "vitest";
import { CLASSICS } from "./classics";
import { gridGaps, gridSteps, readGrid, recipeGrid, type Grid } from "./grid";
import { sampleData } from "./sampleData";
import { setLanguage } from "../language";

const lines = (names: string[]) => names.map((n) => {
    const [name, note] = n.split(" | ");
    return { id: name, name, note };
});

// A grid in short: "Scotch+Lemon: Shake/Strain > all: Float"
function short(names: string[], directions: string): string {
    const result = readGrid(lines(names), directions);
    if (!result.ok) return "list";
    const { rows, boxes, steps, before } = result.grid;
    const top = before.length ? "{" + before.map((s) => steps[s]).join("/") + "} " : "";
    return top + boxes.map((b) => (b.to - b.from + 1 === rows.length ? "all" : rows.slice(b.from, b.to + 1).join("+")) + ": " + b.steps.map((s) => steps[s]).join("/")).join(" > ");
}

function checkTable(grid: Grid) {
    const gaps = gridGaps(grid);
    for (let row = 0; row < grid.rows.length; row++) {
        for (let column = 1; column <= grid.columns; column++) {
            const boxes = grid.boxes.filter((b) => b.from <= row && b.to >= row && b.column === column).length;
            const blanks = gaps.filter((g) => g.from <= row && g.to >= row && g.column <= column && g.column + g.span > column).length;
            expect(boxes + blanks).toBe(1);
        }
    }
    // Every step is shown once, in the order it was written
    expect([...grid.before, ...grid.boxes.flatMap((b) => b.steps)].sort((a, b) => a - b)).toEqual(grid.steps.map((_, i) => i));
}

describe("the classics", () => {
    it("sorts each one the way it was checked by hand", () => {
        expect(Object.fromEntries(CLASSICS.map((c) => [c.name, short(c.build.map((b) => b[2]), c.directions)]))).toMatchSnapshot();
    });

    it("draws each one with no holes or overlaps", () => {
        for (const c of CLASSICS) {
            const result = readGrid(lines(c.build.map((b) => b[2])), c.directions);
            if (result.ok) checkTable(result.grid);
        }
    });
});

describe("splitting into steps", () => {
    it("starts a new step at a verb, not at every comma", () => {
        expect(gridSteps("Shake gin, lemon and syrup with ice. Strain over fresh ice and top with soda.")).toEqual(["Shake gin, lemon and syrup with ice", "Strain over fresh ice", "top with soda"]);
        expect(gridSteps("1. Stir with ice\n2. Strain")).toEqual(["Stir with ice", "Strain"]);
    });
});

describe("ways people really write them", () => {
    const sour = ["Gin", "Lemon juice", "Simple syrup", "Club soda"];
    const right: [string[], string, string][] = [
        [sour, "Shake all ingredients except the soda with ice, strain, top with soda", "Gin+Lemon juice+Simple syrup: Shake all ingredients except the soda with ice/strain > all: top with soda"],
        [sour, "Shake first with ice.", "list"],
        [sour, "Add gin, lemon juice and simple syrup to a shaker. Shake for 10-15 seconds. Fine strain into a collins glass. Top with club soda.", "Gin+Lemon juice+Simple syrup: Add gin, lemon juice and simple syrup to a shaker/Shake for 10-15 seconds/Fine strain into a collins glass > all: Top with club soda"],
        [["Kahlua", "Baileys", "Grand Marnier"], "Layer Kahlua, Baileys, then Grand Marnier", "all: Layer Kahlua, Baileys, then Grand Marnier"],
        [["Dark rum", "White rum", "Lime juice"], "Shake white rum and lime with ice. Strain. Float the dark rum.", "White rum+Lime juice: Shake white rum and lime with ice/Strain > all: Float the dark rum"]
    ];
    it.each(right)("%j %s", (names, directions, want) => expect(short(names, directions)).toBe(want));
});

describe("falls back to the list instead of guessing", () => {
    const fool: [string, string[], string][] = [
        ["soda isn't in the ingredients", ["Gin", "Lemon juice"], "Shake with ice. Strain. Top with soda."],
        ["fizz would be in the shaker", ["Gin", "Lemon juice", "Club soda"], "Shake with ice. Strain."],
        ["fizz named into the shaker", ["Gin", "Lemon juice", "Prosecco"], "Add gin, lemon and prosecco. Shake with ice."],
        ["doesn't say what goes on top", ["Gin", "Lemon juice", "Pineapple juice"], "Shake with ice. Strain and top."],
        ["doesn't say what's floated", ["Rum", "Lime juice", "Red wine"], "Shake with ice. Strain. Float on top."],
        ["the note says it's a float", ["Rum", "Lime juice", "Dark rum | float"], "Shake with ice. Strain."],
        ["the note says it's a rinse", ["Gin", "Dry vermouth", "Absinthe | rinse"], "Stir with ice. Strain."],
        ["two rums", ["White rum", "Dark rum", "Lime juice"], "Shake rum and lime with ice. Strain. Float the dark rum."],
        ["two syrups", ["Bourbon", "Honey syrup", "Maple syrup"], "Stir bourbon with ice. Add syrup."],
        ["the same thing goes in twice", ["Rum", "Lime juice"], "Shake rum and lime with ice. Strain. Float the rum."],
        ["half now, half later", ["Rum", "Lime juice", "Club soda"], "Add half the soda, rum and lime. Stir. Add the rest of the soda."],
        ["an ingredient is never used", ["Gin", "Lemon juice", "Simple syrup"], "Shake gin and lemon with ice. Strain."],
        ["water isn't tonic water", ["Gin", "Tonic water"], "Add gin. Add water."],
        ["cream isn't coconut cream", ["Rum", "Coconut cream"], "Shake rum with ice. Float the cream."],
        ["lime to muddle isn't lime juice", ["Cachaca", "Lime juice", "Sugar"], "Muddle the lime with sugar. Add cachaca."],
        ["orange isn't orange bitters", ["Bourbon", "Orange bitters"], "Stir bourbon with ice. Add orange."],
        ["ginger isn't ginger beer", ["Vodka", "Ginger beer"], "Add vodka. Add ginger."],
        ["a brand it can't match", ["Tanqueray", "Lemon juice"], "Shake the gin and lemon with ice."],
        ["don't", ["Gin", "Lemon juice", "Club soda"], "Don't add the soda. Shake with ice."],
        ["without", ["Gin", "Lemon juice", "Club soda"], "Shake without the soda. Strain. Top with soda."],
        ["or", ["Gin", "Lemon juice", "Club soda"], "Shake gin and lemon or stir. Top with soda."],
        ["if", ["Gin", "Lemon juice", "Egg white"], "Shake gin and lemon. Add egg white if they want it."],
        ["amounts in the steps", ["Rum", "Lime juice"], "Shake 1 oz rum and lime with ice."],
        ["two parts made apart", ["Gin", "Lemon juice", "Cucumber"], "Shake gin with ice. Blend the cucumber and lemon."],
        ["a garnish that's listed but never placed", ["Gin", "Dry vermouth", "Olives"], "Stir with ice. Strain. Garnish with olives."],
        ["salt that could be the rim or the drink", ["Tequila", "Lime juice", "Salt"], "Shake with ice. Strain into a salt-rimmed glass."],
        ["nothing written", ["Gin", "Lemon juice"], ""],
        ["cooking", ["Butter", "Sugar", "Eggs"], "Melt the butter. Mix in the sugar. Bake 30 minutes."],
        ["Spanish", ["Tequila", "Lime juice"], "Agita con hielo. Cuela."]
    ];
    it.each(fool)("%s", (_, names, directions) => expect(short(names, directions)).toBe("list"));
});

// Build drinks with a known answer: some ingredients shaken, some topped, sometimes a rinse or a muddle
//     the grid has to match exactly, or not be there
describe("made-up drinks with a known answer", () => {
    const BASE = ["Gin", "Bourbon", "Blanco tequila", "White rum", "Campari", "Lime juice", "Lemon juice", "Honey syrup", "Simple syrup", "Aperol", "Egg white", "Orange liqueur", "Angostura bitters", "Pineapple juice"];
    const TOPS = ["Club soda", "Ginger beer", "Prosecco", "Tonic water", "Red wine", "Islay Scotch"];
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const some = (from: string[], n: number) => {
        const left = [...from];
        return Array.from({ length: n }, () => left.splice(pick(left.length), 1)[0]);
    };
    const said = (names: string[]) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];

    it("is never wrong, and nearly always there", () => {
        let shown = 0;
        const total = 3000;
        for (let n = 0; n < total; n++) {
            const base = some(BASE, 2 + pick(4)), tops = some(TOPS, pick(3)), rinse = pick(5) === 0, named = pick(2) === 0;
            const listed = [...base, ...tops, ...(rinse ? ["Absinthe"] : [])];
            const order = some(listed, listed.length);           // the ingredients can be listed in any order
            const steps = [
                ...(rinse ? ["Rinse the glass with absinthe"] : []),
                (pick(2) ? "Shake " : "Stir ") + (named ? said(base).toLowerCase() + " with ice" : "with ice"),
                "Strain into the glass",
                ...tops.map((top) => "Top with " + top.toLowerCase())
            ];
            const result = readGrid(lines(order), steps.join(". ") + ".");
            if (!result.ok) continue;
            shown++;
            checkTable(result.grid);
            // Each step, with exactly the ingredients that should be in it
            const sets: string[][] = [];
            if (rinse) sets.push(["Absinthe"]);
            sets.push(base);
            let glass = rinse ? ["Absinthe", ...base] : base;
            sets.push(glass);
            for (const top of tops) sets.push(glass = [...glass, top]);
            steps.forEach((_, s) => {
                const box = result.grid.boxes.find((b) => b.steps.includes(s))!;
                expect([...result.grid.rows.slice(box.from, box.to + 1)].sort()).toEqual([...sets[s]].sort());
            });
        }
        expect(shown / total).toBeGreaterThan(0.95);
    }, 30_000);          // a slow computer needs longer than the usual 5 seconds
});

describe("which recipes get one", () => {
    afterEach(() => setLanguage("en"));
    const data = sampleData();
    const drink = data.recipes.find((r) => r.type === "Cocktail" && recipeGrid(r, data) !== null)!;

    it("drinks do, and every ingredient is in it once", () => {
        const ids = data.recipeLines.filter((l) => l.recipeId === drink.id).map((l) => l.id);
        expect([...recipeGrid(drink, data)!.rows].sort()).toEqual([...ids].sort());
    });

    it("food doesn't, even when it reads like a drink", () => {
        expect(recipeGrid({ ...drink, type: "Dish" }, data)).toBeNull();
    });

    it("not when an ingredient is missing", () => {
        expect(recipeGrid(drink, { ...data, ingredients: [] })).toBeNull();
    });

    it("not over a cook's own Spanish directions, but their English coworker still gets it", () => {
        const typed = { ...drink, spanish: { [drink.directions.trim()]: "Agita con hielo." } };
        expect(recipeGrid(typed, data)).not.toBeNull();
        setLanguage("es");
        expect(recipeGrid(typed, data)).toBeNull();
        expect(recipeGrid(drink, data)).not.toBeNull();
    });
});
