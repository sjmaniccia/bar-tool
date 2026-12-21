// ===== events.ts =====
// Plan an event from three numbers: guests, hours, which drinks.
//
//     DRINKS     guests × drinks each. The usual rule: 2 the first hour, 1 each hour after
//                (a manager can set their own number)
//     SPLIT      the total split across the chosen drinks by share (even by default)
//     ORDER      every ingredient for all of it, turned into bottles of what the bar buys
//                (rounded up), and the house-made preps to batch
//     MONEY      what it costs (ingredients), and a price at the bar's target cost %
//                (the drinks' own menu prices when they have one)
//     SHARING    a new event is management only (owners and managers plan it together);
//                "Share with staff" shows it to staff, and on the day its note for staff
//                is in the pre-shift notes (components/Tonight.tsx)

import { commit, db } from "./storage";
import { me } from "./me";
import { findById, makeId, formatFraction } from "./utils";
import { convertFor, formatOf, productOf, sourceForLine, summarize, TARGET_COST, type Source } from "./costing";
import { sizeText, unitText } from "./lineText";
import { recipeAllergens, type RecipeAllergens } from "./allergens";
import type { Database, EventPlan, Recipe, RecipeLine } from "./types";

export function createEvent(name: string, date: string, holiday = ""): string {
    const id = makeId();
    db.events.push({ id, name, date, guests: 50, hours: 3, perGuest: null, drinks: [], holiday, notes: "", createdBy: me(), createdAt: new Date().toISOString() });
    commit();
    return id;
}

export function updateEvent(id: string, changes: Partial<EventPlan>) {
    const event = findById(db.events, id);
    if (!event) return;
    Object.assign(event, changes);
    commit();
}

export function deleteEvent(id: string) {
    db.events = db.events.filter((e) => e.id !== id);
    commit();
}

// Drinks each: 2 the first hour, 1 each hour after (or the manager's own number)
export function drinksPerGuest(event: EventPlan): number {
    if (event.perGuest !== null && event.perGuest >= 0) return event.perGuest;
    return event.hours <= 0 ? 0 : 2 + Math.max(0, event.hours - 1);
}

export interface DrinkPlan {
    recipe: Recipe;
    servings: number;
    cost: number;           // ingredients for all of them
    complete: boolean;      // false = an ingredient has no price yet, so it costs at least this much
    price: number;          // what to charge for all of them
    allergens: RecipeAllergens;
}

export interface OrderLine {
    name: string;           // "Tito's Handmade Vodka"
    amount: string;         // "142 fl oz"
    buy: string;            // "5 × 1750 ml bottle" ("" = can't tell: no bottle size)
}

export interface EventMath {
    totalDrinks: number;
    perGuest: number;
    drinks: DrinkPlan[];
    order: OrderLine[];     // to buy
    prep: OrderLine[];      // made in-house: batch this much
    cost: number;
    price: number;
    perHead: number;        // price ÷ guests
    costRatio: number | null;
    missing: string[];      // ingredients with no price yet: the cost leaves them out
    noServing: string[];    // drinks left out of the cost and the order: nobody said how big one is
    priceGuessLow: boolean; // a drink with no menu price is charged from a cost that isn't complete
}

// Split a total by shares; leftovers go to the biggest shares so it adds up exactly
function split(total: number, shares: number[]): number[] {
    const sum = shares.reduce((a, b) => a + b, 0);
    if (sum <= 0) return shares.map(() => 0);
    const exact = shares.map((s) => total * s / sum);
    const out = exact.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest);
    for (const { i } of order) {
        if (left <= 0) break;
        out[i]++;
        left--;
    }
    return out;
}

