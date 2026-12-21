// ===== reviewData.test.ts =====
// The bugs found in the review before the first release: allergens, imports and restores,
// deleting things, training and search. One test for each.

import { beforeEach, describe, expect, test, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key)
});

import { db, emptyData, replaceAll } from "./storage";
import { sampleData } from "./sampleData";
import { exampleData, removeExamples } from "./examples";
import { guessAllergens, recipeAllergens, setAllergens, toCheck, uncheckedLine } from "./allergens";
import { stepsOf, timerOf } from "./cook";
import { importProductRows, othersTraining, readProductRows, restoreBackup, type ProductRow } from "./backup";
import { deleteIngredient, deleteProduct, setSupply } from "./library";
import { countTotals } from "./inventory";
import { matchIngredient } from "./recipeScan";
import { planCopy } from "./placeCopy";
import { matchParts, searchItems, type WasteItem } from "./wasteSearch";
import { buildQuiz, cardsFor, notedProducts, specText, type Card, type RawLine } from "./training";
import { drinkFamily, spotQuestion, stampSpecs } from "./practice";
import { addLine, removeLine } from "./actions";
import { closeDraft, openDraft, saveDraft } from "./draft";
import { setMe } from "./me";
import type { Database, Recipe, RecipeLine } from "./types";

const line = (id: string, recipeId: string, more: Partial<RecipeLine>): RecipeLine => ({
    id, recipeId, ingredientId: null, subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null,
    amount: 1, unit: "fl oz", countWord: "", note: "", ...more
});
const recipe = (id: string, name: string, more: Partial<Recipe> = {}): Recipe => ({ ...sampleData().recipes[0], id, name, specStamp: undefined, ...more });
const product = (id: string, name: string, ingredientId: string | null, notes = "") => ({ ...sampleData().products[0], id, name, ingredientId, notes });
const ingredient = (id: string, name: string) => ({ id, name, housePurchaseUnitId: null, houseRecipeId: null });
const card = (name: string, lines: [number, string, string][], more: Partial<Card> = {}): Card => ({
    id: name, name, glass: "", garnish: "", directions: "", description: "",
    lines: lines.map(([a, u, n]) => ({ amount: (a + " " + u).trim(), name: n })),
    raw: lines.map(([amount, unit, n]): RawLine => ({ amount, unit, name: n })), ...more
});
function rows(...lines: string[][]): ProductRow[] {
    const read = readProductRows(lines);
    if (typeof read === "string") throw new Error(read);
    return read;
}

beforeEach(() => {
    closeDraft();
    kept.clear();
    setMe("");
    replaceAll(sampleData());
});

