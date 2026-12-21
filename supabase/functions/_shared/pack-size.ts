// ===== pack-size.ts =====
// Reads how something is packed off an invoice line: "12X750ML", "4/6/12 OZ", "4/10 LB".
// The scanner (invoice-scan.ts) and the app (src/data/invoiceScan.ts) both use it, so they agree.
// No network in here, so the app's tests can check it.
//
//     TIDY     write every spelling the same way: "LTR" -> "L", "50#" -> "50 LB", "1/2 GAL" -> "0.5 GAL"
//     KEG      "1/2 BBL", "SIXTEL", "50L KEG"
//     CHAIN    numbers joined by / or X, then a size: multiply all but the last ("4/6/12 OZ" = 24 x 12 oz)
//     SINGLE   one size, and the count written somewhere else ("750ML 12PK", or "12" in the pack column)
//     COUNT    no size at all: "200 CT", "15 DZ", "6/#10"
//     SOLD BY  the price is for one pound or one bottle -> that's the size, whatever the case holds
//
// sure = FALSE when a person should look: a case with nothing saying how many are in it, or a
// number that could mean two things. A wrong guess here makes a $20 bottle cost $240.

export interface Pack {
    unitsPer: number;      // how many in one of what was bought (12 bottles in a case)
    size: number;          // how big one is
    unit: string;          // "ml", "fl oz", "gal", "quart", "pint", "lb", "oz (wt)", "g", "kg", "each"
    packaging: string;     // "bottle", "can", "keg", "jug", "bag"...
    sure: boolean;
}

const KEG_GALLONS: [RegExp, number][] = [
    [/\b1\/2\s*(BBL|BARREL|KEG)|\bHALF\s*(BBL|BARREL|KEG)/, 15.5],
    [/\b1\/4\s*(BBL|BARREL|KEG)|\bQUARTER\s*(BBL|BARREL|KEG)/, 7.75],
    [/\b1\/6\s*(BBL|BARREL|KEG)|\bSIXTEL\b|\bSIXTH\s*(BBL|BARREL|KEG)/, 5.17]
];

