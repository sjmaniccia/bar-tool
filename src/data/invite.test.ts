// ===== invite.test.ts =====
// Checks the invite's email and text: the link is whole and on its own line, so it's tappable.

import { describe, expect, test } from "vitest";
import { writeFileSync } from "node:fs";
import { DEFAULT_NOTE, inviteEmail, inviteText } from "./invite";

const invite = { manager: "Rick", note: "", from: "Jess", link: "https://sjmaniccia.github.io/bar-tool/?ref=b144570a" };

describe("invite", () => {
    test("the email: hello, the note, what it does, the link alone on a line, then who it's from", () => {
        const email = inviteEmail(invite);
        const lines = email.split("\n");
        expect(lines[0]).toBe("Hey Rick,");
        expect(email).toContain(DEFAULT_NOTE);
        expect(lines).toContain(invite.link);              // a line that's only the link
        expect(lines.at(-1)).toBe("Jess");
        expect(email.match(/^• /gm)).toHaveLength(6);
        if (process.env.WRITE_INVITE) writeFileSync(process.env.WRITE_INVITE, JSON.stringify({ email, text: inviteText(invite) }));
    });

    test("the text is short: no list, link on its own line", () => {
        const text = inviteText({ ...invite, manager: "", from: "" });
        expect(text.startsWith("Hey,")).toBe(true);
        expect(text).not.toContain("•");
        expect(text.split("\n")).toContain(invite.link);
    });
});
