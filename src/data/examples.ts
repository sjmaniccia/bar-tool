// ===== examples.ts =====
// A new location can start with ONE worked example, start to finish, instead of a blank screen:
//
//     Example Beverage Co.  a distributor, with a rep and an order day
//       London Dry Gin, Limes, Sugar      priced from the distributor
//     Fresh Lime Juice      a prep: 8 limes -> 8 oz (about an ounce a lime)
//     Simple Syrup          a prep: sugar and water
//     Gimlet                gin, lime juice, simple syrup -> its cost and pour cost
//     an invoice            the gin went up $1 a bottle this week, so the Gimlet's cost moves
//     a menu                with the Gimlet on it
//
// Everything a person sees is named "(Example)", and every id starts with "ex-", so:
//     isExample(id)     setup steps don't count examples as the owner's own work (data/setup.ts)
//     stillExample(row) an example nobody has made theirs (renamed or kept): staff don't see it
//     ownRecipes()      the recipes that are really the owner's, for "you have 3 recipes"
//     removeExamples()  one tap in Settings takes them all out
//
// Made-up prices only count inside the examples: the owner's Margarita can use the example lime
// juice, but its limes show "no price yet" until a real price is added (data/costing.ts).
//
// Removing is careful about what the owner built on top:
//     KEEP  an example recipe or ingredient that one of THEIR recipes uses (their Margarita
//           uses the example lime juice -> the lime juice stays, "(Example)" comes off its name)
//     DROP  every example product, price, vendor, invoice and menu: those numbers are made up
//     THEN  anything of theirs that pointed at a dropped row: a link is cleared, a line is dropped

import type { Database, Recipe } from "./types";
import { db, emptyData, replaceAll } from "./storage";

export const EXAMPLE = " (Example)";
const PREFIX = "ex-";

export function isExample(id: string): boolean {
    return id.startsWith(PREFIX);
}

// An example that's still just an example
//     IF the owner renamed it, or it was kept when the examples were removed, it's theirs now
export function stillExample(row: { id: string; name: string }): boolean {
    return isExample(row.id) && row.name.endsWith(EXAMPLE);
}

// The owner's own recipes, preps included (not the examples, not archived ones)
export function ownRecipes(data: Database): Recipe[] {
    return data.recipes.filter((r) => !r.archived && !stillExample(r));
}

export function hasExamples(data: Database): boolean {
    return data.recipes.some((r) => isExample(r.id)) || data.vendors.some((v) => isExample(v.id));
}

// "2026-11-30" minus some days
function daysBefore(today: string, days: number): string {
    const d = new Date(today + "T12:00:00");
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
}

function recipe(fields: Partial<Recipe> & Pick<Recipe, "id" | "name">): Recipe {
    return {
        type: "Cocktail", yieldAmount: 1, yieldUnit: "serving", menuPrice: null,
        producesIngredientId: null,
        glass: "", garnish: "", description: "", directions: "", photo: "", createdBy: "",
        ...fields
    };
}

const line = (id: string, recipeId: string, ingredientId: string, amount: number, unit: string) =>
    ({ id, recipeId, ingredientId, subRecipeId: null, choicePurchaseUnitId: null, choiceRecipeId: null, amount, unit, countWord: "", note: "" });

