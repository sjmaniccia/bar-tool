// ===== grid.ts =====
// Sorts a drink's directions into a grid: ingredients down the side, steps left to right, each step's
// box covering the ingredients it uses (components/RecipeGrid.tsx draws it).
//
//     Blended Scotch   | shake with ice,  | float
//     Lemon juice      | strain over a    | on top
//     Honey syrup      | large cube       |
//     Islay Scotch     |                  |
//
// A WRONG GRID IS WORSE THAN NO GRID, so this never guesses. It has to understand every word:
//     SPLIT the directions into steps ("Shake with ice" / "strain" / "top with soda")
//     FOR EACH step
//         the verb has to be one we know, and says what the step does to the drink (VERBS)
//         the ingredients it names have to match exactly one line each ("rum" with two rums -> stop)
//         every other word has to be on the list (WORDS): "top with bubbles" -> stop
//     a first step that names nothing ("Shake with ice") uses everything that isn't named later
//         BUT NOT something that clearly goes elsewhere: soda in a shaker, a cherry, a "top" -> stop
//     at the end every ingredient has to be used, and everything has to end up in one glass -> else stop
// "Stop" means no grid: the screen shows the normal list.
// Food is too varied for rules: Claude sorts it once, a manager checks it, and it's saved (foodGrid.ts).

import { cookWords } from "./cookWords";
import { checkSteps, foodLines } from "./foodGrid";
import type { Database, Recipe } from "./types";

export interface GridLine {
    id: string;
    name: string;
    note?: string;          // "top", "float", "chopped"
}

export interface GridBox {
    from: number;           // first row it covers (0 = the top ingredient)
    to: number;             // last row
    column: number;         // 1 = right beside the ingredients
    steps: number[];        // which of `steps` are in it, in order
}

export interface Grid {
    rows: string[];         // line ids, top to bottom (in the order they go in)
    steps: string[];        // every step as written, in order
    before: number[];       // steps with no ingredients, done first: "Chill the glass" (across the top)
    boxes: GridBox[];
    columns: number;
}

export type GridResult = { ok: true; grid: Grid } | { ok: false; why: string };


// ===== The words it knows =====

// What each verb does
//     mix      works on the drink so far; as the first step it takes everything not named later
//     move     the drink goes into its glass
//     add      puts the ingredients it names into the drink
//     press    starts with just the ingredients it names
//     coat     a rinse or a rim: its ingredients wait in the glass until the drink is poured in
//     ready    gets the glass or tools ready
//     finish   garnish and notes: nothing new goes in
type Does = "mix" | "move" | "add" | "press" | "coat" | "ready" | "finish";

const VERBS: [string, Does][] = [
    ["dry shake", "mix"], ["hard shake", "mix"], ["wet shake", "mix"], ["whip shake", "mix"], ["shake", "mix"], ["stir in", "add"], ["stir", "mix"],
    ["blend", "mix"], ["roll", "mix"], ["build", "mix"], ["combine", "mix"], ["mix in", "add"], ["mix", "mix"], ["swizzle", "mix"], ["churn", "mix"],
    ["double strain", "move"], ["fine strain", "move"], ["strain", "move"], ["pour", "move"], ["serve", "move"], ["dump", "move"],
    ["add", "add"], ["top off", "add"], ["top up", "add"], ["top", "add"], ["float", "add"], ["fill", "add"], ["pack", "add"], ["crown", "add"],
    ["dot", "add"], ["layer", "add"], ["drizzle", "add"], ["splash", "add"], ["finish", "add"],
    ["gently muddle", "press"], ["muddle", "press"], ["press", "press"],
    ["rinse", "coat"], ["coat", "coat"], ["rim", "coat"],
    ["chill", "ready"], ["warm", "ready"],
    ["garnish", "finish"], ["express", "finish"], ["discard", "finish"], ["ask", "finish"], ["don't stir", "finish"], ["don't shake", "finish"], ["do not stir", "finish"], ["do not shake", "finish"]
];

const LEAD_INS = /^(?:(?:then|and|finally|gently|lightly|slowly|quickly|briefly|carefully|immediately|vigorously)\s+)+/i;

