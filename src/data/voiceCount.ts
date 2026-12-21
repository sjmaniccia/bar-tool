// ===== voiceCount.ts =====
// Understands a count said out loud. (src/voice.ts does the listening, components/VoiceCount.tsx the screen.)
//
//     "Tito's three point four"             -> Tito's, 3.4 bottles
//     "two cases of High Life"              -> High Life, 2 cases
//     "Aperol 2, Campari one and a half"    -> both
//     "Campari plus 2"                      -> 2 more than what's there
//
//     UNDERSTAND   the words become steps, each one a name and an amount
//         FIND the amounts (numbers people say in a count: "half", "3 and a quarter")
//         IF it starts with an amount and ends with a name -> amounts come first ("3 Tito's")
//         ELSE -> names come first ("Tito's 3")
//         Bottles with a number in the name ("Old Forester 1920 two") keep it
//     MATCH        each name is compared with the bottles you stock: spelling, sounds, and the
//                  ways your team has said it before (format.heardAs)
//         One clear winner -> that one.   A few as good as each other -> the person picks.
//     Nothing is ever guessed: no match or no amount comes back as a question.

import { commit, db } from "./storage";
import { caseSize, countedCase, findCountLine, setCount } from "./inventory";
import { findById } from "./utils";
import { languagePack } from "../language";
import type { Format, Product } from "./types";


// ===== The words =====

// What people say around a count. Each language brings its own (languages/pack.ts); English always works too
export interface VoiceWords {
    speech: string;                      // what the phone listens for: "es-MX"
    numbers: Record<string, number>;     // "three" -> 3
    point: string[];                     // "3 POINT 4"
    and: string[];                       // "3 AND a half"
    one: string[];                       // "A half", "A case"
    parts: Record<string, number>;       // "half" -> 0.5
    tenths: string[];                    // "4 TENTHS"
    none: string[];                      // "empty" -> 0
    more: string[];                      // "PLUS 2"
    cases: string[];
    loose: string[];                     // "3 BOTTLES"
    filler: string[];                    // "of", "we have": skipped around a name
    undo: string[];                      // the whole thing said, not part of it
    stop: string[];
    misheard: Record<string, number>;    // right where an amount goes: "Tito's TO" -> 2
}

const ENGLISH: VoiceWords = {
    speech: "en-US",
    numbers: {
        zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
        thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
        twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
    },
    point: ["point", "dot"],
    and: ["and"],
    one: ["a", "an"],
    parts: { half: 0.5, quarter: 0.25, quarters: 0.25, third: 1 / 3, thirds: 1 / 3 },
    tenths: ["tenth", "tenths"],
    none: ["none", "empty"],
    more: ["plus", "add", "another"],
    cases: ["case", "cases"],
    loose: ["bottle", "bottles", "can", "cans", "keg", "kegs", "bag", "bags", "loose", "full", "each"],
    filler: ["of", "the", "we", "have", "got", "is", "are", "there", "theres", "um", "uh", "okay", "ok", "then", "and"],
    undo: ["undo", "undo that", "scratch that", "never mind"],
    stop: ["stop", "done", "im done", "stop listening"],
    misheard: { to: 2, too: 2, for: 4, won: 1, ate: 8 }
};

// The person's own language first, then English (a crew mixes both)
function voiceWords(): VoiceWords[] {
    const own = languagePack()?.voice;
    return own ? [own, ENGLISH] : [ENGLISH];
}

// What the phone should listen for
export function speechLanguage(): string {
    return voiceWords()[0].speech;
}

const SHORT_FOR: Record<string, string> = { st: "saint", ste: "sainte", mt: "mount", ft: "fort" };

const inAny = (words: VoiceWords[], list: (w: VoiceWords) => string[], word: string | undefined) => word !== undefined && words.some((w) => list(w).includes(word));

function lookUp(words: VoiceWords[], list: (w: VoiceWords) => Record<string, number>, word: string | undefined): number | null {
    if (word === undefined) return null;
    for (const w of words) if (Object.hasOwn(list(w), word)) return list(w)[word];
    return null;
}

