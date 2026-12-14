// ===== foodGrid.test.ts =====
// Claude's sorting is only used when it holds up, so this feeds it good answers and every kind of bad one.

import { describe, expect, it } from "vitest";
import { cantSort, checkSteps, lookTwice, looseEnds, moveLine, moveResult, stepsFrom, type SortedStep } from "./foodGrid";
import { gridGaps, recipeGrid, type GridLine } from "./grid";
import { duplicateRecipe, updateLine, updateRecipe } from "./actions";
import { db, replaceAll } from "./storage";
import { sampleData } from "./sampleData";

const line = (text: string): GridLine => {
    const [name, note] = text.split(" | ");
    return { id: text, name, note };
};
const step = (text: string, uses: number[] = [], takes: number[] = []): SortedStep => ({ text, uses, takes });

// The picture the idea came from
const BROWNIES = ["Unsalted butter", "Sugar", "Vanilla extract", "Espresso", "Eggs", "All-purpose flour", "Cocoa powder", "Baking soda", "Table salt"].map(line);
const BROWNIE_STEPS = "Butter and flour an 8x8 pan. Preheat oven to 350°F. Melt the butter. Mix in the sugar, vanilla and espresso. Mix in the eggs. Fold in the flour, cocoa, baking soda and salt. Bake 30 to 40 minutes.";
const brownies = () => [
    step("Butter and flour an 8x8 pan"), step("Preheat oven to 350°F"), step("Melt the butter", [1]),
    step("Mix in the sugar, vanilla and espresso", [2, 3, 4], [3]), step("Mix in the eggs", [5], [4]),
    step("Fold in the flour, cocoa, baking soda and salt", [6, 7, 8, 9], [5]), step("Bake 30 to 40 minutes", [], [6])
];

// Two things made apart, then put together
const TACOS = ["Cod", "Flour", "Beer", "Cabbage", "Lime juice", "Tortillas"].map(line);
const TACO_STEPS = "1. Whisk the flour and beer.\n2. Dip the cod and fry until golden.\n3. Toss the cabbage with lime.\n4. Pile the fish and slaw on the tortillas.";
const tacos = () => [
    step("Whisk the flour and beer", [2, 3]), step("Dip the cod", [1], [1]), step("fry until golden", [], [2]),
    step("Toss the cabbage with lime", [4, 5]), step("Pile the fish and slaw on the tortillas", [6], [3, 4])
];

function check(lines: GridLine[], directions: string, sorted: SortedStep[]) {
    return checkSteps(lines, directions, stepsFrom(sorted, lines));
}
const why = (lines: GridLine[], directions: string, sorted: SortedStep[]) => {
    const result = check(lines, directions, sorted);
    return result.ok ? "GRID" : result.why;
};

function checkTable(result: ReturnType<typeof check>) {
    if (!result.ok) throw new Error(result.why);
    const { grid } = result, gaps = gridGaps(grid);
    for (let row = 0; row < grid.rows.length; row++) for (let column = 1; column <= grid.columns; column++) {
        const boxes = grid.boxes.filter((b) => b.from <= row && b.to >= row && b.column === column).length;
        expect(boxes + gaps.filter((g) => g.from <= row && g.to >= row && g.column <= column && g.column + g.span > column).length).toBe(1);
    }
    return grid;
}

describe("a good answer", () => {
    it("draws the brownies like the picture", () => {
        const grid = checkTable(check(BROWNIES, BROWNIE_STEPS, brownies()));
        expect(grid.before).toEqual([0, 1]);
        expect(grid.rows).toEqual(BROWNIES.map((l) => l.id));
        expect(grid.boxes).toEqual([
            { from: 0, to: 0, column: 1, steps: [2] }, { from: 0, to: 3, column: 2, steps: [3] },
            { from: 0, to: 4, column: 3, steps: [4] }, { from: 0, to: 8, column: 4, steps: [5, 6] }
        ]);
        expect(lookTwice(BROWNIES, stepsFrom(brownies(), BROWNIES))).toEqual([]);
    });

    it("draws two things made apart and put together", () => {
        const grid = checkTable(check(TACOS, TACO_STEPS, tacos()));
        expect(grid.rows).toEqual(["Flour", "Beer", "Cod", "Cabbage", "Lime juice", "Tortillas"]);
        expect(grid.boxes.map((b) => [b.from, b.to, b.column])).toEqual([[0, 1, 1], [0, 2, 2], [3, 4, 1], [0, 5, 3]]);
        expect(lookTwice(TACOS, stepsFrom(tacos(), TACOS))).toEqual([]);
    });
});

