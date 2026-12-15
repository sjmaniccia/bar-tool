// ===== voiceCount.test.ts =====
// What a count said out loud turns into, in English and in Spanish.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLanguage } from "../language";
import { createCount, findCountLine, setCount } from "./inventory";
import { db, replaceAll } from "./storage";
import { sampleData } from "./sampleData";
import { learnName, namesToListenFor, saveHeard, spokenWords, undoHeard, understand, type Heard } from "./voiceCount";

// [id, name, size, packaging]
const BAR: [string, string, number, string][] = [
    ["titos", "Tito's Handmade Vodka", 750, "ml"],
    ["aperol", "Aperol", 750, "ml"],
    ["campari", "Campari", 750, "ml"],
    ["campari-l", "Campari", 1000, "ml"],
    ["highlife", "Miller High Life", 12, "oz"],
    ["lite", "Miller Lite", 12, "oz"],
    ["of86", "Old Forester 86", 750, "ml"],
    ["of1920", "Old Forester 1920", 750, "ml"],
    ["roses", "Four Roses Bourbon", 750, "ml"],
    ["seagrams", "Seagram's 7 Crown", 750, "ml"],
    ["espolon", "Espolòn Blanco", 750, "ml"],
    ["casamigos", "Casamigos Blanco", 750, "ml"],
    ["tresgen", "Tres Generaciones Plata", 750, "ml"],
    ["stgermain", "St-Germain", 750, "ml"],
    ["fernet", "Fernet-Branca", 750, "ml"]
];

beforeEach(() => {
    const data = sampleData();
    data.products = BAR.map(([id, name]) => ({ ...data.products[0], id: "p-" + id, name }));
    data.formats = BAR.map(([id, , unitSize, sizeUnit]) => ({ ...data.formats[0], id, productId: "p-" + id, unitSize, sizeUnit, packaging: "bottle", barcode: "" }));
    data.purchaseUnits = [{ ...data.purchaseUnits[0], id: "u1", formatId: "highlife", unitAmount: 24 }, { ...data.purchaseUnits[0], id: "u2", formatId: "titos", unitAmount: 12 }];
    data.countLines = [];
    replaceAll(data);
});
afterEach(() => setLanguage("en"));

const heard = (...versions: string[]): Heard[] => {
    const result = understand(versions);
    return result.does === "count" ? result.heard : [];
};
// "titos 3.4", "highlife 2c", "titos 2c+3", "campari|campari-l 2", "? 3", "titos -"
const short = (...versions: string[]) => heard(...versions).map((h) => {
    const amount = [h.cases === null ? "" : h.cases + "c", h.units === null ? "" : String(h.units)].filter(Boolean).join("+") || "-";
    return (h.formats.join("|") || "?") + " " + (h.add ? "more " : "") + amount;
}).join(", ");

describe("amounts", () => {
    it.each([
        ["Tito's 3", "titos 3"],
        ["Tito's three point four", "titos 3.4"],
        ["Tito's 3.4", "titos 3.4"],
        ["Tito's point four", "titos 0.4"],
        ["Tito's .4", "titos 0.4"],
        ["Tito's three and a half", "titos 3.5"],
        ["Tito's 3 1/2", "titos 3.5"],
        ["Tito's 3½", "titos 3.5"],
        ["Tito's half", "titos 0.5"],
        ["Tito's three quarters", "titos 0.75"],
        ["Tito's 2 and 4 tenths", "titos 2.4"],
        ["Tito's twenty four", "titos 24"],
        ["Tito's empty", "titos 0"],
        ["Tito's zero", "titos 0"],
        ["Tito's 2 cases", "titos 2c"],
        ["Tito's a case", "titos 1c"],
        ["Tito's two cases and three bottles", "titos 2c+3"],
        ["Tito's 3 full bottles", "titos 3"],
        ["Tito's plus 2", "titos more 2"],
        ["Tito's to", "titos 2"],
        ["Tito's for cases", "titos 4c"]
    ])("%s", (said, want) => expect(short(said)).toBe(want));
});

describe("names", () => {
    it.each([
        ["aperol 2", "aperol 2"],
        ["highlife 2 cases", "highlife 2c"],
        ["high life 2 cases", "highlife 2c"],
        ["Miller Lite 6", "lite 6"],
        ["es polo n 2", "espolon 2"],
        ["espolón 2", "espolon 2"],
        ["kasamigos 1", "casamigos 1"],
        ["Saint Germain 1.5", "stgermain 1.5"],
        ["for net Branca 2", "fernet 2"]
    ])("%s", (said, want) => expect(short(said)).toBe(want));

    it.each([
        ["Old Forester 1920 two", "of1920 2"],
        ["Old Forester 1920 2.5", "of1920 2.5"],
        ["Old Forester 86 3", "of86 3"],
        ["Four Roses 3", "roses 3"],
        ["4 roses 3", "roses 3"],
        ["Seagram's 7 two", "seagrams 2"],
        ["Seagram's 7", "seagrams -"],
        ["Tres Generaciones 2", "tresgen 2"]
    ])("keeps the number in a name: %s", (said, want) => expect(short(said)).toBe(want));

    it("two that fit as well as each other: asks", () => {
        expect(heard("Campari 2")[0].formats.sort()).toEqual(["campari", "campari-l"]);
        expect(heard("Old Forester 3")[0].formats.sort()).toEqual(["of1920", "of86"]);
        expect(heard("Miller 3")[0].formats.sort()).toEqual(["highlife", "lite"]);
    });

    it("a big bottle: by its size, or its nickname", () => {
        db.formats.push({ ...db.formats[0], id: "titos-h", unitSize: 1.75, sizeUnit: "L" });
        expect(heard("Tito's 3")[0].formats.sort()).toEqual(["titos", "titos-h"]);
        expect(short("Tito's 1.75 three")).toBe("titos-h 3");
        expect(short("Tito's handle 2")).toBe("titos-h 2");
        expect(short("Tito's 750 2")).toBe("titos 2");
    });

    it("the size settles it", () => {
        expect(short("Campari 750 2")).toBe("campari 2");
        expect(short("Campari 1 liter 2")).toBe("campari-l 2");
        expect(short("Campari liter 2.5")).toBe("campari-l 2.5");
    });

    it("something you don't stock isn't forced onto a bottle", () => {
        expect(short("Hendrick's 2")).toBe("? 2");
        expect(short("the weather is nice")).toBe("? -");
        expect(short("Jameson 3")).toBe("? 3");
    });

    it("uses the version of what it heard that fits best", () => {
        expect(short("app roll 2", "a parole 2", "Aperol 2")).toBe("aperol 2");
    });
});