// Everything else a step can say without changing which ingredients are in it
const WORDS = new Set((
    "a an the it its in into on onto over of to with for from at around inside up and then well again once twice more until very just " +
    "ice iced cube cubes cubed crushed pebble cracked fresh large big one single two all " +
    "glass glasses coupe rocks highball collins martini flute mug tin tins shaker cup copper wine nick nora julep hurricane snifter mixing pint bowl back spoon barspoon straw side rim rimmed half-rimmed " +
    "cold chilled chill frosty frothy foam foamy thick combined mixed hard short quick quickly gentle gently lightly slowly briefly vigorously carefully immediately thoroughly " +
    "second seconds sec secs minute minutes min mins time times about approximately top bottom surface drink between through strainer remaining rest everything ingredients ingredient contents splash dash dashes drop drops bit little"
).split(" "));

// Words that describe an ingredient but can't name one alone: "until cold" isn't "Cold brew"
export const WEAK = new Set("a the of and or fresh freshly cold hot warm chilled dry sweet large small big whole half crushed ground house homemade white black red green light dark aged old extra leaf leave top".split(" "));

// What can be left off a name without it being a different thing: "mint" is "Mint leaves"
const DRINKABLE = /^(juice|syrup|liqueur|bitter|gin|rum|vodka|tequila|mezcal|whiskey|bourbon|rye|scotch|brandy|cognac|vermouth|wine|soda|water|cordial|puree|nectar|schnapps|beer|ale|tonic|cola|cream|milk|oil|extract|shrub|amaro|sherry|port|tea|coffee|infusion|foam)$/;

const CUTS = /^(peel|twist|wheel|wedge|zest|shell|slice|coin|swath|oil|half|halve|spear|ribbon|flag)$/;

// Never go in a shaker
const FIZZY = /\b(soda|tonic|sparkling|prosecco|champagne|cava|cr[eé]mant|cola|coke|beer|lager|ale|cider|seltzer|sprite|7-?up|red bull|lambrusco|topo chico|fizz)\b/i;
const SHAKEN = /\b(shake|blend|roll)\b/i;

// A line that's clearly a garnish, a rim or a last touch, so "Shake with ice" can't be assumed to include it
const LAST_TOUCH = /\b(peel|twist|wheel|wedge|zest|slice|slices|spear|cherry|cherries|olives?|onions?|sprigs?|nutmeg|cinnamon stick|salt|taj[ií]n|rim|garnish|umbrella|pick|flowers?|ice|dust|celery|whipped cream)\b/i;
const NOTED_ELSEWHERE = /\b(top|topper|float|rinse|rim|garnish|muddled?|layer|finish|to taste|splash)\b/i;

// Words that are only safe with the whole name: "add water" isn't Tonic water, "cream" isn't Coconut cream
const PLAIN_THINGS = /^(water|cream|milk|oil|beer|sugar|salt|egg|butter)$/;
const SAME_THING = /^(heavy|whipped|whipping|double|white|club|still|filtered)$/;

// Fruit and flavors: "lime" can mean Lime juice, but "orange" can't mean Orange bitters, or "ginger" Ginger beer
const FLAVORS = /^(lime|lemon|orange|grapefruit|pineapple|cranberry|cherry|apple|pear|peach|apricot|strawberry|raspberry|blackberry|blueberry|cucumber|ginger|mint|basil|coconut|vanilla|coffee|chocolate|cacao|cinnamon|elderflower|passionfruit|mango|banana|watermelon|pomegranate|fig|plum|almond|hazelnut|jalapeno|jalapeño|chili|chile|tomato|celery|rosemary|thyme|lavender|rose|hibiscus|tamarind|guava|agave)$/;

// "Limes" -> "lime", "Peychaud's" -> "peychaud", "whisky" -> "whiskey"
export function plain(word: string): string {
    const w = word.toLowerCase().replace(/[’']s$/, "").replace(/[’']/g, "");
    if (w === "whisky") return "whiskey";
    if (w === "leaves") return "leave";
    if (w === "cherries") return "cherry";
    return w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w;
}

export const wordsOf = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}’']*/gu) ?? [];
const KNOWN = new Set([...WORDS].flatMap((w) => [w, plain(w)]));


// ===== Splitting into steps =====