// Every way a size is spelled -> the one spelling used below
const SPELLINGS: [RegExp, string][] = [
    [/(\d)\s*(?:MILLILITERS?|MLS?)\b/g, "$1 ML"],
    [/(\d)\s*CL\b/g, "$1 CL"],
    [/(\d)\s*(?:LITERS?|LITRES?|LTRS?|LT|L)\b/g, "$1 L"],
    [/(\d)\s*(?:FLUID OUNCES?|FL\.?\s*OZ\.?)(?![A-Z])/g, "$1 FLOZ"],
    [/(\d)\s*(?:OUNCES?|OZS?)\b/g, "$1 OZ"],
    [/(\d)\s*(?:GALLONS?|GALS?|GL|GA)\b/g, "$1 GAL"],
    [/(\d)\s*(?:QUARTS?|QTS?)\b/g, "$1 QT"],
    [/(\d)\s*(?:PINTS?|PTS?)\b/g, "$1 PT"],
    [/(\d)\s*(?:POUNDS?|LBS?)\b/g, "$1 LB"],
    [/(\d)\s*#(?!\s*\d)/g, "$1 LB"],                 // "50#" is pounds; "#10" is a can size
    [/(\d)\s*(?:KILOS?|KGS?)\b/g, "$1 KG"],
    [/(\d)\s*(?:GRAMS?|GR|GMS?|G)\b/g, "$1 G"],
    [/(\d)\s*(?:COUNT|CNT|CT)\b/g, "$1 CT"],
    [/(\d)\s*(?:DOZEN|DOZ|DZ)\b/g, "$1 DZ"],
    [/(\d)\s*(?:PACKS?|PKS?)\b/g, "$1 PK"]
];

const SIZES: Record<string, { by: number; unit: string; packaging: string }> = {
    ML: { by: 1, unit: "ml", packaging: "bottle" },
    CL: { by: 10, unit: "ml", packaging: "bottle" },
    L: { by: 1000, unit: "ml", packaging: "bottle" },
    GAL: { by: 1, unit: "gal", packaging: "jug" },
    QT: { by: 1, unit: "quart", packaging: "carton" },
    PT: { by: 1, unit: "pint", packaging: "carton" },
    LB: { by: 1, unit: "lb", packaging: "bag" },
    KG: { by: 1, unit: "kg", packaging: "bag" },
    G: { by: 1, unit: "g", packaging: "bag" }
};
const WEIGHTS = ["LB", "KG", "G"];

// 1 GAL, 12 OZ... an amount and how it's measured (the spellings are already tidied)
const NUMBER = "(\\d+(?:\\.\\d+)?|\\.\\d+)";
const MEASURE = "(ML|CL|L|FLOZ|OZ|GAL|QT|PT|LB|KG|G)\\b";
const CHAIN = new RegExp("(?:^|[^\\d./])((?:\\d+\\s*[/X*]\\s*)+)" + NUMBER + "\\s*" + MEASURE);
const BACKWARD = new RegExp("(?:^|[^\\d./])" + NUMBER + "\\s*" + MEASURE + "\\s*[/X*]\\s*(\\d+)(?![\\d.]|\\s*(?:ML|CL|L|FLOZ|OZ|GAL|QT|PT|LB|KG|G)\\b)");
const SINGLE = new RegExp("(?:^|[^\\d./])" + NUMBER + "\\s*" + MEASURE);
const PACKS = /(?:^|[^\d./])((?:\d+\s*[/X*]\s*)*)(\d+)\s*PK\b/;
const COUNT = /(?:^|[^\d./])((?:\d+\s*[/X*]\s*)*)(\d+)\s*CT\b/;
const DOZENS = /(?:^|[^\d./])((?:\d+\s*[/X*]\s*)*)(\d+)\s*DZ\b/;
const IN_A_CASE = /(?:^|[^\d./])(\d+)\s*(?:BTLS?|BOTTLES|CANS|PER CASE|\/\s*(?:CS|CASE)\b)/;
const CAN_SIZE = /(?:^|[^\d./])(\d+)\s*[/X*]?\s*#\s*\d+/;        // "6/#10": six big cans

// An "OZ" is liquid for a drink and weight for food. These settle it; a usual drink size does too.
const DRINK = /\b(BTLS?|BOTTLES?|CANS?|NR|LNR|BEER|LAGER|ALE|IPA|STOUT|PILSNER|PORTER|SELTZER|CIDER|WINE|SODA|COLA|COKE|TONIC|JUICE|SYRUP|WATER|PUREE|MIXER|SAUCE|MILK|CREAM|OIL|VINEGAR|BITTERS|RUM|VODKA|GIN|TEQUILA|WHISKE?Y|BOURBON|LIQUEUR)\b/;
const FOOD = /\b(CHICKEN|BEEF|STEAKS?|SIRLOIN|RIBEYE|BURGERS?|PATT(?:Y|IES)|FILETS?|FILLETS?|SALMON|TUNA|COD|FISH|SHRIMP|CRAB|CHEESE|CHEDDAR|MOZZARELLA|PARMESAN|BACON|HAM|TURKEY|PORK|SAUSAGES?|WINGS?|RIBS?|FRIES|CHIPS|TORTILLAS?|BREAD|BUNS?|ROLLS?|DOUGH|PASTA|RICE|BEANS|NUTS?|PEANUTS|LETTUCE|SPINACH|HERBS?|SPICE|SALT|PEPPER|SUGAR|FLOUR|BUTTER|BERRIES|BLUEBERRIES|RASPBERRIES|BLACKBERRIES|STRAWBERRIES|MINT|BASIL)\b/;
const DRINK_SIZES = [7, 8, 8.4, 8.5, 11.2, 12, 12.7, 16, 16.9, 19.2, 20, 22, 24, 25, 25.4, 32, 33.8, 40, 64];
const PRODUCE = /\b(LIMES?|LEMONS?|ORANGES?|GRAPEFRUITS?|AVOCADOS?|APPLES?|PINEAPPLES?|CUCUMBERS?|TOMATO(?:ES)?)\b/;

const round = (n: number) => Math.round(n * 1000) / 1000;

function tidy(text: string): string {
    let t = text.toUpperCase().replace(/[×]/g, "X").replace(/\s+/g, " ");
    for (const [pattern, spelling] of SPELLINGS) t = t.replace(pattern, spelling);
    // Fractions: "2-1/2 GAL" -> "2.5 GAL", then "1/2 GAL" -> "0.5 GAL"
    t = t.replace(/(\d+)\s*-\s*1\/([24])\s*(?=GAL|LB)/g, (_, whole, part) => round(Number(whole) + 1 / Number(part)) + " ");
    return t.replace(/(^|[^\d])1\/([248])\s*(?=(?:GAL|LB|QT|PT|L)\b)/g, (_, before, part) => before + round(1 / Number(part)) + " ");
}

// "4/6/" -> 24; "" -> 1
function multiply(chain: string): number {
    let total = 1;
    for (const n of chain.match(/\d+/g) ?? []) total *= Number(n);
    return total;
}

// "12" and "OZ" -> a size, and whether the kind of ounce was clear
function sizeOf(amount: string, measure: string, text: string): { size: number; unit: string; packaging: string; sure: boolean } {
    const n = Number(amount);
    if (measure === "FLOZ" || measure === "OZ") {
        const food = measure === "OZ" && FOOD.test(text);
        const drink = measure === "FLOZ" || DRINK.test(text);
        if (food && !/\b(BTLS?|BOTTLES?|CANS?)\b/.test(text)) return { size: n, unit: "oz (wt)", packaging: "bag", sure: !DRINK.test(text) };
        return { size: n, unit: "fl oz", packaging: /\b(BTLS?|BOTTLES?|NR|LNR)\b/.test(text) ? "bottle" : "can", sure: drink || DRINK_SIZES.includes(n) };
    }
    const kind = SIZES[measure];
    const packaging = kind.packaging === "bottle" && /\bCANS?\b/.test(text) ? "can" : kind.packaging;
    return { size: round(n * kind.by), unit: kind.unit, packaging, sure: n > 0 };
}

// What the unit column says one of them is
type SoldBy = "weight" | "gallon" | "single" | "each" | "case" | "";
function soldBy(unit: string): SoldBy {
    const u = unit.trim().toUpperCase().replace(/\.$/, "");
    if (/^(LBS?|POUNDS?|#|KGS?|KILOS?)$/.test(u)) return "weight";
    if (/^(GALS?|GALLONS?)$/.test(u)) return "gallon";
    if (/^(BTLS?|BOTTLES?|BT|CANS?)$/.test(u)) return "single";
    if (/^(EA|EACH|PCS?|PIECES?|UNITS?)$/.test(u)) return "each";
    if (/^(CS|CSE|CASES?|CA|BX|BOX|BOXES|CTN|CARTONS?)$/.test(u)) return "case";
    return "";
}

// How many are in the case, when it's written apart from the size ("750ML 12PK", or "12" in the pack column)
//     -> null when nothing says
function countBeside(text: string, packColumn: string, size: { size: number; unit: string }): { count: number; sure: boolean } | null {
    const packs = text.match(PACKS);
    if (packs) {
        const count = multiply(packs[1]) * Number(packs[2]);
        // "BUD 12OZ 6PK" by the case is usually four of them, not one
        return { count, sure: packs[1] !== "" || size.unit !== "fl oz" };
    }
    const each = text.match(IN_A_CASE);
    if (each) return { count: Number(each[1]), sure: true };
    const count = text.match(COUNT);
    if (count) return { count: multiply(count[1]) * Number(count[2]), sure: true };
    // Only numbers in the pack column: "12", "4/6", or "12/750" with the ml left off
    const bare = packColumn.trim().toUpperCase().replace(/×/g, "X");
    if (!/^\d+(\.\d+)?(\s*[/X*]\s*\d+(\.\d+)?)*$/.test(bare)) return null;
    const numbers = bare.split(/[/X*]/).map(Number);
    const last = numbers[numbers.length - 1];
    if (numbers.length === 1 && last === size.size && last >= 100) return null;      // "750" is the size again, not how many ("12" beside 12 oz is)
    if (numbers.length > 1 && (last === size.size || last * 1000 === size.size)) numbers.pop();
    const total = numbers.reduce((all, n) => all * n, 1);
    return Number.isInteger(total) && total > 0 ? { count: total, sure: true } : null;
}

// The pack on a line: the words on it, the pack column and the unit column
export function readPack(description: string, packColumn = "", unit = ""): Pack {
    const t = tidy(packColumn + " ; " + description);
    const by = soldBy(unit);
    if (by === "weight") return { unitsPer: 1, size: 1, unit: /^K/i.test(unit.trim()) ? "kg" : "lb", packaging: "", sure: true };

    for (const [pattern, gallons] of KEG_GALLONS) {
        if (pattern.test(t)) return { unitsPer: 1, size: gallons, unit: "gal", packaging: "keg", sure: true };
    }
    if (by === "gallon") return { unitsPer: 1, size: 1, unit: "gal", packaging: "jug", sure: true };

    const read = packOnLine(t, packColumn, by);
    // A zero is a misread ("0/750ML"): ask, and never make a case of nothing
    const pack = read.unitsPer > 0 && read.size > 0 ? read : { ...read, unitsPer: read.unitsPer || 1, size: read.size || 1, sure: false };
    // Sold by the bottle: the price is for one, however many the case holds
    if (by === "single") return { ...pack, unitsPer: 1 };
    // "EA" next to "12/750ML" could be one bottle or one case
    if (by === "each" && pack.unitsPer > 1) return { ...pack, sure: false };
    return pack;
}

function packOnLine(t: string, packColumn: string, by: SoldBy): Pack {
    // Limes by the count, even with the case's weight printed too
    const count = t.match(COUNT);
    if (count && PRODUCE.test(t)) return { unitsPer: multiply(count[1]) * Number(count[2]), size: 1, unit: "each", packaging: "each", sure: true };

    const chain = t.match(CHAIN);
    if (chain) {
        const size = sizeOf(chain[2], chain[3], t);
        const unitsPer = multiply(chain[1]);
        return { ...size, unitsPer, sure: size.sure && unitsPer > 0 && size.size > 0 };
    }
    const backward = t.match(BACKWARD);
    if (backward) return { ...sizeOf(backward[1], backward[2], t), unitsPer: Math.max(1, Number(backward[3])) };

    const single = t.match(SINGLE);
    if (single && Number(single[1]) > 0) {
        const size = sizeOf(single[1], single[2], t);
        if (/\bKEG\b/.test(t) && size.packaging !== "bag") return { ...size, unitsPer: 1, packaging: "keg" };
        const beside = countBeside(t, packColumn, size);
        if (beside && !WEIGHTS.includes(single[2])) return { ...size, unitsPer: Math.max(1, beside.count), sure: size.sure && beside.sure };
        // A case of 750s with no count: anyone's guess. "40 LB" on a case is simply what's in it.
        const wholeCase = WEIGHTS.includes(single[2]) || (size.unit === "gal" && size.size >= 2);
        return { ...size, unitsPer: 1, sure: size.sure && (by !== "case" || wholeCase) };
    }

    // "12/750" in the pack column, with the ml left off
    const bare = packColumn.trim().match(/^(\d+)\s*[/Xx*]\s*(187|200|375|500|700|720|750|1000|1750)$/);
    if (bare) return { unitsPer: Number(bare[1]), size: Number(bare[2]), unit: "ml", packaging: "bottle", sure: true };

    const each = { size: 1, unit: "each", packaging: "each" };
    const big = t.match(CAN_SIZE);
    if (big) return { ...each, unitsPer: Number(big[1]), packaging: "can", sure: true };
    const dozens = t.match(DOZENS);
    if (dozens) return { ...each, unitsPer: multiply(dozens[1]) * Number(dozens[2]) * 12, sure: true };
    // "16/20 CT" is how big shrimp are, not how many came
    if (count) return { ...each, unitsPer: multiply(count[1]) * Number(count[2]), sure: count[1] === "" };
    const beside = countBeside(t, packColumn, each);
    if (beside) return { ...each, unitsPer: beside.count, sure: beside.sure };
    return { ...each, unitsPer: 1, sure: by === "each" || by === "single" };
}

// Take the sizes back out of a name: "TITO'S VODKA 12X750ML" -> "TITO'S VODKA"
export function withoutSizes(description: string): string {
    const number = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
    const measure = "(?:MLS?|CL|LITERS?|LTRS?|LT|L|FL\\.?\\s*OZ|OZ|GALS?|GALLONS?|GL|QTS?|PTS?|LBS?|KGS?|GR|G|CT|COUNT|DZ|DOZ|PKS?|PACKS?|BBL|BARREL)\\b";
    return description
        .replace(new RegExp("(^|\\s)(?:" + number + "\\s*[/X*-]\\s*)*" + number + "\\s*(?:" + measure + "|#(?!\\s*\\d))(?:\\s*[/X*]\\s*\\d+)?(?=\\s|$|[,;)])", "gi"), "$1")
        .replace(/(^|\s)\d+\s*\/\s*#\s*\d+/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}