export function exampleData(today: string): Database {
    const data = emptyData();
    const lastWeek = daysBefore(today, 9);
    const delivered = daysBefore(today, 2);

    data.vendors.push({
        id: "ex-v", companyName: "Example Beverage Co." + EXAMPLE, companyPhone: "(555) 010-0100",
        street: "100 Example St", city: "Anytown", state: "TN", zip: "00000",
        repName: "Alex Rivera", repPhone: "(555) 010-0142", repEmail: "alex@example.com",
        orderDays: "Order by Monday, delivers Wednesday",
        notes: "A made-up distributor, so you can see how vendors work. Remove the examples in Settings when you're done."
    });

    // Ingredients are the plain names recipes use; products are what you actually buy
    data.ingredients.push(
        { id: "ex-i-gin", name: "Gin", housePurchaseUnitId: null, houseRecipeId: null },
        { id: "ex-i-lime", name: "Lime", housePurchaseUnitId: null, houseRecipeId: null },
        { id: "ex-i-sugar", name: "Sugar", housePurchaseUnitId: null, houseRecipeId: null },
        { id: "ex-i-limejuice", name: "Lime juice", housePurchaseUnitId: null, houseRecipeId: "ex-r-limejuice" },
        { id: "ex-i-syrup", name: "Simple syrup", housePurchaseUnitId: null, houseRecipeId: "ex-r-syrup" }
    );
    data.products.push(
        { id: "ex-p-gin", ingredientId: "ex-i-gin", name: "London Dry Gin" + EXAMPLE, family: "Spirits", category: "Gin", subcategory: "London Dry", producer: "", abv: 40, notes: "Juniper-forward and dry. A made-up product." },
        { id: "ex-p-lime", ingredientId: "ex-i-lime", name: "Limes" + EXAMPLE, family: "Produce", category: "Citrus", subcategory: "", producer: "", abv: null, notes: "" },
        { id: "ex-p-sugar", ingredientId: "ex-i-sugar", name: "Granulated Sugar" + EXAMPLE, family: "Dry goods", category: "Sweeteners", subcategory: "", producer: "", abv: null, notes: "" }
    );
    data.formats.push(
        { id: "ex-f-gin", productId: "ex-p-gin", unitSize: 1, sizeUnit: "L", packaging: "bottle", yieldPercent: 100, par: 6, barcode: "" },
        { id: "ex-f-lime", productId: "ex-p-lime", unitSize: 1, sizeUnit: "each", packaging: "lime", yieldPercent: 100, par: 100, barcode: "" },
        { id: "ex-f-sugar", productId: "ex-p-sugar", unitSize: 4, sizeUnit: "lb", packaging: "bag", yieldPercent: 100, par: 2, barcode: "" }
    );
    data.purchaseUnits.push(
        { id: "ex-pu-gin", formatId: "ex-f-gin", vendorId: "ex-v", name: "case", unitAmount: 12, sku: "" },
        { id: "ex-pu-lime", formatId: "ex-f-lime", vendorId: "ex-v", name: "case", unitAmount: 200, sku: "" },
        { id: "ex-pu-sugar", formatId: "ex-f-sugar", vendorId: "ex-v", name: "case", unitAmount: 6, sku: "" }
    );
    // The gin was $14 a bottle last week; this week's invoice says $15 (a price change to notice)
    data.priceEntries.push(
        { id: "ex-pe-gin-old", purchaseUnitId: "ex-pu-gin", amount: 168, recordedAt: lastWeek },
        { id: "ex-pe-lime", purchaseUnitId: "ex-pu-lime", amount: 40, recordedAt: lastWeek },
        { id: "ex-pe-sugar", purchaseUnitId: "ex-pu-sugar", amount: 18, recordedAt: lastWeek },
        { id: "ex-pe-gin", purchaseUnitId: "ex-pu-gin", amount: 180, recordedAt: delivered }
    );
    data.invoices.push({ id: "ex-inv", vendorId: "ex-v", orderId: null, number: "EX-1001", invoiceDate: delivered, status: "approved", note: "A made-up invoice: the gin went up $1 a bottle." });
    data.invoiceLines.push({ id: "ex-il-gin", invoiceId: "ex-inv", purchaseUnitId: "ex-pu-gin", quantity: 1, unitPrice: 180 });

    data.recipes.push(
        recipe({
            id: "ex-r-limejuice", name: "Fresh Lime Juice" + EXAMPLE, type: "Prep",
            yieldAmount: 8, yieldUnit: "fl oz", producesIngredientId: "ex-i-limejuice",
            prepPar: 16,
            directions: "Roll the limes on the counter, halve and press them. Strain out the seeds. About an ounce of juice per lime. Keeps 24 hours."
        }),
        recipe({
            id: "ex-r-syrup", name: "Simple Syrup" + EXAMPLE, type: "Prep",
            yieldAmount: 32, yieldUnit: "fl oz", producesIngredientId: "ex-i-syrup",
            prepPar: 32,
            directions: "Stir equal parts sugar and hot water until dissolved. Cool before using. Keeps 2 weeks in the fridge."
        }),
        recipe({
            id: "ex-r-gimlet", name: "Gimlet" + EXAMPLE, menuPrice: 12,
            glass: "Coupe", garnish: "Lime wheel",
            description: "Sailors drank gin with lime to keep scurvy away. It turned out to be delicious.",
            directions: "Add everything to a shaker with ice. Shake hard for 10 seconds. Double strain into a chilled coupe.",
            sellLine: "Gin, fresh lime and a little sugar: bright, tart and very easy to drink."
        })
    );
    data.recipeLines.push(
        line("ex-l-1", "ex-r-limejuice", "ex-i-lime", 8, "each"),
        line("ex-l-2", "ex-r-syrup", "ex-i-sugar", 2, "lb"),
        line("ex-l-3", "ex-r-gimlet", "ex-i-gin", 2, "fl oz"),
        line("ex-l-4", "ex-r-gimlet", "ex-i-limejuice", 0.75, "fl oz"),
        line("ex-l-5", "ex-r-gimlet", "ex-i-syrup", 0.75, "fl oz")
    );

    data.menus.push({ id: "ex-m", name: "Cocktails" + EXAMPLE, description: "A menu with one drink on it, to show how menus work.", createdBy: "" });
    data.menuItems.push({ id: "ex-mi-1", menuId: "ex-m", recipeId: "ex-r-gimlet", sortOrder: 1, createdBy: "" });
    return data;
}