describe("a bad answer gets no grid", () => {
    const change = (at: number, to: Partial<SortedStep>) => tacos().map((s, i) => (i === at ? { ...s, ...to } : s));
    const bad: [string, SortedStep[], string][] = [
        ["a step left out", tacos().filter((_, i) => i !== 3).map((s) => ({ ...s, takes: s.takes.filter((t) => t < 4) })), "not the same words"],
        ["a word changed", change(2, { text: "fry until crisp" }), "not the same words"],
        ["words added", change(2, { text: "fry until golden, about 5 minutes" }), "not the same words"],
        ["steps in another order", [tacos()[3], tacos()[0], tacos()[1], tacos()[2], tacos()[4]], "not the same words"],
        ["an ingredient forgotten", change(3, { uses: [4] }), "no step uses: lime juice"],
        ["an ingredient in twice", change(4, { uses: [6, 4] }), "goes in twice: cabbage"],
        ["a result used twice", change(3, { takes: [1] }), "used twice"],
        ["a result left on the counter", change(4, { takes: [3] }), "doesn't all end up together"],
        ["builds on a later step", change(0, { takes: [4] }), "builds on a step that isn't before it"],
        ["an ingredient that isn't there", change(3, { uses: [4, 9] }), "no step uses: lime juice"],
        ["nothing", [], "not the same words"]
    ];
    it.each(bad)("%s", (_, sorted, want) => expect(why(TACOS, TACO_STEPS, sorted)).toContain(want));

    it("a number changed", () => {
        expect(why(BROWNIES, BROWNIE_STEPS, brownies().map((s) => ({ ...s, text: s.text.replace("350", "325") })))).toContain("not the same words");
        expect(why(BROWNIES, BROWNIE_STEPS, brownies().map((s) => ({ ...s, text: s.text.replace("30 to 40", "30") })))).toContain("not the same words");
    });
});

describe("what it can't prove, it points out", () => {
    it("an ingredient in the wrong step", () => {
        const wrong = tacos();
        wrong[0].uses = [2, 3, 4];                       // the cabbage in the batter
        wrong[3].uses = [5];
        expect(why(TACOS, TACO_STEPS, wrong)).toBe("GRID");
        expect(lookTwice(TACOS, stepsFrom(wrong, TACOS))).toEqual([{ ref: "cabbage", step: 3 }]);
    });

    it("an ingredient added later that's already in", () => {
        const lines = ["Beef", "Onion", "Cilantro"].map(line);
        const steps = stepsFrom([step("Brown everything", [1, 2, 3]), step("Add the cilantro", [], [1])], lines);
        expect(lookTwice(lines, steps)).toEqual([{ ref: "cilantro", step: 1 }]);
    });

    it("but not \"the flour mixture\"", () => {
        const lines = ["Flour", "Sugar", "Milk"].map(line);
        const steps = stepsFrom([step("Whisk the dry ingredients", [1, 2]), step("Add the milk to the flour mixture", [3], [1])], lines);
        expect(lookTwice(lines, steps)).toEqual([]);
    });
});

describe("recipes it won't ask about", () => {
    it.each([
        [["Rice"], "Steam the rice.", "few"],
        [["Rice", "Water"], "", "directions"],
        [["Butter", "Butter"], "Melt butter. Add butter.", "twice"],
        [["Butter | divided", "Eggs"], "Melt half the butter. Add eggs.", "split"],
        [["Butter | melted", "Butter | for the pan"], "Grease the pan. Pour the butter.", null]
    ] as [string[], string, string | null][])("%j", (names, directions, want) => expect(cantSort(names.map(line), directions)).toBe(want));
});

describe("fixing it by hand", () => {
    it("moves an ingredient or a step's result, and says what's loose", () => {
        const steps = stepsFrom(tacos(), TACOS);
        const moved = moveLine(steps, 0, "cabbage");
        expect(moved[0].uses).toContain("cabbage");
        expect(moved[3].uses).toEqual(["lime juice"]);
        expect(looseEnds(TACOS, moveLine(moved, 0, "cabbage")).refs).toEqual(["cabbage"]);
        expect(looseEnds(TACOS, moveResult(steps, 4, 3)).steps).toEqual([3]);
        expect(looseEnds(TACOS, steps)).toEqual({ refs: [], steps: [] });
    });
});

describe("a saved grid", () => {
    function dish() {
        replaceAll(sampleData());
        const recipe = db.recipes.find((r) => db.recipeLines.filter((l) => l.recipeId === r.id).length >= 2)!;
        const lines = db.recipeLines.filter((l) => l.recipeId === recipe.id);
        const names = lines.map((l) => (db.ingredients.find((i) => i.id === l.ingredientId) ?? db.recipes.find((r) => r.id === l.subRecipeId)!).name.toLowerCase());
        updateRecipe(recipe.id, { type: "Dish", directions: "Cook it all. Serve.", grid: [{ text: "Cook it all", uses: names, takes: [] }, { text: "Serve", uses: [], takes: [0] }] });
        return recipe;
    }

    it("shows, and goes away when the recipe changes", () => {
        const recipe = dish();
        expect(recipeGrid(recipe, db)).not.toBeNull();
        updateRecipe(recipe.id, { directions: "Cook it all. Rest. Serve." });
        expect(recipeGrid(recipe, db)).toBeNull();
        updateRecipe(recipe.id, { directions: "Cook it all. Serve." });
        db.recipeLines = db.recipeLines.filter((l, i) => l.recipeId !== recipe.id || i !== db.recipeLines.findIndex((x) => x.recipeId === recipe.id));
        expect(recipeGrid(recipe, db)).toBeNull();
    });

    it("stays when only an amount changes, and goes along with a copy", () => {
        const recipe = dish();
        updateLine(db.recipeLines.find((l) => l.recipeId === recipe.id)!.id, { amount: 99 });
        expect(recipeGrid(recipe, db)).not.toBeNull();
        const id = duplicateRecipe(recipe.id);
        const copy = db.recipes.find((r) => r.id === id)!;
        expect(recipeGrid(copy, db)).not.toBeNull();
    });
});