// "Tito's, 3½!" -> ["titos", "3", "1/2"]
//     no accents or capitals; apostrophes close up; a decimal, a fraction and a "+" are kept
//     "3,4" is how Spanish writes 3.4 ("3, 4" with a space is two things)
//     "St." is "saint" and "Mt." is "mount", however it was written or said
export function spokenWords(text: string): string[] {
    const tidy = text
        .replace(/½/g, " 1/2").replace(/¼/g, " 1/4").replace(/¾/g, " 3/4")
        .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/['’‘`]/g, "").replace(/\+/g, " plus ").replace(/(\d),(\d{1,2})(?!\d)/g, "$1.$2");
    return (tidy.match(/\d+\/\d+|\d*\.\d+|\d+|[a-z]+/g) ?? []).map((word) => SHORT_FOR[word] ?? word);
}


// ===== Amounts =====

interface Amount {
    cases: number | null;
    units: number | null;
    add: boolean;        // "plus 2": on top of what's there
    from: number;        // which words it was
    to: number;          // (up to, not including)
}

// Words that make the number before them a size, not an amount: "1 liter", "750 ml"
const SIZE_WORDS = ["ml", "l", "liter", "liters", "litre", "litres", "litro", "litros", "oz", "ounce", "ounces", "onza", "onzas", "milliliter", "milliliters", "mililitros"];
const MOST = 500;        // more than this isn't a count ("750" is a size, "1942" is a tequila)

// One number starting at word i -> its value and where it ends, or null
//     "3", "3.4", "1/2", "three", "twenty four", "3 point 2 5", "point 4", "3 and a half", "half", "4 tenths"
function readNumber(said: string[], i: number, words: VoiceWords[]): { value: number; to: number } | null {
    let at = i;
    let value: number | null = null;

    const digits = (word: string | undefined) => word !== undefined && /^\d*\.?\d+$/.test(word) ? Number(word) : null;
    const fraction = (word: string | undefined) => {
        const m = word?.match(/^(\d+)\/(\d+)$/);
        return m && Number(m[2]) !== 0 ? Number(m[1]) / Number(m[2]) : null;
    };
    // "half", "a half", "1/2", "three quarters", "4 tenths": less than one
    const part = (from: number): { value: number; to: number } | null => {
        const written = fraction(said[from]);
        if (written !== null && written < 1) return { value: written, to: from + 1 };
        const start = inAny(words, (w) => w.one, said[from]) ? from + 1 : from;
        const alone = lookUp(words, (w) => w.parts, said[start]);
        if (alone !== null) return { value: alone, to: start + 1 };
        const count = digits(said[from]) ?? lookUp(words, (w) => w.numbers, said[from]);
        if (count === null) return null;
        if (inAny(words, (w) => w.tenths, said[from + 1])) return { value: count / 10, to: from + 2 };
        const of = lookUp(words, (w) => w.parts, said[from + 1]);
        return of !== null && count * of < 1 ? { value: count * of, to: from + 2 } : null;
    };

    const small = part(i);
    if (small) return { value: small.value, to: small.to };

    if (inAny(words, (w) => w.none, said[at])) return { value: 0, to: at + 1 };

    // The whole part: "24", "twenty four", "treinta y dos"
    const whole = digits(said[at]);
    if (whole !== null) {
        value = whole;
        at++;
    } else {
        const word = lookUp(words, (w) => w.numbers, said[at]);
        if (word !== null) {
            value = word;
            at++;
            if (word >= 20 && word % 10 === 0) {
                const skip = inAny(words, (w) => w.and, said[at]) ? 1 : 0;
                const next = lookUp(words, (w) => w.numbers, said[at + skip]);
                if (next !== null && next > 0 && next < 10 && part(at + skip) === null) {
                    value += next;
                    at += skip + 1;
                }
            }
        }
    }

    // "point 4", "point two five"
    if (inAny(words, (w) => w.point, said[at]) && (value === null || Number.isInteger(value))) {
        let after = "";
        let end = at + 1;
        while (end < said.length && after.length < 2) {
            const digit = /^\d+$/.test(said[end]) ? Number(said[end]) : lookUp(words, (w) => w.numbers, said[end]);
            if (digit === null || (after !== "" && digit > 9)) break;
            after += String(digit);
            end++;
        }
        if (after !== "") return { value: (value ?? 0) + Number("0." + after), to: end };
    }
    if (value === null) return null;

    // "3 and a half", "3 1/2"
    if (Number.isInteger(value)) {
        const skip = inAny(words, (w) => w.and, said[at]) ? 1 : 0;
        const extra = part(at + skip);
        if (extra) return { value: value + extra.value, to: extra.to };
    }
    return { value, to: at };
}

// One amount starting at word i: "3.4", "2 cases", "2 cases and 3 bottles", "plus 2", "a case"
function readAmount(said: string[], i: number, words: VoiceWords[]): Amount | null {
    let at = i;
    const add = inAny(words, (w) => w.more, said[at]);
    if (add) at++;
    let cases: number | null = null;
    let units: number | null = null;

    for (let turn = 0; turn < 2; turn++) {
        // The second half ("...and 3 bottles") needs its own word for what it counts
        const start = turn === 1 && inAny(words, (w) => w.and, said[at]) ? at + 1 : at;
        const isOne = inAny(words, (w) => w.one, said[start]) && (inAny(words, (w) => w.cases, said[start + 1]) || inAny(words, (w) => w.loose, said[start + 1]));
        let read = isOne ? { value: 1, to: start + 1 } : readNumber(said, start, words);
        if (read === null && turn === 0) {
            // "Tito's to": only as the very last word, or right before "cases" or "bottles"
            const heard = lookUp(words, (w) => w.misheard, said[start]);
            const next = said[start + 1];
            if (heard !== null && (next === undefined || inAny(words, (w) => w.cases, next) || inAny(words, (w) => w.loose, next))) read = { value: heard, to: start + 1 };
        }
        if (read === null || read.value > MOST || SIZE_WORDS.includes(said[read.to])) break;
        const value = Math.round(read.value * 100) / 100;
        if (inAny(words, (w) => w.cases, said[read.to]) && cases === null) {
            cases = value;
            at = read.to + 1;
        } else if (inAny(words, (w) => w.loose, said[read.to]) && units === null) {
            units = value;
            at = read.to + 1;
            while (inAny(words, (w) => w.loose, said[at])) at++;      // "3 full bottles"
        } else if (turn === 0) {
            units = value;
            at = read.to;
        } else break;
        if (cases === null) break;
    }
    return cases === null && units === null ? null : { cases, units, add, from: i, to: at };
}


// ===== Names =====

interface Stocked {
    format: Format;
    product: Product;
    name: string[];          // "titos", "handmade", "vodka"
    size: string[];          // "750", "ml"
    learned: string[][];     // ways it's been said here before
}

// Number words as digits, so "Four Roses" and "4 Roses" are the same
function sameNumbers(list: string[], words: VoiceWords[]): string[] {
    return list.map((word) => {
        const n = lookUp(words, (w) => w.numbers, word);
        return n === null ? word : String(n);
    });
}

function stock(words: VoiceWords[]): Stocked[] {
    const found: Stocked[] = [];
    // Picks made on this phone win over the team's
    const here = learnedHere();
    const taken = new Set(Object.values(here).flat());
    for (const format of db.formats) {
        const product = findById(db.products, format.productId);
        if (product === null) continue;
        const size = [String(format.unitSize), ...spokenWords(format.sizeUnit)];
        const unit = format.sizeUnit.toLowerCase();
        if ((unit === "ml" && format.unitSize === 1000) || (unit === "l" && format.unitSize === 1)) size.push("1", "liter", "litre", "litro");
        if ((unit === "ml" && format.unitSize === 1750) || (unit === "l" && format.unitSize === 1.75)) size.push("handle", "1.75", "liter", "litro");
        found.push({
            format, product, size,
            name: sameNumbers(spokenWords(product.name), words),
            learned: [...(format.heardAs ?? []).filter((way) => !taken.has(way)), ...(here[format.id] ?? [])].map((text) => sameNumbers(spokenWords(text), words))
        });
    }
    return found;
}

// How many letters have to change to turn one word into the other
function changes(a: string, b: string): number {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
        }
        row = next;
    }
    return row[b.length];
}