describe("allergens", () => {
    test("kitchen words are caught, and look-alikes aren't", () => {
        expect(guessAllergens("Buttermilk")).toEqual(["Milk"]);
        expect(guessAllergens("Gruyère")).toEqual(["Milk"]);
        for (const name of ["Parmesan", "Cheddar", "Mozzarella", "Ghee", "Half-and-half"]) expect(guessAllergens(name)).toContain("Milk");
        for (const name of ["Panko", "Breadcrumbs", "Pasta", "Hefeweizen", "Soy sauce"]) expect(guessAllergens(name)).toContain("Gluten");
        for (const name of ["Mayonnaise", "Egg whites"]) expect(guessAllergens(name)).toContain("Egg");
        expect(guessAllergens("Soybean oil")).toEqual(["Soy"]);
        expect(guessAllergens("Cod")).toEqual(["Fish"]);
        for (const name of ["Prawns", "Mussels"]) expect(guessAllergens(name)).toEqual(["Shellfish"]);
        for (const name of ["Ginger ale", "Coconut cream of coconut", "Codorníu", "Eggplant", "Vodka", "Lime juice"]) expect(guessAllergens(name).filter((a) => a !== "Milk")).toEqual([]);
    });

    test("an ingredient nobody checked is said out loud, until someone confirms it", () => {
        const r = db.recipes.find((x) => x.id === "r-daiquiri")!;
        expect(recipeAllergens(r.id).unchecked.length).toBeGreaterThan(0);
        expect(uncheckedLine(recipeAllergens(r.id))).toContain("Not checked for allergens yet");
        for (const i of db.ingredients) setAllergens(i.id, []);
        expect(uncheckedLine(recipeAllergens(r.id))).toBe("");
    });

    test("the checklist: what recipes use and nobody checked, the most used first", () => {
        const list = toCheck(db);
        expect(list.length).toBeGreaterThan(1);
        expect(list.every((x, i) => i === 0 || list[i - 1].recipes >= x.recipes)).toBe(true);
        expect(list.some((x) => x.ingredient.noCost)).toBe(false);
        const first = list[0].ingredient;
        setAllergens(first.id, []);
        expect(toCheck(db).map((x) => x.ingredient.id)).not.toContain(first.id);
        db.ingredients.push(ingredient("unused", "Unused thing"));
        expect(toCheck(db).map((x) => x.ingredient.id)).not.toContain("unused");
    });

    test("what's in a prep that makes an ingredient counts, with no house choice set", () => {
        db.ingredients.push(ingredient("almonds", "Almonds"));
        db.recipeLines.push(line("x", "r-syrup", { ingredientId: "almonds" }));
        expect(recipeAllergens("r-daiquiri").list).toContain("Tree nuts");
    });

    test("and so does the prep picked on the line itself", () => {
        db.ingredients.push(ingredient("almonds", "Almonds"), ingredient("orgeat", "House syrup"));
        db.recipes.push(recipe("prep", "Nut syrup", { type: "Prep" }), recipe("tai", "Mai Tai"));
        db.recipeLines.push(line("x", "prep", { ingredientId: "almonds" }), line("y", "tai", { ingredientId: "orgeat", choiceRecipeId: "prep" }));
        expect(recipeAllergens("tai").list).toEqual(["Tree nuts"]);
    });

    test("a managers-only prep that isn't on this phone: ask a manager", () => {
        db.recipes.push(recipe("tai", "Mai Tai"));
        db.recipeLines.push(line("y", "tai", { subRecipeId: "hidden-orgeat" }));
        expect(recipeAllergens("tai").hidden).toBe(true);
        expect(uncheckedLine(recipeAllergens("tai"))).toContain("Ask a manager");
    });
});

describe("the full-screen recipe", () => {
    test("an amount at the start of a step isn't a step number", () => {
        expect(stepsOf("1.5 oz of lime juice goes in\n2-3 dashes of bitters\n10-12 minutes in the oven\n10-minute rest"))
            .toEqual(["1.5 oz of lime juice goes in", "2-3 dashes of bitters", "10-12 minutes in the oven", "10-minute rest"]);
        expect(stepsOf("1. Shake\n2) Strain\n3 - Garnish\nStep 4: Serve\n5.Smile\n6. 2 oz rum in"))
            .toEqual(["Shake", "Strain", "Garnish", "Serve", "Smile", "2 oz rum in"]);
    });

    test("timers read fractions", () => {
        expect(timerOf("Bake 1/2 hour")).toBe(1800);
        expect(timerOf("Bake 1 1/2 hours")).toBe(5400);
        expect(timerOf("Rest 1¼ hours")).toBe(4500);
        expect(timerOf("Rest ¾ hour")).toBe(2700);
        expect(timerOf("Simmer 5-7 minutes")).toBe(420);
        expect(timerOf("1 to 1 1/2 hours")).toBe(5400);
        expect(timerOf("Add salt,10 minutes")).toBe(600);
        expect(timerOf("Shake well")).toBeNull();
    });
});

