// ===== return-address.test.ts =====
// Only Agave's own addresses, however APP_URLS was typed.

import { expect, test } from "vitest";
import { isAgaveAddress } from "./return-address";

const LISTS = ["https://www.getagaveapp.com/, http://localhost:5173/", "https://www.getagaveapp.com,http://localhost:5173"];

test.each(LISTS)("with %s", (list) => {
    for (const good of ["https://www.getagaveapp.com/", "https://www.getagaveapp.com", "http://localhost:5173/", "https://www.getagaveapp.com/index.html"]) {
        expect(isAgaveAddress(good, list)).toBe(true);
    }
    for (const bad of ["https://www.getagaveapp.com.evil.example/", "https://www.getagaveapp.com@evil.example/", "http://www.getagaveapp.com/", "http://localhost:51730/",
        "javascript:alert(1)", "/sales", "", undefined, null]) {
        expect(isAgaveAddress(bad, list)).toBe(false);
    }
});

test("a folder on a shared site is only that folder, and an empty list allows nothing", () => {
    expect(isAgaveAddress("https://x.github.io/bar-tool/", "https://x.github.io/bar-tool")).toBe(true);
    expect(isAgaveAddress("https://x.github.io/bar-tool-2/", "https://x.github.io/bar-tool")).toBe(false);
    expect(isAgaveAddress("https://www.getagaveapp.com/", "")).toBe(false);
});