// Spelled the way it sounds, roughly: "casamigos" and "kasamigos" come out the same
function soundOf(word: string): string {
    return word
        .replace(/ph/g, "f").replace(/ck|qu|q|c(?![eiyh])/g, "k").replace(/c(?=[eiy])|z/g, "s").replace(/gh|h/g, "").replace(/x/g, "ks")
        .replace(/y|ie|ee|ea/g, "i").replace(/v/g, "b").replace(/(.)\1+/g, "$1");
}

// 1 = the same word, 0 = nothing alike
function alike(said: string, real: string): number {
    if (said === real) return 1;
    if (/\d/.test(said) || /\d/.test(real)) return 0;                  // a number is right or it's wrong
    if (said.length >= 4 && real.startsWith(said)) return 0.92;
    const a = soundOf(said), b = soundOf(real);
    if (a !== "" && a === b) return 0.9;
    const longest = Math.max(a.length, b.length);
    if (longest < 4) return 0;
    const close = 1 - changes(a, b) / longest;
    return close >= 0.6 ? close * 0.9 : 0;
}

const GOOD_ENOUGH = 0.72;
const TOO_CLOSE = 0.06;        // this near to the best = let the person pick

// How well what was said fits one bottle, 0 to about 1
//     EVERY word said has to be like a word in its name (or its size); longer words matter more
//     Names the phone splits or joins ("high life" / "highlife") are compared closed up too
//     A little extra for how much of the name was said, so "Campari" beats "Campari Negroni Mix"
function fit(said: string[], item: Stocked): number {
    if (item.learned.some((way) => way.join(" ") === said.join(" "))) return 2;
    if (said.every((word) => /\d/.test(word))) return 0;          // "4" alone isn't "Four Roses"
    let total = 0, letters = 0, named = 0;
    const used = new Set<number>();
    for (const word of said) {
        let best = 0, which = -1;
        item.name.forEach((real, i) => {
            const score = alike(word, real);
            if (score > best) { best = score; which = i; }
        });
        if (which >= 0) { used.add(which); named++; }
        if (best === 0 && item.size.includes(word)) best = 1;
        total += best * word.length;
        letters += word.length;
    }
    const byWord = letters === 0 || named === 0 ? 0 : total / letters;
    const closed = soundOf(said.join("")), real = soundOf(item.name.join(""));
    const start = real.slice(0, Math.max(closed.length, 1));
    const joined = closed.length < 4 ? 0 : (1 - changes(closed, start) / Math.max(closed.length, start.length)) * 0.95;
    const score = Math.max(byWord, joined >= 0.75 ? joined : 0);
    return score === 0 ? 0 : score + 0.08 * (used.size / Math.max(item.name.length, 1));
}