describe("more than one thing at once", () => {
    it.each([
        ["Tito's 3 Aperol 2", "titos 3, aperol 2"],
        ["Tito's three point four, Aperol one and a half", "titos 3.4, aperol 1.5"],
        ["3 Tito's 2 Aperol", "titos 3, aperol 2"],
        ["two cases of High Life", "highlife 2c"],
        ["we have 3.4 of the Tito's", "titos 3.4"],
        ["a case of High Life", "highlife 1c"],
        ["Tito's", "titos -"],
        ["3", "? 3"],
        ["two cases", "? 2c"]
    ])("%s", (said, want) => expect(short(said)).toBe(want));
});

describe("in Spanish", () => {
    beforeEach(() => setLanguage("es"));
    it.each([
        ["Tito's tres punto cuatro", "titos 3.4"],
        ["Tito's 3,4", "titos 3.4"],
        ["Tito's tres y media", "titos 3.5"],
        ["Aperol media", "aperol 0.5"],
        ["Aperol treinta y dos", "aperol 32"],
        ["Aperol veinticuatro", "aperol 24"],
        ["dos cajas de High Life", "highlife 2c"],
        ["una caja de High Life", "highlife 1c"],
        ["Tito's dos cajas y tres botellas", "titos 2c+3"],
        ["Aperol más dos", "aperol more 2"],
        ["Aperol vacío", "aperol 0"],
        ["Tres Generaciones dos", "tresgen 2"],
        ["Campari un litro dos", "campari-l 2"],
        ["Tito's three point four", "titos 3.4"]
    ])("%s", (said, want) => expect(short(said)).toBe(want));
});

describe("said on its own", () => {
    it("undo and stop", () => {
        expect(understand(["Undo"])).toEqual({ does: "undo" });
        expect(understand(["scratch that"])).toEqual({ does: "undo" });
        expect(understand(["I'm done"])).toEqual({ does: "stop" });
        setLanguage("es");
        expect(understand(["Borra eso"])).toEqual({ does: "undo" });
        expect(understand(["ya terminé"])).toEqual({ does: "stop" });
    });

    it("silence is nothing", () => {
        expect(heard("")).toEqual([]);
        expect(heard()).toEqual([]);
        expect(spokenWords("Tito's, 3½!")).toEqual(["titos", "3", "1/2"]);
    });
});

describe("saving", () => {
    const say = (countId: string, text: string, areaId: string | null = null) => {
        const h = heard(text)[0];
        return saveHeard(countId, areaId, h.formats[0], h);
    };

    it("replaces the part that was said and leaves the rest", () => {
        const count = createCount();
        say(count, "Tito's 2 cases");
        say(count, "Tito's 3.4");
        expect(findCountLine(count, null, "titos")).toMatchObject({ cases: 2, units: 3.4, caseSize: 12 });
        say(count, "Tito's 1");
        expect(findCountLine(count, null, "titos")).toMatchObject({ cases: 2, units: 1 });
        say(count, "Tito's plus 0.2");
        expect(findCountLine(count, null, "titos")!.units).toBe(1.2);
    });

    it("undo puts back exactly what was there, case size and all", () => {
        const count = createCount();
        setCount(count, null, "titos", 2, 1, 6);
        const before = say(count, "Tito's 5 cases and 3 bottles")!;
        undoHeard(count, before);
        expect(findCountLine(count, null, "titos")).toMatchObject({ cases: 2, units: 1, caseSize: 6 });
        const empty = say(count, "Aperol 2")!;
        undoHeard(count, empty);
        expect(findCountLine(count, null, "aperol")).toBeNull();
    });

    it("cases of something that doesn't come in cases: nothing is saved", () => {
        const count = createCount();
        expect(say(count, "Aperol 2 cases")).toBeNull();
        expect(findCountLine(count, null, "aperol")).toBeNull();
    });

    it("remembers a pick, and the newest pick wins", () => {
        learnName("campari-l", "campari");
        expect(short("Campari 2")).toBe("campari-l 2");
        learnName("campari", "campari");
        expect(short("Campari 2")).toBe("campari 2");
        expect(db.formats.find((f) => f.id === "campari-l")!.heardAs).toEqual([]);
        learnName("stgermain", "sand jermaine");
        expect(short("sand Jermaine 3")).toBe("stgermain 3");
    });

    it("tells the phone each name once, this area's first, 100 at most", () => {
        const count = createCount();
        setCount(count, "walk-in", "lite", 0, 5);
        const names = namesToListenFor("walk-in");
        expect(names[0]).toBe("Miller Lite");
        expect(names.filter((n) => n === "Campari")).toHaveLength(1);
        expect(names.length).toBeLessThanOrEqual(100);
    });
});