describe("importing a price list", () => {
    const HEAD = ["Name", "Family", "Size", "Unit", "Packaging", "Vendor", "Buy as", "Units per", "Price", "Par", "Barcode"];

    test("a 1/2 barrel is half a barrel, and a cell with two numbers is refused", () => {
        const read = rows(["Name", "Size", "Unit"], ["Half", "1/2", "barrel"], ["Sixth", "1/6 bbl", "barrel"], ["Magnum", "1 1/2", "L"], ["Plain", "750 ml", "ml"], ["Big", "1,000", "ml"], ["Pack", "12/750ml", "ml"], ["Six", "4/6", "L"]);
        expect(read.map((r) => r.size)).toEqual([0.5, 1 / 6, 1.5, 750, 1000, NaN, NaN]);
        expect(read.map((r) => r.status)).toEqual(["new", "new", "new", "new", "new", "error", "error"]);
    });

    test("the bottle and the can stay apart", () => {
        importProductRows(rows(HEAD,
            ["Test Lager", "Beer", "12", "fl oz", "bottle", "V", "case", "24", "24", "", ""],
            ["Test Lager", "Beer", "12", "fl oz", "can", "V", "case", "24", "18", "", ""]));
        const p = db.products.find((x) => x.name === "Test Lager")!;
        const formats = db.formats.filter((f) => f.productId === p.id);
        expect(formats.map((f) => f.packaging)).toEqual(["bottle", "can"]);
        const price = (formatId: string) => db.priceEntries.filter((e) => db.purchaseUnits.some((u) => u.id === e.purchaseUnitId && u.formatId === formatId)).map((e) => e.amount);
        expect(formats.map((f) => price(f.id))).toEqual([[24], [18]]);
        expect(rows(HEAD, ["Test Lager", "Beer", "12", "fl oz", "Cans", "V", "case", "24", "18", "", ""])[0].status).toBe("update");
    });

    test("a row with no vendor updates the one way you buy it", () => {
        const start = [HEAD, ["Test Gin", "Spirits", "750", "ml", "bottle", "V", "case", "12", "210", "", ""]];
        importProductRows(rows(...start));
        const before = db.purchaseUnits.length;
        importProductRows(rows(["Name", "Size", "Units per", "Price"], ["Test Gin", "750", "12", "260"]));
        expect(db.purchaseUnits.length).toBe(before);
        expect(db.priceEntries.at(-1)).toMatchObject({ purchaseUnitId: db.purchaseUnits.at(-1)!.id, amount: 260 });
        // Two vendors: it can't tell, and says so
        importProductRows(rows(HEAD, ["Test Gin", "Spirits", "750", "ml", "bottle", "W", "case", "12", "205", "", ""]));
        expect(rows(["Name", "Size", "Units per", "Price"], ["Test Gin", "750", "12", "260"])[0].note).toContain("No vendor");
    });

    test("a barcode Excel cut short never replaces a good one", () => {
        const [row] = rows(HEAD, ["Test Gin", "Spirits", "750", "ml", "bottle", "V", "case", "12", "210", "", "8.50001E+11"]);
        expect(row.barcode).toBe("");
        expect(row.note).toContain("Barcode skipped");
        importProductRows(rows(HEAD, ["Test Gin", "Spirits", "750", "ml", "bottle", "V", "case", "12", "210", "", "111122223333"]));
        importProductRows(rows(HEAD, ["Test Gin", "Spirits", "750", "ml", "bottle", "V", "case", "12", "210", "", "999"], ["Test Rye", "Spirits", "750", "ml", "bottle", "V", "case", "12", "210", "", "111122223333"]));
        const code = (name: string) => db.formats.find((f) => f.productId === db.products.find((p) => p.name === name)!.id)!.barcode;
        expect([code("Test Gin"), code("Test Rye")]).toEqual(["111122223333", ""]);
    });
});

describe("restoring a backup", () => {
    const training = (userId: string, box: number) => ({ id: userId + "|r", userId, recipeId: "r", box, due: "", right: 0, wrong: 0, lastAt: "", missed: "", learnedSpec: "" });
    const preview = (data: Database) => ({ data, savedAt: null, counts: [] });

    test("my training comes back, everyone else's stays as it is, and the page says so", () => {
        setMe("me");
        db.trainingCards = [training("me", 0), training("them", 4)];
        const backup = preview({ ...sampleData(), trainingCards: [training("me", 3), training("them", 1)] });
        expect(othersTraining(backup)).toBe(true);
        restoreBackup(backup);
        expect(db.trainingCards.map((c) => [c.userId, c.box])).toEqual([["me", 3], ["them", 4]]);
    });

    test("a My recipes backup doesn't turn a bar into a personal book", () => {
        db.placeSettings = [{ id: "place", recipesOnly: false }];
        restoreBackup(preview({ ...sampleData(), placeSettings: [{ id: "place", recipesOnly: true, personal: true }] }));
        expect(db.placeSettings).toEqual([{ id: "place", recipesOnly: false }]);
    });
});