export function eventMath(event: EventPlan, data: Database = db): EventMath {
    const perGuest = drinksPerGuest(event);
    const totalDrinks = Math.ceil(event.guests * perGuest);
    const chosen = event.drinks.map((d) => ({ ...d, recipe: findById(data.recipes, d.recipeId) })).filter((d): d is typeof d & { recipe: Recipe } => d.recipe !== null);
    const servings = split(totalDrinks, chosen.map((d) => Math.max(0, d.share)));

    // How much of each thing, by where it comes from (+ unit): the bottle or prep the recipe uses,
    // picked the same way as its cost (the line's pick, ELSE the house choice, ELSE the cheapest)
    const needs = new Map<string, { ingredientId: string | null; source: Source | null; unit: string; amount: number }>();
    const add = (line: RecipeLine, amount: number) => {
        const sub = findById(data.recipes, line.subRecipeId);
        const source: Source | null = sub ? { kind: "recipe", recipe: sub } : sourceForLine(line)?.source ?? null;
        const { ingredientId, unit } = line;
        const from = source === null ? "i:" + ingredientId : source.kind === "recipe" ? "r:" + source.recipe.id : "u:" + source.unit.formatId + ":" + ingredientId;
        const key = from + "|" + unit;
        const entry = needs.get(key) ?? { ingredientId, source, unit, amount: 0 };
        entry.amount += amount;
        needs.set(key, entry);
    };

    const missing = new Set<string>();
    const noServing: string[] = [];
    let priceGuessLow = false;
    const drinks: DrinkPlan[] = chosen.map((d, i) => {
        const summary = summarize(d.recipe);
        for (const name of summary.missing) missing.add(name);
        if (!summary.complete && d.recipe.menuPrice === null) priceGuessLow = true;
        const n = servings[i];
        const allergens = recipeAllergens(d.recipe.id, data);
        // "Makes 1 gal" and nobody said how big a drink is: there's no telling how many batches
        if (!summary.perServing) {
            noServing.push(d.recipe.name);
            if (d.recipe.menuPrice === null) priceGuessLow = true;
            return { recipe: d.recipe, servings: n, cost: 0, complete: false, price: (d.recipe.menuPrice ?? 0) * n, allergens };
        }
        for (const line of data.recipeLines.filter((l) => l.recipeId === d.recipe.id)) add(line, line.amount / summary.divisor * n);
        const target = TARGET_COST[d.recipe.type] ?? 0.2;
        const each = d.recipe.menuPrice ?? (summary.ingredientCost > 0 ? summary.ingredientCost / target : 0);
        return { recipe: d.recipe, servings: n, cost: summary.ingredientCost * n, complete: summary.complete, price: each * n, allergens };
    });

    const order: OrderLine[] = [], prep: OrderLine[] = [];
    for (const need of needs.values()) {
        const amount = (Math.round(need.amount * 4) / 4);
        const amountText = formatFraction(amount) + " " + unitText(need.unit, amount);
        const { source } = need;
        if (source?.kind === "recipe") {
            prep.push({ name: source.recipe.name, amount: amountText, buy: "" });
            continue;
        }
        const ingredient = findById(data.ingredients, need.ingredientId);
        if (!ingredient) continue;
        let buy = "";
        let name = ingredient.name;
        if (source?.kind === "unit") {
            const format = formatOf(source.unit);
            name = productOf(source.unit)?.name ?? ingredient.name;
            if (format && format.unitSize > 0) {
                const inSize = convertFor(ingredient.id, need.amount, need.unit, format.sizeUnit);
                // Only what's usable counts: a keg loses some to foam, a pineapple to the peel
                const usable = format.unitSize * (format.yieldPercent > 0 ? format.yieldPercent / 100 : 1);
                if (inSize !== null) buy = Math.max(1, Math.ceil(inSize / usable - 0.02)) + " × " + sizeText(format);
            }
        }
        order.push({ name, amount: amountText, buy });
    }
    order.sort((a, b) => a.name.localeCompare(b.name));
    prep.sort((a, b) => a.name.localeCompare(b.name));

    const cost = drinks.reduce((s, d) => s + d.cost, 0);
    const price = drinks.reduce((s, d) => s + d.price, 0);
    return {
        totalDrinks, perGuest, drinks, order, prep, cost, price,
        perHead: event.guests > 0 ? price / event.guests : 0,
        costRatio: price > 0 ? cost / price : null,
        missing: [...missing], noServing, priceGuessLow
    };
}

// Events on one business day, for the pre-shift notes. Staff see only shared ones.
export function eventsOn(day: string, staff: boolean, data: Database = db): EventPlan[] {
    return data.events.filter((e) => e.date === day && (!staff || e.shared === true));
}

// Planned events from today on, soonest first
export function upcomingEvents(today: string, data: Database = db): EventPlan[] {
    return data.events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
}

export function eventFor(holidayKey: string, data: Database = db): EventPlan | null {
    return data.events.find((e) => e.holiday === holidayKey) ?? null;
}
