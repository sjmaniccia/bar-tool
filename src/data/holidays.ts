// ===== holidays.ts =====
// The big nights for a US bar, worked out for any year, with how far ahead to start
// planning and an idea to start from. Owners and managers get a reminder on Home when
// one comes into its planning window, and the weekly wrap-up asks them to plan it
// (an event: data/events.ts).
//
//     HOLIDAYS    the real ones: St. Patrick's, Cinco de Mayo, New Year's Eve...
//     FUN DAYS    the unofficial ones: National Hot Dog Day, International Beer Day...
//                 (a switch turns all of them off)
//     IGNORING    "Skip this year" (that one date) or "Never remind me" (that day, every year),
//                 kept per location on this device, and undoable from the event calendar

import { t } from "../language";

export interface Holiday {
    id: string;             // "stpatricks"
    name: string;
    fun?: boolean;          // an unofficial day (National Hot Dog Day): smaller, and can be switched off
    planWeeks: number;      // start planning this many weeks before
    idea: string;           // a starting point
    dateIn: (year: number) => string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => y + "-" + pad(m) + "-" + pad(d);

// The nth weekday (0 = Sunday) of a month; n = -1 for the last one
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
    if (n > 0) {
        const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
        return iso(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
    }
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const last = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
    return iso(year, month, lastDay - ((last - weekday + 7) % 7));
}

// Easter Sunday (the "anonymous Gregorian" method), for Mardi Gras
function easter(year: number): Date {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(year, month - 1, day));
}