interface Match {
    formats: string[];       // best first; one = sure
    score: number;
}

function matchName(said: string[], items: Stocked[]): Match {
    if (said.length === 0) return { formats: [], score: 0 };
    const scored = items.map((item) => ({ id: item.format.id, score: fit(said, item) })).filter((s) => s.score >= GOOD_ENOUGH).sort((a, b) => b.score - a.score);
    if (scored.length === 0) return { formats: [], score: 0 };
    return { formats: scored.filter((s) => scored[0].score - s.score <= TOO_CLOSE).slice(0, 6).map((s) => s.id), score: scored[0].score };
}

// Is this number part of the bottle's name or size? ("Old Forester 1920", "Seagram's 7", "Tito's 1.75")
function inItsName(number: string, match: Match, items: Stocked[]): boolean {
    return match.formats.some((id) => {
        const item = items.find((i) => i.format.id === id)!;
        return item.name.includes(number) || (number !== "1" && item.size.includes(number));
    });
}


// ===== Putting it together =====

export interface Heard {
    said: string;            // the name, as heard: "titos"
    formats: string[];       // what it could be: one = sure, a few = ask which, none = not found
    cases: number | null;
    units: number | null;    // both null = no amount heard
    add: boolean;
}

export type Understood =
    | { does: "undo" | "stop" }
    | { does: "count"; heard: Heard[] };

