// ===== cook.ts =====
// The pieces of the full-screen recipe (pages/CookView.tsx), kept here so they can be tested:
//     steps    the directions, one step at a time
//     timers   "simmer 10 minutes" -> a 10 minute timer on that step
//     scale    amounts for ½×, 2×, 3× a batch

import { parseAmount } from "./utils";

// Split directions into steps
//     IF they're on separate lines (or numbered), each line is a step
//     ELSE split a paragraph into sentences
//     drop "1." / "Step 2:" numbering, since the screen numbers them
//         BUT an amount isn't a number of a step: "1.5 oz", "2-3 dashes", "10-minute rest" stay whole
const NUMBERING = /^(step\s*)?\d+\s*(?:[.):](?:\s+|(?=[^\d\s]))|-\s+(?![\d\s]))/i;

export function stepsOf(directions: string): string[] {
    const text = directions.trim();
    if (text === "") return [];
    let parts = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) {
        // Sentences: split after . ! ? followed by a space and a capital or a number
        parts = text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((p) => p.trim()).filter(Boolean);
    }
    return parts.map((p) => p.replace(NUMBERING, "").trim()).filter(Boolean);
}

// The first time in a step, in seconds (null = none)
//     Spanish too, for directions written in it: "10 minutos", "de 5 a 7 minutos", "1 hora"
//     "10 minutes", "10 min", "1 hour", "1½ hours", "1/2 hour", "1 1/4 hours", "30 sec",
//     "5-7 minutes" (uses the longer)
const AMOUNT = "\\d+\\s*[½¼¾⅓⅔]|\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔]";
const TIME = new RegExp("(?<!\\d)(?<!\\d[/.,])(" + AMOUNT + ")(?:\\s*(?:-|–|to|a)\\s*(" + AMOUNT + "))?\\s*(hours?|hrs?|horas?|minutes?|minutos?|mins?|seconds?|segundos?|secs?|segs?)\\b", "i");

export function timerOf(step: string): number | null {
    const match = step.match(TIME);
    if (!match) return null;
    const amount = parseAmount((match[2] ?? match[1]).replace(",", "."));
    const unit = match[3].toLowerCase();
    const seconds = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    const total = Math.round(amount * seconds);
    return total > 0 ? total : null;
}

// "10:00", "1:05:00"
export function clock(seconds: number): string {
    const s = Math.max(0, Math.round(seconds));
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return h > 0 ? h + ":" + pad(m) + ":" + pad(sec) : m + ":" + pad(sec);
}

// An amount times the batch size, rounded so it can be measured
//     counts (each) round to the nearest half: 2.5 eggs is fine, 2.37 isn't
//     measures round to the nearest 1/8 under 10, to a whole number above
export function scaled(amount: number, times: number, unit: string): number {
    const value = amount * times;
    if (unit === "each" || unit === "") return Math.max(0.5, Math.round(value * 2) / 2);
    if (value < 10) return Math.max(0.125, Math.round(value * 8) / 8);
    return Math.round(value);
}

// The batch sizes to offer, plus whatever the link asked for (prep list: ?x=1.5)
export function batchChoices(asked: number): number[] {
    const base = [0.5, 1, 2, 3];
    return base.includes(asked) ? base : [...base, asked].sort((a, b) => a - b);
}

// "½×", "1×", "1½×"
export function timesLabel(times: number): string {
    const whole = Math.floor(times);
    const half = times - whole >= 0.5 ? "½" : "";
    return (whole > 0 ? String(whole) : "") + half + "×";
}
