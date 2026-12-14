// ===== plainErrors.test.ts =====
// Every way signing in can go wrong says so plainly, in English and in Spanish.

import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../language";
import { linkError, plainError } from "./plainErrors";

// What Supabase and the phone really say
const RAW = [
    "Invalid login credentials",
    "Email not confirmed",
    "email rate limit exceeded",
    "Password should be at least 8 characters.",
    "Unsupported provider: provider is not enabled",
    "User already registered",
    "For security purposes, you can only request this after 43 seconds.",
    "New password should be different from the old password.",
    "TypeError: Failed to fetch",
    "Load failed",
    "This invite link doesn't work anymore. Ask for a new one."
];

afterEach(() => setLanguage("en"));

describe("plainError", () => {
    it("puts the common ones in plain words", () => {
        expect(plainError("Invalid login credentials")).toBe("That email and password don't match.");
        expect(plainError("New password should be different from the old password.")).toBe("That's your old password. Pick a new one.");
        expect(plainError("Load failed")).toMatch(/^Can't reach Agave/);
    });

    it("has Spanish for each of them", () => {
        const english = RAW.map(plainError);
        setLanguage("es");
        RAW.forEach((raw, i) => expect(plainError(raw)).not.toBe(english[i]));
    });

    it("never shows the words on a link someone else made", () => {
        expect(linkError("Your account is locked. Call 555-0199.")).toMatch(/^That link didn't work/);
        expect(linkError("Unsupported provider: provider is not enabled")).toMatch(/isn't switched on yet/);
    });

    it("never hides one it doesn't know", () => {
        expect(plainError("Something odd: 42")).toBe("Something odd: 42");
    });
});