describe("removing the examples", () => {
    const withExamples = (): Database => ({ ...emptyData(), ...exampleData("2026-12-21") });

    test("the owner's way to buy stays when the example distributor goes", () => {
        const data = withExamples();
        const vendorId = data.vendors[0].id;
        data.products.push(product("p", "Tito's", null));
        data.formats.push({ ...sampleData().formats[0], id: "f", productId: "p" });
        data.purchaseUnits.push({ id: "u", formatId: "f", vendorId, name: "single", unitAmount: 1, sku: "" });
        data.priceEntries.push({ id: "e", purchaseUnitId: "u", amount: 22, recordedAt: "2026-12-20T12:00:00Z" });
        const after = removeExamples(data);
        expect(after.purchaseUnits).toMatchObject([{ id: "u", vendorId: null }]);
        expect(after.priceEntries.map((e) => e.id)).toEqual(["e"]);
        expect(after.vendors).toEqual([]);
    });

    test("their own invoice keeps its distributor", () => {
        const data = withExamples();
        data.invoices.push({ id: "mine", vendorId: data.vendors[0].id, orderId: "ex-order", number: "1", invoiceDate: "2026-12-20", status: "approved", note: "" });
        data.orders.push({ id: "ex-order", vendorId: data.vendors[0].id, status: "received", createdAt: "", note: "" });
        const after = removeExamples(data);
        expect(after.invoices).toMatchObject([{ id: "mine", orderId: null }]);
        expect(after.vendors.map((v) => v.companyName)).toEqual([data.vendors[0].companyName.replace(" (Example)", "")]);
    });

    test("practicing the made-up Gimlet doesn't keep it", () => {
        const data = withExamples();
        const gimlet = data.recipes.find((r) => r.name.startsWith("Gimlet"))!;
        data.trainingCards.push({ id: "me|g", userId: "me", recipeId: gimlet.id, box: 1, due: "", right: 1, wrong: 0, lastAt: "", missed: "", learnedSpec: "" });
        const after = removeExamples(data);
        expect(after.recipes).toEqual([]);
        expect(after.trainingCards).toEqual([]);
    });
});

describe("deleting and copying", () => {
    test("a counted product stays, so a finished count keeps its total", () => {
        const count = db.stockCounts.find((c) => c.status === "closed")!;
        const counted = db.countLines.find((l) => l.countId === count.id && l.cases + l.units > 0)!;
        const productId = db.formats.find((f) => f.id === counted.formatId)!.productId;
        db.invoiceLines = [];
        db.orderLines = [];
        const before = countTotals(count.id).value;
        expect(deleteProduct(productId)).toBe(false);
        expect(countTotals(count.id).value).toBe(before);
    });

    test("an ingredient a register add-on pours stays", () => {
        db.ingredients.push(ingredient("titos", "Tito's"));
        db.products.push(product("p", "Tito's", "titos"));
        db.addOns.push({ id: "make it titos", posName: "make it titos", action: "swap", ingredientId: "titos", amount: null, unit: "fl oz" });
        expect(deleteIngredient("titos")).toBe(false);
        setSupply("p", true);
        expect(db.ingredients.some((i) => i.id === "titos")).toBe(true);
        db.addOns = [];
        expect(deleteIngredient("titos")).toBe(true);
    });

    test("a recipe sent to another location takes its conversions along", () => {
        db.ingredients.push(ingredient("lemon", "Meyer lemon"));
        db.ingredientConversions.push({ id: "c", ingredientId: "lemon", fromAmount: 1, fromUnit: "each", toAmount: 0.25, toUnit: "lb" });
        db.recipes.push(recipe("lemonade", "Lemonade"));
        db.recipeLines.push(line("l", "lemonade", { ingredientId: "lemon", unit: "each" }));
        const { changes } = planCopy(db, "lemonade", emptyData(), "here", "me");
        const added = changes.find((c) => c.kind === "ingredients" && c.data?.name === "Meyer lemon")!;
        expect(changes.find((c) => c.kind === "ingredientConversions")!.data).toMatchObject({ ingredientId: added.id, toAmount: 0.25, toUnit: "lb" });
    });
});

describe("matching names", () => {
    test("one crème liqueur isn't another", () => {
        db.ingredients.push(ingredient("cacao", "Crème de cacao"));
        expect(matchIngredient("Crème de violette").how).toBe("new");
        expect(matchIngredient("Creme de cacao").ingredientId).toBe("cacao");
    });

    test("titos finds Tito's, and shows the match in bold", () => {
        const items: WasteItem[] = ["Tito's Handmade Vodka", "Maker’s Mark"].map((name) => ({ kind: "product", id: name, name, sub: "" }));
        expect(searchItems(items, "titos")).toHaveLength(1);
        expect(searchItems(items, "makers")).toHaveLength(1);
        expect(searchItems(items, "tito's")).toHaveLength(1);
        expect(matchParts("Tito's Handmade", "titos")).toEqual([{ text: "Tito's", hit: true }, { text: " Handmade", hit: false }]);
        expect(matchParts("Crème de cacao", "creme")).toEqual([{ text: "Crème", hit: true }, { text: " de cacao", hit: false }]);
    });
});

