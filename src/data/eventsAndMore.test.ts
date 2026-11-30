// ===== eventsAndMore.test.ts =====
// Checks allergens, holidays and event planning, using the sample bar.

import { beforeEach, describe, expect, test } from "vitest";
import { db } from "./storage";
import { sampleData } from "./sampleData";
import { setMe } from "./me";
import { containsLine, guessAllergens, recipeAllergens, setAllergens } from "./allergens";
import { HOLIDAYS, upcomingHolidays, whenLabel } from "./holidays";
import { createEvent, drinksPerGuest, eventFor, eventMath, updateEvent } from "./events";
import { findById } from "./utils";

beforeEach(() => {
    Object.assign(db, sampleData());
    setMe("u-marco");
});

describe("allergens", () => {
    test("first guesses come from the name", () => {
        expect(guessAllergens("Egg white")).toEqual(["Egg"]);
        expect(guessAllergens("Orgeat")).toEqual(["Tree nuts"]);
        expect(guessAllergens("Heavy cream")).toEqual(["Milk"]);
        expect(guessAllergens("Cream of coconut")).toEqual([]);
        expect(guessAllergens("Ginger ale")).toEqual([]);
        expect(guessAllergens("Pale ale")).toEqual(["Gluten"]);
        expect(guessAllergens("White rum")).toEqual([]);
    });

    test("a recipe contains what its ingredients contain; confirmed beats guessed", () => {
        const lime = db.ingredients.find((i) => /lime/i.test(i.name))!;
        expect(recipeAllergens("r-daiquiri").list).toEqual([]);
        setAllergens(lime.id, ["Egg"]);     // pretend: confirmed by a manager
        const daiquiri = recipeAllergens("r-daiquiri");
        expect(daiquiri.list).toEqual(["Egg"]);
        expect(daiquiri.guessed).toEqual([]);
        expect(containsLine(daiquiri.list)).toBe("Contains egg");
    });
});

describe("holidays", () => {
    test("dates are right for 2027", () => {
        const on = (id: string) => HOLIDAYS.find((h) => h.id === id)!.dateIn(2027);
        expect(on("superbowl")).toBe("2027-02-14");          // second Sunday in February
        expect(on("mardigras")).toBe("2027-02-09");          // Easter 2027 is March 28
        expect(on("derby")).toBe("2027-05-01");              // first Saturday in May
        expect(on("mothersday")).toBe("2027-05-09");
        expect(on("memorial")).toBe("2027-05-31");           // last Monday in May
        expect(on("thanksgivingeve")).toBe("2027-11-24");    // the day before the 4th Thursday
        expect(on("nye")).toBe("2027-12-31");
    });

    test("fun days: dates, and they can all be switched off", () => {
        const on = (id: string, y = 2027) => HOLIDAYS.find((h) => h.id === id)!.dateIn(y);
        expect(on("hotdogday")).toBe("2027-07-21");          // third Wednesday in July
        expect(on("intlbeerday")).toBe("2027-08-06");        // first Friday in August
        expect(on("ginday")).toBe("2027-06-12");             // second Saturday in June
        expect(on("oktoberfest", 2026)).toBe("2026-09-19");
        const all = upcomingHolidays("2027-07-01", 40).map((u) => u.holiday.id);
        expect(all).toContain("hotdogday");
        const noFun = upcomingHolidays("2027-07-01", 40, { skipped: [], never: [], fun: false }).map((u) => u.holiday.id);
        expect(noFun).not.toContain("hotdogday");
        expect(noFun).toContain("tequiladay");               // a real holiday stays
    });

    test("upcoming ones say when, and whether it's time to plan", () => {
        const next = upcomingHolidays("2027-02-10", 40);
        expect(next[0].holiday.id).toBe("superbowl");
        expect(next[0].daysAway).toBe(4);
        const patricks = next.find((u) => u.holiday.id === "stpatricks")!;
        expect(patricks.key).toBe("stpatricks@2027");
        expect(patricks.inWindow).toBe(true);                // 35 days out, 5-week window
        expect(whenLabel(35)).toBe("in 5 weeks");
        expect(whenLabel(1)).toBe("tomorrow");
    });
});

