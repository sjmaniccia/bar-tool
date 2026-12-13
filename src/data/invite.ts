// ===== invite.ts =====
// The words of "Bring Agave to work" (pages/Pitch.tsx), kept here so they can be tested.
//     EMAIL   the note, what Agave does in six lines, then the link
//     TEXT    the note and the link (texts should be short)
//
// Emails and texts started from a link (mailto:, sms:) can only be plain text, so the link is
// written out in full (https://...) on a line of its own: Mail, Gmail, Outlook and Messages
// all turn that into a tappable link. Nothing else on that line, so nothing gets glued onto it.

export const POINTS: { title: string; text: string }[] = [
    { title: "Pour cost you can trust", text: "Inventory, sales and invoices in one place. See what's missing, by the bottle, every week." },
    { title: "Specs everyone actually knows", text: "Staff practice the house specs on their phones. Change a spec and everyone relearns it." },
    { title: "Prep without the binder", text: "A daily prep list from pars, and recipes full screen at any batch size." },
    { title: "Tonight, handled", text: "Pre-shift notes staff tap Heard! on, the 86 list, and who's on tonight." },
    { title: "Know what earns its spot", text: "Menu engineering from real sales, and alerts when a vendor raises a price." },
    { title: "Works with what you have", text: "Toast, Square and 7shifts connect in minutes. Bills export to QuickBooks or Xero." }
];

export const DEFAULT_NOTE = "I've been using Agave for my own recipes and I think it'd help us. It does our pour cost, specs, prep and ordering in one app, and it sets up fast. Take a look?";
export const SUBJECT = "An app for the bar: Agave";

export interface Invite {
    manager: string;    // "Rick", or "" for none
    note: string;       // "" = the default note
    from: string;       // who's sending it, "" for none
    link: string;       // https://...
}

function hello(invite: Invite): string {
    return invite.manager.trim() ? "Hey " + invite.manager.trim() + "," : "Hey,";
}

function note(invite: Invite): string {
    return invite.note.trim() || DEFAULT_NOTE;
}

export function inviteEmail(invite: Invite): string {
    return [
        hello(invite),
        note(invite),
        "What it does:\n" + POINTS.map((p) => "• " + p.title + ". " + p.text).join("\n"),
        "Start here (no install, a few minutes):\n" + invite.link,
        invite.from.trim()
    ].filter(Boolean).join("\n\n");
}

export function inviteText(invite: Invite): string {
    return [hello(invite), note(invite), invite.link, invite.from.trim() ? "- " + invite.from.trim() : ""].filter(Boolean).join("\n\n");
}
