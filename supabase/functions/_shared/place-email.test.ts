import { describe, expect, test } from "vitest";
import { dayOf, deletedPlaceEmail } from "./place-email";

const base = {
    placeName: "Taco Mamacita",
    restoreUrl: "https://app.getagaveapp.com/#/restore/abc123",
    restoreUntil: new Date("2026-12-30T20:00:00Z"),
    people: 5
};

describe("deleted place email", () => {
    test("says sorry, links the restore page, and gives the last day", () => {
        const mail = deletedPlaceEmail(base);
        expect(mail.subject).toBe("Taco Mamacita was deleted. You have 30 days to undo it.");
        expect(mail.text).toContain("We're sorry to see Taco Mamacita go!");
        expect(mail.text).toContain("https://app.getagaveapp.com/#/restore/abc123");
        expect(mail.text).toContain("Wednesday, December 30");
        expect(mail.text).toContain("The 5 other people in it lost access too.");
        expect(mail.html).toContain('href="https://app.getagaveapp.com/#/restore/abc123"');
        expect(mail.html).toContain("Restore Taco Mamacita");
    });

    test("just you, and one other person, read right", () => {
        expect(deletedPlaceEmail({ ...base, people: 0 }).text).not.toContain("lost access");
        expect(deletedPlaceEmail({ ...base, people: 1 }).text).toContain("The 1 other person in it lost access too.");
    });

    test("says Pro payments stopped, only when there were any", () => {
        expect(deletedPlaceEmail(base).text).not.toContain("charged");
        const mail = deletedPlaceEmail({ ...base, paymentsStopped: true });
        expect(mail.text).toContain("You won't be charged for Agave Pro again, unless you restore it.");
        expect(mail.html).toContain("charged for Agave Pro again");
    });

    test("a name with HTML in it shows as text", () => {
        const mail = deletedPlaceEmail({ ...base, placeName: "<b>Bar</b> & Grill" });
        expect(mail.html).toContain("&lt;b&gt;Bar&lt;/b&gt; &amp; Grill");
        expect(mail.html).not.toContain("<b>Bar</b>");
    });

    test("the day is Eastern time", () => {
        expect(dayOf(new Date("2026-12-31T03:00:00Z"))).toBe("Wednesday, December 30");
    });
});
