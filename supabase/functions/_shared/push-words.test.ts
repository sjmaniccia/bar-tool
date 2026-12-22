// ===== push-words.test.ts =====
// What each notification says, and who it says it's from.

import { describe, expect, test } from "vitest";
import { calledBy, joinWords, noteWords, priceWords } from "./push-words";

describe("notification words", () => {
    test("a person goes by nickname, then name, then the start of their email", () => {
        expect(calledBy({ nickname: "Jess", display_name: "Jessica Moreno", email: "jm@bar.com" })).toBe("Jess");
        expect(calledBy({ nickname: "", display_name: "Jessica Moreno", email: "jm@bar.com" })).toBe("Jessica Moreno");
        expect(calledBy({ display_name: "", email: "jm@bar.com" })).toBe("jm");
        expect(calledBy(undefined)).toBe("");
    });

    test("a note is in the phone's language, and still reads right with no name", () => {
        expect(noteWords("Dana", "en")).toBe("Dana posted a note for tonight");
        expect(noteWords("Dana", "es")).toBe("Dana dejó una nota para esta noche");
        expect(noteWords("", "en")).toBe("Your manager posted a note for tonight");
    });

    test("someone wants to join", () => {
        expect(joinWords("Jess", "en")).toBe("Jess wants to join. Open Team in Agave to approve them.");
        expect(joinWords("", "es")).toBe("Alguien quiere entrar. Abre Equipo en Agave para aprobar.");
    });

    test("a price change says both prices", () => {
        expect(priceWords({ by_name: "Jess", recipe_name: "Gimlet", old_price: 12, new_price: 13 })).toBe("Jess changed Gimlet: $12.00 → $13.00");
        expect(priceWords({ by_name: "Jess", recipe_name: "Gimlet", old_price: null, new_price: 13 })).toBe("Jess changed Gimlet: no price → $13.00");
    });
});