describe("training", () => {
    test("no amount and counts read like they do on the recipe", () => {
        db.recipes = [recipe("mojito", "Mojito", { type: "Cocktail", archived: false })];
        db.ingredients.push(ingredient("soda", "Club soda"), ingredient("mint", "Mint leaves"));
        db.recipeLines = [line("a", "mojito", { ingredientId: "soda", amount: 0, unit: "", note: "to top" }), line("b", "mojito", { ingredientId: "mint", amount: 8, unit: "each" })];
        expect(cardsFor(null)[0].lines.map(specText)).toEqual(["Club soda to top", "8 Mint leaves"]);
    });

    test("a managers-only prep is a house prep, and never a question", () => {
        db.recipes = [recipe("tai", "Mai Tai", { type: "Cocktail", archived: false, glass: "" })];
        db.recipeLines = [line("a", "tai", { subRecipeId: "hidden", amount: 0.5 })];
        const cards = cardsFor(null);
        expect(cards[0].lines[0].name).toBe("house prep");
        expect(buildQuiz(cards, false, 50)).toEqual([]);
        expect(spotQuestion(cards[0], cards).wrong).toBe(-1);
    });

    test("a drink with the same build is never a wrong answer", () => {
        const same: [number, string, string][] = [[2, "fl oz", "Tequila"], [1, "fl oz", "Lime"]];
        const cards = [card("Margarita", same), card("Margarita (classic)", [...same].reverse()), card("Shot", [[2, "fl oz", "Rum"]])];
        const asked = buildQuiz(cards, false, 50).filter((q) => q.cardId === "Margarita" && q.detail.length > 0);
        expect(asked).toHaveLength(1);
        expect(asked[0].choices).not.toContain("Margarita (classic)");
    });

    test("the same glass isn't offered twice", () => {
        const cards = [card("A", [[2, "fl oz", "Rum"]], { glass: "Coupe glass" }), card("B", [[1, "fl oz", "Gin"]], { glass: "coupe" })];
        // (the wrong answers are picked at random, so ask plenty of times)
        const asked = Array.from({ length: 40 }, () => buildQuiz(cards, false, 50)).flat().filter((x) => x.prompt.includes("glass"));
        expect(asked).toHaveLength(80);
        for (const q of asked) {
            expect(q.choices.filter((c) => /coupe/i.test(c))).toHaveLength(1);
        }
    });

    test("staff aren't asked about the example gin", () => {
        db.products = [product("ex-p", "London Dry Gin (Example)", null, "Juniper"), product("p", "Campari", null, "Bitter")];
        expect(notedProducts(true).map((p) => p.id)).toEqual(["p"]);
        expect(notedProducts(false)).toHaveLength(2);
    });

    test("chocolate bitters don't make a highball", () => {
        const drink = card("Old Fashioned", [[2, "fl oz", "Bourbon"], [0.25, "fl oz", "Demerara syrup"], [2, "dash", "Chocolate bitters"]]);
        expect(drinkFamily(drink)?.name).toBe("The old fashioned");
        expect(drinkFamily(card("Cuba Libre", [[2, "fl oz", "Rum"], [4, "fl oz", "Coca-Cola"]]))?.name).toBe("The highball");
    });

    test("an unsaved change isn't what staff learn, until Save", () => {
        stampSpecs();
        const stamp = () => db.recipes.find((r) => r.id === "r-daiquiri")!.specStamp!;
        const before = stamp().key;
        openDraft("me/bar", "r-daiquiri");
        const lime = db.recipeLines.find((l) => l.recipeId === "r-daiquiri" && /lime/i.test(db.ingredients.find((i) => i.id === l.ingredientId)?.name ?? ""))!;
        removeLine(lime.id);
        stampSpecs();
        expect(stamp().key).toBe(before);
        addLine("r-daiquiri", lime.ingredientId, null, 9, "fl oz");
        saveDraft();
        stampSpecs();
        expect(stamp().key).not.toBe(before);
        expect(stamp().previous).toBe(before);
    });
});