function verbOf(text: string): { verb: string; does: Does; rest: string } | null {
    const start = text.replace(LEAD_INS, "").replace(/’/g, "'");
    for (const [verb, does] of VERBS) {
        if (start.toLowerCase().startsWith(verb) && !/^[\p{L}\p{N}'-]/u.test(start.slice(verb.length))) return { verb, does, rest: start.slice(verb.length) };
    }
    return null;
}

// "Strain over fresh ice and top with soda." -> ["Strain over fresh ice", "top with soda"]
//     a sentence ends at . ! ? ; or a new line
//     inside one, a comma, "and" or "then" only starts a new step when a verb we know comes next
//     (so "gin, lemon and syrup" stays together); nothing inside (brackets) is split
export function gridSteps(directions: string): string[] {
    const steps: string[] = [];
    const sentences = directions.split(/\n+/).flatMap((line) => line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s+/i, "").split(/(?<=[.!?;])\s+/)).map((s) => s.replace(/[\s.!?;]+$/, "").trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
    for (const sentence of sentences) {
        let from = 0, depth = 0;
        for (let i = 0; i < sentence.length; i++) {
            if (sentence[i] === "(") depth++;
            if (sentence[i] === ")") depth--;
            if (depth !== 0 || i === 0) continue;
            const join = sentence.slice(i).match(/^(?:\s*,\s*(?:and then |then |and )?|\s+(?:and then|then|and|&)\s+)/i);
            if (!join) continue;
            const next = sentence.slice(i + join[0].length);
            if (verbOf(next)) {
                steps.push(sentence.slice(from, i).trim());
                from = i + join[0].length;
            }
            i += join[0].length - 1;
        }
        steps.push(sentence.slice(from).trim());
    }
    return steps.filter(Boolean);
}


// ===== Reading one step =====

interface Read {
    verb: string;
    does: Does;
    names: number[];        // the lines it names
    touched: number[];      // lines that may be what a garnish means ("mint" when there's a Mint leaves line)
    everything: boolean;    // "shake everything"
    rest: boolean;          // "stir the rest"
    but: boolean;           // "everything but the cola": names are left OUT
    plainAdd: boolean;      // "Add to a shaker": no ingredient, and nothing like "add ice"
    ice: boolean;           // "fill with ice": it's fine that no ingredient is named
    more: boolean;          // "crown with more mint": fine that it's already in
}

// Which lines a run of words could mean ("islay scotch" -> the Islay one)
//     the only line with all those words, or the one called exactly that
function linesNamed(run: string[], names: string[][]): number[] {
    const has = names.map((_, i) => i).filter((i) => run.every((w) => names[i].includes(w)));
    if (has.length <= 1) return has;
    const exact = has.filter((i) => names[i].filter((w) => !WEAK.has(w)).every((w) => run.includes(w)));
    return exact.length === 1 ? exact : has;
}

function readStep(text: string, names: string[][]): Read | string {
    const found = verbOf(text);
    if (!found) return "doesn't know: " + text;
    const { verb, does } = found;
    let rest = " " + found.rest.toLowerCase().replace(/’/g, "'") + " ";

    // Phrases whose words would mean something else alone
    const but = /\b(?:everything|all(?: the)?(?: ingredients)?) (?:but|except(?: for)?|minus) /.test(rest);
    if (but) rest = rest.replace(/\b(but|except(?: for)?|minus)\b/, " ");
    rest = rest.replace(/\(don't (shake|stir)\)|\bwithout ice\b|\bno ice\b|\b(?:half )?(?:salt|sugar)(?:ed)?[- ]rim(?:med)?\b/g, (phrase) => {
        // "salt-rimmed glass" with Salt as an ingredient: which step it goes in isn't clear
        const rimmed = phrase.match(/salt|sugar/)?.[0];
        return rimmed && names.some((n) => n.includes(rimmed)) ? " unclear " : " ";
    }).replace(/\bhalf-whipped\b/g, " ").replace(/\(or blend with (?:a cup of )?ice\)|\bor up into a coupe\b/g, " ")
        .replace(/\b\d+(?:\s*(?:-|–|to)\s*\d+)?\s+(?=seconds?\b|secs?\b|minutes?\b|mins?\b|times\b)/g, " ");

    const everything = /\beverything\b|\ball (?:the |of the )?ingredients\b|\ball (?:with|together|over|in)\b/.test(rest);
    const theRest = /\bthe rest\b(?! of)|\b(?:the )?(?:remaining|other) ingredients\b/.test(rest);
    const order = verb === "build" || does === "add";         // "prosecco first, then Aperol": the order is in the words
    const nameWords = new Set(names.flat());
    const named = new Set<number>(), touched = new Set<number>();
    const strange: string[] = [];

    // Walk the words: a run of words that are in an ingredient's name is a mention of it
    const words = [...rest.matchAll(/[\p{L}\p{N}][\p{L}\p{N}']*|[,;:/&()]/gu)].map((m) => (/^[,;:/&()]$/.test(m[0]) ? m[0] : plain(m[0])));
    for (let i = 0; i < words.length; i++) {
        if (/^[,;:/&()]$/.test(words[i])) continue;
        let end = i;
        while (end < words.length && nameWords.has(words[end]) && words[end] !== "and" && words[end] !== "the") end++;
        const run = words.slice(i, end);
        const strong = run.filter((w) => !WEAK.has(w));
        if (strong.length > 0) {
            const cut = end < words.length && CUTS.test(words[end]);         // "lemon peel" isn't lemon juice
            if (does === "finish" || cut) {
                // A garnish. Lime juice isn't what "garnish with lime" means, but Mint leaves might be
                names.forEach((name, n) => {
                    if (strong.every((w) => name.includes(w)) && !name.some((w) => DRINKABLE.test(w) && !strong.includes(w))) touched.add(n);
                });
                i = cut ? end : end - 1;
                continue;
            }
            const matches = linesNamed(run, names);
            if (matches.length !== 1) return (matches.length === 0 ? "no one line is: " : "more than one line could be: ") + run.join(" ");
            const unsaid = names[matches[0]].filter((w) => !run.includes(w) && !WEAK.has(w));
            if (strong.every((w) => PLAIN_THINGS.test(w)) && unsaid.some((w) => !SAME_THING.test(w))) return "not sure that's the same thing: " + run.join(" ");
            if (strong.every((w) => FLAVORS.test(w)) && unsaid.some((w) => DRINKABLE.test(w) && (w !== "juice" || does === "press") && !(w === "syrup" && strong.includes("agave")))) return "not sure that's the same thing: " + run.join(" ");
            named.add(matches[0]);
            i = end - 1;
            continue;
        }
        if (does === "finish") continue;                 // "garnish with a paper umbrella" changes nothing
        const word = words[i];
        if (KNOWN.has(word) || (order && word === "first")) continue;
        strange.push(word);
    }
    if (strange.length > 0) return "doesn't know the word: " + strange.join(", ");
    return {
        verb, does, names: [...named], touched: [...touched], everything, rest: theRest, but,
        plainAdd: verb === "add" && /^\s*(?:to|into|in)\b/.test(rest),
        ice: /\b(ice|iced|cubes?)\b/.test(rest),
        more: /\bmore\b/.test(rest)
    };
}


// ===== The grid =====

// Directions and ingredients -> the grid, or why there isn't one
//     groups = what's been put together so far, each a list of rows in the order they went in
//     `drink` is the group being made; a rinse or a rim waits as its own group
export function readGrid(lines: GridLine[], directions: string): GridResult {
    const no = (why: string): GridResult => ({ ok: false, why });
    if (lines.length < 2) return no("not enough ingredients");
    const names = lines.map((l) => [...new Set(wordsOf(l.name.replace(/-/g, " ")).map(plain))]);
    if (names.some((n) => n.length === 0 || n.every((w) => WEAK.has(w)))) return no("an ingredient's name is too plain to find");
    const steps = gridSteps(directions);
    if (steps.length === 0) return no("no directions");
    const reads: Read[] = [];
    for (const step of steps) {
        const read = readStep(step, names);
        if (typeof read === "string") return no(read);
        reads.push(read);
    }

    const everyone = lines.map((_, i) => i);
    let drink: number[] | null = null;           // what's in the shaker or glass so far
    let coating: number[] = [];                  // a rinse or a rim, waiting in the glass
    const placed = new Set<number>();
    const assumed = new Set<number>();           // put in a step that didn't name them
    const before: number[] = [];
    const boxes: GridBox[] = [];
    const made: { set: number[]; steps: number[] }[] = [];

    // Put a step in the box for these ingredients (the same ingredients as the last step share its box)
    const put = (set: number[], step: number) => {
        const last = made[made.length - 1];
        if (last && last.set.length === set.length && last.set.every((v) => set.includes(v))) last.steps.push(step);
        else made.push({ set: [...set], steps: [step] });
    };
    // Not used yet, and no later step names it
    const unnamed = (step: number) => everyone.filter((i) => !placed.has(i) && !reads.some((r, at) => at > step && r.names.includes(i)));

    for (let s = 0; s < steps.length; s++) {
        const r = reads[s];
        const fresh = r.names.filter((i) => !placed.has(i));

        // A garnish that might be one of the ingredients has to have gone in by name already
        for (const i of r.touched) if (!placed.has(i) || assumed.has(i)) return no("not sure when this goes in: " + lines[i].name);
        if (r.but && !(r.does === "mix" || r.verb === "add")) return no("not sure what's left out: " + steps[s]);

        if (r.does === "finish") {
            if (drink === null || coating.length > 0) {
                // "Discard it" straight after a rinse is about the rinse
                if (r.verb === "discard" && coating.length > 0 && drink === null) put(coating, s);
                else return no("a garnish before the drink is made");
            } else put(drink, s);
            continue;
        }

        if (r.does === "ready") {
            if (r.names.length > 0) return no("not sure what this does: " + steps[s]);
            if (drink === null && coating.length === 0) before.push(s);
            else put(drink ?? coating, s);
            continue;
        }

        if (r.does === "coat") {
            if (r.names.length === 0) {
                if (drink !== null) return no("not sure what this does: " + steps[s]);
                before.push(s);
                continue;
            }
            if (drink !== null || coating.length > 0 || fresh.length !== r.names.length) return no("not sure about the rinse or rim");
            coating = fresh;
            fresh.forEach((i) => placed.add(i));
            put(coating, s);
            continue;
        }

        if (r.does === "move") {
            if (r.verb === "dump" && drink === null && coating.length > 0) {
                put(coating, s);                        // "Rinse the glass with absinthe and dump it"
                continue;
            }
            if (drink === null) return no("nothing to pour yet");
            if (r.rest) return no("not sure what's left: " + steps[s]);
            if (fresh.length > 0) {
                // "Pour the gin over ice" adds it; "strain" never does
                if (r.verb !== "pour") return no("not sure what this does: " + steps[s]);
                fresh.forEach((i) => placed.add(i));
                drink = [...drink, ...fresh];
            }
            if (coating.length > 0) {
                drink = [...coating, ...drink];         // into the rinsed glass: now they're together
                coating = [];
            }
            put(drink, s);
            continue;
        }

        // mix, add, press: what goes in with this step
        if (drink !== null && r.does === "add") {
            // "Top." or "Float on top": with what? And "float the rum" when the rum's already in: which rum?
            if (r.names.length === 0 && !r.ice && !r.everything && !r.rest) return no("doesn't say what goes in: " + steps[s]);
            if (fresh.length < r.names.length && !r.more) return no("goes in twice: " + steps[s]);
        }
        if (coating.some((i) => r.names.includes(i)) && !r.but) return no("goes in twice: " + steps[s]);
        let into: number[];
        const opens = drink === null;
        if (r.but) {
            if (!opens) return no("not sure what's left out: " + steps[s]);
            into = everyone.filter((i) => !placed.has(i) && !r.names.includes(i));
            // What's left out has to be named by a later step
            if (!r.names.every((i) => reads.some((later, at) => at > s && later.names.includes(i)))) return no("never says when the rest goes in");
            if (!into.every((i) => !reads.some((later, at) => at > s && later.names.includes(i)))) return no("an ingredient goes in twice");
            into.forEach((i) => assumed.add(i));
        } else if (r.everything || r.rest) {
            into = [...fresh, ...unnamed(s).filter((i) => !fresh.includes(i))];
            into.filter((i) => !fresh.includes(i)).forEach((i) => assumed.add(i));
        } else if (r.names.length > 0) {
            into = fresh;
        } else if (opens && (r.does === "mix" || r.plainAdd)) {
            into = unnamed(s);                          // "Shake with ice": everything not named later
            into.forEach((i) => assumed.add(i));
        } else {
            into = [];
        }

        if (opens && into.length === 0) {
            // "Fill the glass with ice" before anything's in it
            if (r.does === "add" && coating.length === 0) {
                before.push(s);
                continue;
            }
            return no("not sure what goes in: " + steps[s]);
        }
        if (r.does === "press" && r.names.length === 0) return no("doesn't say what to muddle");
        if (!opens && into.length > 0 && r.does === "mix" && !r.everything && !r.rest) return no("not sure if this goes in with the others: " + steps[s]);
        if (!opens && r.does === "press") return no("muddling after the drink is started");
        // "Shake the gin" when the gin is already in with other things
        if (!opens && r.does === "mix" && r.names.length > 0 && into.length === 0) return no("not sure if it means all of it: " + steps[s]);

        // Fizz can't be assumed into "Shake with ice" or "Stir with ice" (build is fine)
        for (const i of into) {
            if (!assumed.has(i)) continue;
            if (FIZZY.test(lines[i].name) && r.verb !== "build" && r.verb !== "add" && r.verb !== "combine") return no("fizz wouldn't go in here: " + lines[i].name);
            if (LAST_TOUCH.test(lines[i].name) || NOTED_ELSEWHERE.test(lines[i].note ?? "")) return no("not sure when this goes in: " + lines[i].name);
        }
        into.forEach((i) => placed.add(i));
        drink = [...(drink ?? []), ...into];
        // Once fizz is in, nothing gets shaken, whoever put it there
        if (SHAKEN.test(r.verb) && drink.some((i) => FIZZY.test(lines[i].name))) return no("fizz in a shaker");
        put(drink, s);
    }

    if (drink === null) return no("nothing gets made");
    if (coating.length > 0) return no("the rinse or rim never meets the drink");
    const missing = everyone.filter((i) => !placed.has(i));
    if (missing.length > 0) return no("no step uses: " + missing.map((i) => lines[i].name).join(", "));

    // Rows in the order they went in, so every box covers rows that touch
    const rows: number[] = drink;
    for (const { set, steps: inBox } of made) {
        const at = set.map((i) => rows.indexOf(i)).sort((a, b) => a - b);
        const from = at[0], to = at[at.length - 1];
        if (to - from + 1 !== at.length) return no("the boxes don't line up");
        // One column past whatever these ingredients have already been through
        const column = 1 + Math.max(0, ...boxes.filter((b) => b.from <= to && b.to >= from).map((b) => b.column));
        boxes.push({ from, to, column, steps: inBox });
    }
    return {
        ok: true,
        grid: { rows: rows.map((i) => lines[i].id), steps, before, boxes, columns: Math.max(...boxes.map((b) => b.column)) }
    };
}

export function gridOf(lines: GridLine[], directions: string): Grid | null {
    const result = readGrid(lines, directions);
    return result.ok ? result.grid : null;
}

// A recipe's grid, or null when it's best read as a list
//     every ingredient has to still exist
//     a grid a manager checked and saved comes first; it's checked against the recipe every time,
//         so if the directions or ingredients changed since, it's gone until someone makes a new one
//     ELSE a drink goes by the rules above, and anything else is a list
//     IF someone's reading the cook's own Spanish directions -> the list: the steps are sorted in English
export function recipeGrid(recipe: Recipe, db: Database): Grid | null {
    if (cookWords(recipe, recipe.directions) !== recipe.directions) return null;
    const lines = foodLines(recipe, db);
    if (lines === null) return null;
    if (recipe.grid) {
        const saved = checkSteps(lines, recipe.directions, recipe.grid);
        if (saved.ok) return saved.grid;
    }
    return recipe.type === "Cocktail" ? gridOf(lines, recipe.directions) : null;
}

// The empty spots: rows still waiting for a box further right ("soda" while the rest is shaken)
//     each is drawn as one blank box, so the lines of the grid meet up
export function gridGaps(grid: Grid): { from: number; to: number; column: number; span: number }[] {
    const gaps: { from: number; to: number; column: number; span: number }[] = [];
    for (let row = 0; row < grid.rows.length; row++) {
        const mine = grid.boxes.filter((b) => b.from <= row && b.to >= row).map((b) => b.column).sort((a, b) => a - b);
        let at = 1;
        for (const column of [...mine, grid.columns + 1]) {
            if (column > at) {
                const last = gaps.find((g) => g.to === row - 1 && g.column === at && g.span === column - at);
                // Waiting for the same box as the row above: one blank
                const next = grid.boxes.find((b) => b.column === column && b.from <= row && b.to >= row);
                if (last && (!next || next.from < row)) last.to = row;
                else gaps.push({ from: row, to: row, column: at, span: column - at });
            }
            at = column + 1;
        }
    }
    return gaps;
}