describe("events", () => {
    test("drinks: 2 the first hour, 1 each hour after, split by share", () => {
        const id = createEvent("St. Patrick's Day", "2027-03-17", "stpatricks@2027");
        updateEvent(id, { guests: 40, hours: 3, drinks: [{ recipeId: "r-daiquiri", share: 1 }, { recipeId: "r-margarita", share: 1 }] });
        const event = findById(db.events, id)!;
        expect(drinksPerGuest(event)).toBe(4);
        const math = eventMath(event);
        expect(math.totalDrinks).toBe(160);
        expect(math.drinks.map((d) => d.servings)).toEqual([80, 80]);
        expect(eventFor("stpatricks@2027")?.id).toBe(id);
        // Uneven shares still add up exactly
        updateEvent(id, { guests: 33, hours: 1, drinks: [{ recipeId: "r-daiquiri", share: 2 }, { recipeId: "r-margarita", share: 1 }] });
        const uneven = eventMath(findById(db.events, id)!);
        expect(uneven.drinks.reduce((s, d) => s + d.servings, 0)).toBe(66);
    });

    test("what to order comes in bottles, and money adds up", () => {
        const id = createEvent("Party", "2027-01-20");
        updateEvent(id, { guests: 50, hours: 2, drinks: [{ recipeId: "r-daiquiri", share: 1 }] });
        const math = eventMath(findById(db.events, id)!);
        expect(math.totalDrinks).toBe(150);
        const rum = math.order.find((o) => /rum/i.test(o.name))!;
        expect(rum.amount).toBe("300 fl oz");            // 2 oz × 150
        expect(rum.buy).toMatch(/^\d+ × /);
        expect(math.cost).toBeGreaterThan(0);
        expect(math.price).toBeGreaterThan(math.cost);
        expect(math.perHead).toBeCloseTo(math.price / 50);
    });

    test("a set number of drinks each overrides the rule of thumb", () => {
        const id = createEvent("Tasting", "2027-01-20");
        updateEvent(id, { guests: 10, hours: 4, perGuest: 2 });
        expect(drinksPerGuest(findById(db.events, id)!)).toBe(2);
    });
});

describe("the weekly wrap-up", () => {
    test("asks to plan the next holiday until it has an event, or is skipped", async () => {
        const { weekSummary } = await import("./wrap");
        const week = weekSummary("2027-02-10");
        expect(week.from).toBe("2027-02-03");
        expect(week.to).toBe("2027-02-09");
        expect(week.holiday?.holiday.id).toBe("superbowl");
        expect(weekSummary("2027-02-10", { skipped: ["superbowl@2027"], never: [], fun: true }).holiday?.holiday.id).toBe("valentines");
        expect(weekSummary("2027-02-10", { skipped: [], never: ["superbowl"], fun: true }).holiday?.holiday.id).toBe("valentines");
        createEvent("Super Bowl", "2027-02-14", "superbowl@2027");
        const after = weekSummary("2027-02-10");
        expect(after.holiday?.holiday.id).toBe("valentines");
        expect(after.eventsAhead.map((e) => e.name)).toEqual(["Super Bowl"]);
    });

    test("sales from the week's reports: total and top sellers", async () => {
        const { weekSummary } = await import("./wrap");
        db.salesImports.push({ id: "w1", name: "Toast 2027-02-05", startDate: "2027-02-05", endDate: "2027-02-05", importedAt: "" });
        db.salesLines.push(
            { id: "l1", importId: "w1", itemName: "Daiquiri", quantity: 10, revenue: 110, recipeId: null },
            { id: "l2", importId: "w1", itemName: "Margarita", quantity: 20, revenue: 240, recipeId: null }
        );
        const week = weekSummary("2027-02-10");
        expect(week.sales).toBe(350);
        expect(week.salesDays).toBe(1);
        expect(week.topSellers[0].name).toBe("Margarita");
    });
});