const hasAmount = (h: Heard) => h.cases !== null || h.units !== null;

// Take the small words off both ends of a name: "of high life" -> "high life"
function trimName(list: string[], words: VoiceWords[]): string[] {
    const skip = (word: string | undefined) => inAny(words, (w) => w.filler, word) || inAny(words, (w) => w.one, word);
    let from = 0, to = list.length;
    while (from < to && skip(list[from])) from++;
    while (to > from && skip(list[to - 1])) to--;
    return list.slice(from, to);
}

function understandOne(text: string, words: VoiceWords[], items: Stocked[]): { heard: Heard[]; score: number } {
    const said = spokenWords(text);
    const result: Heard[] = [];
    let score = 0;
    const name = (from: number, to: number) => sameNumbers(trimName(said.slice(from, to), words), words);
    const save = (which: string[], match: Match, amount: Amount | null) => {
        result.push({ said: which.join(" "), formats: match.formats, cases: amount?.cases ?? null, units: amount?.units ?? null, add: amount?.add ?? false });
        score += match.score + (match.formats.length === 1 ? 0.3 : 0) + (amount ? 0.5 : 0);
    };

    // Every amount in what was said, left to right
    const amounts: Amount[] = [];
    for (let i = 0; i < said.length; i++) {
        const amount = readAmount(said, i, words);
        if (amount) {
            amounts.push(amount);
            i = amount.to - 1;
        }
    }

    // Only a number: it answers "how many?"
    if (amounts.length === 1 && name(0, amounts[0].from).length === 0 && name(amounts[0].to, said.length).length === 0) {
        save([], { formats: [], score: 0 }, amounts[0]);
        return { heard: result, score };
    }

    // "3 Tito's 2 Aperol": amounts first
    const last = amounts.at(-1);
    if (last && name(0, amounts[0].from).length === 0 && name(last.to, said.length).length > 0 && !inItsName(said[amounts[0].from], matchName(name(0, said.length), items), items)) {
        amounts.forEach((amount, n) => {
            const which = name(amount.to, amounts[n + 1]?.from ?? said.length);
            save(which, matchName(which, items), amount);
        });
        return { heard: result, score };
    }

    // "Tito's 3 Aperol 2": names first
    let from = 0;
    for (let n = 0; n < amounts.length; n++) {
        const amount = amounts[n];
        let which = name(from, amount.from);
        if (which.length === 0) continue;                     // starts with a number: "Four Roses 3"
        let match = matchName(which, items);
        // IF this "amount" is really in the name, it isn't the amount
        //     (there's another number after it, or else we'd be guessing: leave it for "how many?")
        const longer = name(from, amount.to);
        const full = matchName(longer, items);
        if (amount.to - amount.from === 1 && full.score >= match.score && inItsName(longer.at(-1)!, full, items)) {
            if (n + 1 < amounts.length && name(amount.to, amounts[n + 1].from).length === 0) continue;
            if (n + 1 === amounts.length && amount.to === said.length) break;
        }
        // "Old Forester 1920 2" got here with the number already in it
        which = name(from, amount.from);
        match = matchName(which, items);
        save(which, match, amount);
        from = amount.to;
    }
    // A name with no amount after it
    const left = name(from, said.length);
    if (left.length > 0) save(left, matchName(left, items), null);
    return { heard: result, score };
}