function shift(date: string, days: number): string {
    return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

export const HOLIDAYS: Holiday[] = [
    { id: "superbowl", name: "Super Bowl Sunday", planWeeks: 3, idea: "Buckets and pitchers, a game-day special, extra beer on order.", dateIn: (y) => nthWeekday(y, 2, 0, 2) },
    { id: "valentines", name: "Valentine's Day", planWeeks: 4, idea: "A two-drink date menu, bubbles by the glass, something pink.", dateIn: (y) => iso(y, 2, 14) },
    { id: "margaritaday", name: "National Margarita Day", planWeeks: 2, idea: "A margarita flight or a house twist; check your tequila and limes.", dateIn: (y) => iso(y, 2, 22) },
    { id: "mardigras", name: "Mardi Gras", planWeeks: 3, idea: "Hurricanes and Sazeracs, beads, a New Orleans special.", dateIn: (y) => shift(easter(y).toISOString().slice(0, 10), -47) },
    { id: "stpatricks", name: "St. Patrick's Day", planWeeks: 5, idea: "Irish whiskey features, extra Guinness on order, a green drink, more staff.", dateIn: (y) => iso(y, 3, 17) },
    { id: "derby", name: "Kentucky Derby", planWeeks: 3, idea: "Mint juleps (crushed ice, lots of mint), a bourbon feature, hat contest.", dateIn: (y) => nthWeekday(y, 5, 6, 1) },
    { id: "cinco", name: "Cinco de Mayo", planWeeks: 4, idea: "Margaritas and Palomas, a tequila or mezcal feature, extra limes.", dateIn: (y) => iso(y, 5, 5) },
    { id: "mothersday", name: "Mother's Day", planWeeks: 3, idea: "Brunch drinks: mimosas, a spritz, a low-ABV option.", dateIn: (y) => nthWeekday(y, 5, 0, 2) },
    { id: "memorial", name: "Memorial Day weekend", planWeeks: 3, idea: "Patio season: spritzes, frozen drinks, batched pitchers.", dateIn: (y) => nthWeekday(y, 5, 1, -1) },
    { id: "fathersday", name: "Father's Day", planWeeks: 3, idea: "A whiskey flight, an old fashioned feature, beer buckets.", dateIn: (y) => nthWeekday(y, 6, 0, 3) },
    { id: "july4", name: "Fourth of July", planWeeks: 4, idea: "Red, white and blue drinks, frozen batches, extra ice.", dateIn: (y) => iso(y, 7, 4) },
    { id: "tequiladay", name: "National Tequila Day", planWeeks: 2, idea: "A tequila tasting or a reposado feature.", dateIn: (y) => iso(y, 7, 24) },
    { id: "labor", name: "Labor Day weekend", planWeeks: 3, idea: "Last patio weekend: batched punches and buckets.", dateIn: (y) => nthWeekday(y, 9, 1, 1) },
    { id: "halloween", name: "Halloween", planWeeks: 5, idea: "Costume contest, smoky or dark drinks, a punch bowl.", dateIn: (y) => iso(y, 10, 31) },
    { id: "thanksgivingeve", name: "Thanksgiving Eve", planWeeks: 4, idea: "One of the busiest nights of the year: shots, beer, fast drinks, full staff.", dateIn: (y) => shift(nthWeekday(y, 11, 4, 4), -1) },
    { id: "repeal", name: "Repeal Day", planWeeks: 2, idea: "Prohibition classics: a speakeasy menu for one night.", dateIn: (y) => iso(y, 12, 5) },
    { id: "nye", name: "New Year's Eve", planWeeks: 6, idea: "Tickets or a set menu, bubbles for midnight, batched drinks, full staff.", dateIn: (y) => iso(y, 12, 31) },

    // ----- Fun days: unofficial, but people come out for them -----
    { id: "bloodymaryday", fun: true, name: "National Bloody Mary Day", planWeeks: 2, idea: "A build-your-own Bloody Mary bar for New Year's Day brunch.", dateIn: (y) => iso(y, 1, 1) },
    { id: "pizzaday", fun: true, name: "National Pizza Day", planWeeks: 2, idea: "Pizza and a pitcher deal, or a beer pairing.", dateIn: (y) => iso(y, 2, 9) },
    { id: "piday", fun: true, name: "Pi Day", planWeeks: 1, idea: "$3.14 shots, or a pie-inspired dessert drink.", dateIn: (y) => iso(y, 3, 14) },
    { id: "cocktailday", fun: true, name: "National Cocktail Day", planWeeks: 2, idea: "Show off the house list: a classics flight or a bartender's choice.", dateIn: (y) => iso(y, 3, 24) },
    { id: "whiskyday", fun: true, name: "International Whisk(e)y Day", planWeeks: 2, idea: "A whiskey flight: bourbon, rye, Scotch, Irish.", dateIn: (y) => iso(y, 3, 27) },
    { id: "beerday", fun: true, name: "National Beer Day", planWeeks: 2, idea: "A local draft feature or a flight.", dateIn: (y) => iso(y, 4, 7) },
    { id: "starwars", fun: true, name: "Star Wars Day (May the 4th)", planWeeks: 2, idea: "Themed drink names and a trivia night.", dateIn: (y) => iso(y, 5, 4) },
    { id: "wineday", fun: true, name: "National Wine Day", planWeeks: 2, idea: "Wine by the glass specials, or a sangria batch.", dateIn: (y) => iso(y, 5, 25) },
    { id: "burgerday", fun: true, name: "National Burger Day", planWeeks: 2, idea: "Burger and a beer special.", dateIn: (y) => iso(y, 5, 28) },
    { id: "ginday", fun: true, name: "World Gin Day", planWeeks: 2, idea: "G&T variations, a Negroni or Martini feature.", dateIn: (y) => nthWeekday(y, 6, 6, 2) },
    { id: "bourbonday", fun: true, name: "National Bourbon Day", planWeeks: 2, idea: "An old fashioned feature or a bourbon flight.", dateIn: (y) => iso(y, 6, 14) },
    { id: "mojitoday", fun: true, name: "National Mojito Day", planWeeks: 2, idea: "Mojito pitchers; order extra mint.", dateIn: (y) => iso(y, 7, 11) },
    { id: "hotdogday", fun: true, name: "National Hot Dog Day", planWeeks: 2, idea: "A dog and a beer for one price.", dateIn: (y) => nthWeekday(y, 7, 3, 3) },
    { id: "daiquiriday", fun: true, name: "National Daiquiri Day", planWeeks: 2, idea: "The classic and a frozen one, side by side.", dateIn: (y) => iso(y, 7, 19) },
    { id: "wingsday", fun: true, name: "National Wings Day", planWeeks: 2, idea: "Wings and a beer bucket.", dateIn: (y) => iso(y, 7, 29) },
    { id: "intlbeerday", fun: true, name: "International Beer Day", planWeeks: 2, idea: "Beers from around the world, or a tap takeover.", dateIn: (y) => nthWeekday(y, 8, 5, 1) },
    { id: "rumday", fun: true, name: "National Rum Day", planWeeks: 2, idea: "Tiki night: Mai Tais, Daiquiris, a rum punch.", dateIn: (y) => iso(y, 8, 16) },
    { id: "oktoberfest", fun: true, name: "Oktoberfest kicks off", planWeeks: 3, idea: "German beers, steins, pretzels; it runs about two weeks.", dateIn: (y) => {
        const first = new Date(Date.UTC(y, 8, 16)).getUTCDay();    // the first Saturday from Sept 16
        return iso(y, 9, 16 + ((6 - first + 7) % 7));
    } },
    { id: "piratesday", fun: true, name: "Talk Like a Pirate Day", planWeeks: 2, idea: "Rum specials and a costume discount.", dateIn: (y) => iso(y, 9, 19) },
    { id: "coffeeday", fun: true, name: "National Coffee Day", planWeeks: 2, idea: "Espresso Martinis and Irish coffees.", dateIn: (y) => iso(y, 9, 29) },
    { id: "vodkaday", fun: true, name: "National Vodka Day", planWeeks: 2, idea: "A Martini or Moscow Mule feature.", dateIn: (y) => iso(y, 10, 4) },
    { id: "tacoday", fun: true, name: "National Taco Day", planWeeks: 2, idea: "Tacos and margaritas.", dateIn: (y) => iso(y, 10, 4) },
    { id: "espressoday", fun: true, name: "National Espresso Day", planWeeks: 2, idea: "An Espresso Martini special.", dateIn: (y) => iso(y, 11, 23) }
];

export interface Upcoming {
    holiday: Holiday;
    key: string;            // "stpatricks@2027": one holiday in one year
    date: string;
    daysAway: number;
    inWindow: boolean;      // within its planning window now
}

// The next holidays from today, soonest first, within `days`
//     hide = ignored ones (see below): left out
export function upcomingHolidays(today: string, days = 120, hide: Hidden = NOTHING_HIDDEN): Upcoming[] {
    const year = Number(today.slice(0, 4));
    const out: Upcoming[] = [];
    for (const y of [year, year + 1]) {
        for (const holiday of HOLIDAYS) {
            const date = holiday.dateIn(y);
            const daysAway = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
            if (daysAway < 0 || daysAway > days) continue;
            if (isHidden(holiday, holiday.id + "@" + y, hide)) continue;
            out.push({ holiday, key: holiday.id + "@" + y, date, daysAway, inWindow: daysAway <= holiday.planWeeks * 7 });
        }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
}

// "in 3 weeks", "in 5 days", "tomorrow", "today"
export function whenLabel(daysAway: number): string {
    if (daysAway === 0) return t("today");
    if (daysAway === 1) return t("tomorrow");
    if (daysAway < 14) return t("in {n} days", { n: daysAway });
    return t("in {n} weeks", { n: Math.round(daysAway / 7) });
}


// ===== Ignoring (this device, per location) =====
//     skipped  "stpatricks@2027": just that year
//     never    "hotdogday": every year
//     fun      false = no fun days at all

export interface Hidden {
    skipped: string[];
    never: string[];
    fun: boolean;
}

const NOTHING_HIDDEN: Hidden = { skipped: [], never: [], fun: true };
const HIDE_KEY = "agave.holidayChoices.";
const OLD_SKIP_KEY = "agave.skippedHolidays.";

export function isHidden(holiday: Holiday, key: string, hide: Hidden): boolean {
    return hide.skipped.includes(key) || hide.never.includes(holiday.id) || (holiday.fun === true && !hide.fun);
}

export function hiddenHolidays(placeId: string): Hidden {
    try {
        const saved = JSON.parse(localStorage.getItem(HIDE_KEY + placeId) ?? "null") as Partial<Hidden> | null;
        const oldSkips = JSON.parse(localStorage.getItem(OLD_SKIP_KEY + placeId) ?? "[]") as string[];
        return {
            skipped: [...new Set([...(saved?.skipped ?? []), ...oldSkips])],
            never: saved?.never ?? [],
            fun: saved?.fun ?? true
        };
    } catch {
        return { ...NOTHING_HIDDEN };
    }
}

function saveHidden(placeId: string, hide: Hidden) {
    try {
        localStorage.setItem(HIDE_KEY + placeId, JSON.stringify(hide));
        localStorage.removeItem(OLD_SKIP_KEY + placeId);
    } catch { /* storage blocked: reminders just come back */ }
}

export function skipHoliday(placeId: string, key: string) {
    const hide = hiddenHolidays(placeId);
    saveHidden(placeId, { ...hide, skipped: [...new Set([...hide.skipped, key])] });
}

export function neverRemind(placeId: string, holidayId: string) {
    const hide = hiddenHolidays(placeId);
    saveHidden(placeId, { ...hide, never: [...new Set([...hide.never, holidayId])] });
}

export function setFunDays(placeId: string, on: boolean) {
    saveHidden(placeId, { ...hiddenHolidays(placeId), fun: on });
}

// Undo: remind me again (both "this year" and "never" for that day)
export function unhide(placeId: string, holidayId: string) {
    const hide = hiddenHolidays(placeId);
    saveHidden(placeId, {
        ...hide,
        skipped: hide.skipped.filter((k) => !k.startsWith(holidayId + "@")),
        never: hide.never.filter((id) => id !== holidayId)
    });
}

// Old name kept for the weekly wrap-up and Home: everything ignored, as keys and ids
export function skippedHolidays(placeId: string): string[] {
    const hide = hiddenHolidays(placeId);
    return [...hide.skipped, ...hide.never];
}
