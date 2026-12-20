// ===== place-email.ts =====
// The email an owner gets right after deleting a place (place-deleted function).
// Kept apart from the function so it can be tested without sending anything.
//
//     SUBJECT  "Taco Mamacita was deleted. You have 30 days to undo it."
//     BODY     sorry to see it go -> a big Restore button -> what comes back
//              -> the last day it can be restored -> Pro payments stopped, if it had Pro
//     FOOTER   "Didn't do this?" -> restore it and write to support

export interface DeletedPlace {
    placeName: string;
    restoreUrl: string;         // https://www.getagaveapp.com/#/restore/<code>
    restoreUntil: Date;         // the last moment it can come back
    people: number;             // how many others lost access (0 = just you)
    paymentsStopped?: boolean;  // it had Agave Pro, and that's been stopped
}

const SUPPORT = "support@getagaveapp.com";
const GREEN = "#2e6b50";

function esc(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// "Wednesday, December 30"
export function dayOf(when: Date): string {
    return when.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" });
}

export function deletedPlaceEmail(place: DeletedPlace) {
    const name = place.placeName.replace(/\s+/g, " ").trim().slice(0, 100) || "Your location";
    const until = dayOf(place.restoreUntil);
    const subject = name + " was deleted. You have 30 days to undo it.";
    const others = place.people === 0 ? "" : place.people === 1 ? " The 1 other person in it lost access too." : " The " + place.people + " other people in it lost access too.";

    const pro = place.paymentsStopped ? "You won't be charged for Agave Pro again, unless you restore it." : "";

    const text = [
        "We're sorry to see " + name + " go!",
        "",
        "Didn't mean to delete it? Restore it here, and everyone gets their access back:",
        place.restoreUrl,
        "",
        "Recipes, specs, counts, invoices and the team all come back exactly as they were." + others,
        "You can restore it until " + until + ". After that it's deleted for good.",
        ...(pro ? [pro] : []),
        "",
        "—",
        "Didn't do this? Restore it with the link above, then write to " + SUPPORT + "."
    ].join("\n");

    const html = '<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1c1a;max-width:520px;margin:0 auto;padding:24px 8px">'
        + '<p style="font-size:15px;color:' + GREEN + ';font-weight:700;margin:0 0 20px">Agave</p>'
        + '<h1 style="font-size:22px;margin:0 0 12px">We\'re sorry to see ' + esc(name) + " go!</h1>"
        + '<p style="font-size:16px;line-height:1.5;margin:0 0 20px">Didn\'t mean to delete it? Restore it, and everyone gets their access back.</p>'
        + '<p style="margin:0 0 24px"><a href="' + esc(place.restoreUrl) + '" style="display:inline-block;background:' + GREEN
        + ';color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:8px">Restore ' + esc(name) + "</a></p>"
        + '<p style="font-size:14px;line-height:1.5;color:#555;margin:0 0 8px">Recipes, specs, counts, invoices and the team all come back exactly as they were.' + esc(others) + "</p>"
        + '<p style="font-size:14px;line-height:1.5;color:#555;margin:0 0 24px">You can restore it until <strong>' + esc(until) + "</strong>. After that it's deleted for good.</p>"
        + (pro ? '<p style="font-size:14px;line-height:1.5;color:#555;margin:0 0 24px">' + esc(pro) + "</p>" : "")
        + '<hr style="border:none;border-top:1px solid #eee;margin:0 0 12px">'
        + '<p style="font-size:13px;color:#777;margin:0">Didn\'t do this? Restore it with the button above, then write to <a href="mailto:' + SUPPORT + '">' + SUPPORT + "</a>.</p>"
        + "</div>";

    return { subject, text, html };
}