// What was said -> what to do. The phone often offers a few versions of what it heard;
// the one that fits the bottles best is used
export function understand(versions: string[]): Understood {
    const words = voiceWords();
    for (const text of versions) {
        const all = spokenWords(text).join(" ");
        if (inAny(words, (w) => w.undo, all)) return { does: "undo" };
        if (inAny(words, (w) => w.stop, all)) return { does: "stop" };
    }
    const items = stock(words);
    let best: { heard: Heard[]; score: number } = { heard: [], score: -1 };
    for (const text of versions) {
        const next = understandOne(text, words, items);
        // Per thing heard, so splitting one name in two doesn't win
        const each = next.heard.length === 0 ? -1 : next.score / next.heard.length;
        if (each > best.score) best = { heard: next.heard, score: each };
    }
    return { does: "count", heard: best.heard };
}

// The bottle names for the phone to listen for (it takes about 100): what was counted in this area before comes first
export function namesToListenFor(areaId: string | null): string[] {
    const here = new Set(db.countLines.filter((l) => l.areaId === areaId).map((l) => l.formatId));
    const names = new Map<string, boolean>();
    for (const format of db.formats) {
        const name = findById(db.products, format.productId)?.name;
        if (name) names.set(name, (names.get(name) ?? false) || here.has(format.id));
    }
    return [...names.entries()].sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 100).map(([name]) => name);
}


// ===== Saving =====

// What was there before, so it can be undone
export interface Before {
    formatId: string;
    areaId: string | null;
    cases: number;
    units: number;
    caseSize?: number;
}

// Put one count in
//     Only the part that was said changes: "2 cases" leaves the loose bottles alone
//     "plus 2" adds to it
//     IF they said cases and this bottle doesn't come in cases -> null, nothing saved
export function saveHeard(countId: string, areaId: string | null, formatId: string, heard: Heard): Before | null {
    const line = findCountLine(countId, areaId, formatId);
    if (!hasAmount(heard) || (heard.cases !== null && heard.cases > 0 && caseSize(formatId) <= 1)) return null;
    const before: Before = { formatId, areaId, cases: line?.cases ?? 0, units: line?.units ?? 0, caseSize: line && line.cases > 0 ? countedCase(line) : undefined };
    const put = (now: number, said: number | null) => said === null ? now : Math.round((heard.add ? now + said : said) * 100) / 100;
    setCount(countId, areaId, formatId, put(before.cases, heard.cases), put(before.units, heard.units));
    return before;
}

export function undoHeard(countId: string, before: Before) {
    setCount(countId, before.areaId, before.formatId, before.cases, before.units, before.caseSize);
}

// Someone picked which bottle they meant: next time, those words go straight to it
//     IF another bottle had learned the same words, it forgets them (the newest pick is right)
//     onlyHere: staff can't change products, so their picks stay on this phone
const MOST_WAYS = 12;
const HERE_KEY = "agave.heard";     // { formatId: ["titos", ...] }

export function learnName(formatId: string, said: string, onlyHere = false) {
    const format = findById(db.formats, formatId);
    if (format === null || said.trim() === "") return;
    if (onlyHere) {
        const here = learnedHere();
        for (const id of Object.keys(here)) here[id] = here[id].filter((way) => way !== said);
        here[formatId] = [...(here[formatId] ?? []), said].slice(-MOST_WAYS);
        try { localStorage.setItem(HERE_KEY, JSON.stringify(here)); } catch { /* storage blocked: it asks again next time */ }
        return;
    }
    for (const other of db.formats) {
        if (other.heardAs?.includes(said)) other.heardAs = other.heardAs.filter((way) => way !== said);
    }
    format.heardAs = [...(format.heardAs ?? []), said].slice(-MOST_WAYS);
    commit();
}

function learnedHere(): Record<string, string[]> {
    try {
        return JSON.parse(localStorage.getItem(HERE_KEY) ?? "{}") as Record<string, string[]>;
    } catch {
        return {};
    }
}

// Signed out, or lost a location: what this phone learned goes too
export function forgetLearnedHere() {
    try { localStorage.removeItem(HERE_KEY); } catch { /* nothing was kept */ }
}