// ===== Taking the examples out =====

// Links that are cleared (not the whole row) when what they point at goes
const CLEAR_LINKS: Record<string, string[]> = {
    ingredients: ["housePurchaseUnitId", "houseRecipeId"],
    recipes: ["producesIngredientId"],
    recipeLines: ["choicePurchaseUnitId", "choiceRecipeId"],
    purchaseUnits: ["vendorId"],
    invoices: ["orderId"],
    salesLines: ["recipeId"]
};

// Where the owner really builds on an example. Practicing the Gimlet, prepping its lime juice or
// logging one as waste isn't: those rows go with it
const BUILT_ON = ["recipeLines", "recipes", "ingredients", "products", "menuItems", "addOns"];

type Row = { id: string } & Record<string, unknown>;

// Every example id an owner's own rows lean on (and what those lean on in turn), so it stays
function keptExamples(data: Database): Set<string> {
    const keep = new Set<string>();
    const tables = data as unknown as Record<string, Row[]>;
    // START: example ingredients and recipes that something of theirs is built on
    const exampleIds = new Set([...data.ingredients, ...data.recipes].map((r) => r.id).filter(isExample));
    for (const table of BUILT_ON) {
        for (const row of tables[table]) {
            if (isExample(row.id)) continue;
            for (const value of Object.values(row)) {
                if (typeof value === "string" && exampleIds.has(value)) keep.add(value);
            }
        }
    }
    // A distributor on their own invoices or orders stays too, or that paperwork would go with it
    for (const row of [...data.invoices, ...data.orders]) {
        if (!isExample(row.id) && isExample(row.vendorId)) keep.add(row.vendorId);
    }
    // WHILE something new was kept: keep what it needs (a recipe's lines and their
    // ingredients and sub-recipes; an ingredient's house recipe)
    let grew = true;
    while (grew) {
        grew = false;
        const add = (id: string | null) => {
            if (id && isExample(id) && exampleIds.has(id) && !keep.has(id)) { keep.add(id); grew = true; }
        };
        for (const l of data.recipeLines) {
            if (!keep.has(l.recipeId)) continue;
            if (isExample(l.id)) keep.add(l.id);
            add(l.ingredientId);
            add(l.subRecipeId);
        }
        for (const i of data.ingredients) if (keep.has(i.id)) add(i.houseRecipeId);
        for (const r of data.recipes) if (keep.has(r.id)) add(r.producesIngredientId);
    }
    return keep;
}

export function removeExamples(data: Database): Database {
    const keep = keptExamples(data);
    const tables = data as unknown as Record<string, Row[]>;
    const gone = new Set<string>();
    for (const rows of Object.values(tables)) {
        for (const row of rows) if (isExample(row.id) && !keep.has(row.id)) gone.add(row.id);
    }
    // WHILE a row is about something that's gone: it goes too (a size of a product, then its prices)
    let grew = true;
    while (grew) {
        grew = false;
        for (const [table, rows] of Object.entries(tables)) {
            for (const row of rows) {
                if (gone.has(row.id)) continue;
                const lost = Object.entries(row).some(([key, value]) => typeof value === "string" && gone.has(value) && !CLEAR_LINKS[table]?.includes(key));
                if (lost) {
                    gone.add(row.id);
                    grew = true;
                }
            }
        }
    }
    const next: Record<string, Row[]> = {};
    for (const [table, rows] of Object.entries(tables)) {
        next[table] = [];
        for (const row of rows) {
            if (gone.has(row.id)) continue;
            const copy: Row = { ...row };
            for (const [key, value] of Object.entries(copy)) {
                if (typeof value === "string" && gone.has(value)) copy[key] = null;     // (only CLEAR_LINKS are left)
            }
            // A kept example is theirs now: take "(Example)" off its name
            for (const key of ["name", "companyName"]) {
                if (keep.has(copy.id) && typeof copy[key] === "string") copy[key] = copy[key].replace(EXAMPLE, "");
            }
            next[table].push(copy);
        }
    }
    return next as unknown as Database;
}

// Settings > the location > Remove examples (synced like any other change, so they go everywhere)
export function clearExamples() {
    replaceAll(removeExamples(db));
}

// How many recipes to say there are: theirs. The examples only count while there's nothing else
export function recipeCount(recipes: Recipe[]): number {
    return recipes.filter((r) => !stillExample(r)).length || recipes.length;
}
