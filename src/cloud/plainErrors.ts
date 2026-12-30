// ===== plainErrors.ts =====
// Supabase's error messages, in plainer words and in the language Agave is in.
// Shown on the sign-in, join and "About you" screens.
//
//     plainError("Invalid login credentials")  -> "That email and password don't match."
//     IF it's one of our own (raised in supabase/*.sql) -> its Spanish, when there is one
//     ELSE -> the message as it came, so it's never hidden

import { t } from "../language";

function known(message: string): string | null {
    if (/invalid login/i.test(message)) return t("That email and password don't match.");
    if (/email not confirmed/i.test(message)) return t("Confirm your email first: click the link we sent you.");
    if (/rate limit/i.test(message)) return t("Too many emails sent for now. Try again in an hour.");
    if (/different from the old password/i.test(message)) return t("That's your old password. Pick a new one.");     // before the length one: both say "password should be"
    if (/password should be/i.test(message)) return t("Use a password of at least 8 characters.");
    if (/provider is not enabled|unsupported provider/i.test(message)) return t("That sign-in isn't switched on yet. Use your email for now.");
    if (/already registered/i.test(message)) return t("That email already has an account. Sign in instead.");
    if (/for security purposes/i.test(message)) return t("Give it a minute, then try again.");
    if (/failed to fetch|load failed|network/i.test(message)) return t("Can't reach Agave right now. Check your connection, then try again.");
    // What the scanners send back (supabase/functions/_shared)
    const adds = /^The lines add up to (\S+) but the invoice says (\S+)\./.exec(message);
    if (adds) return t("The lines add up to {sum} but the invoice says {total}. A line may be missing or misread.", { sum: adds[1], total: adds[2] });
    const free = /^This location has used its (\d+) free recipe pages/.exec(message);
    if (free) return t("This location has used its {n} free recipe pages for this month. Get more with Agave Pro, or type recipes in by hand.", { n: free[1] });
    if (/^Only owners and managers can scan/.test(message)) return t("Only owners and managers can scan.");
    if (/^Claude (couldn't read|didn't return) the/.test(message)) return t("Couldn't read it this time. Try again, or try a sharper photo.");
    if (/^Scan limits aren't set up|^Scan(ning| permission) isn't set up/.test(message)) return t("Scanning isn't set up on this server yet.");
    const listed = [
        t("Photos must be JPEG, PNG or WebP and under 5 MB each."), t("Sign in first."), t("That recipe is too long for a grid."),
        t("That's too long to read at once. Try one recipe at a time."), t("This is part of Agave Pro. The owner can turn it on in Settings > Plan."),
        t("Type the recipe first."), t("No lines could be read. Try a sharper, flatter photo in good light."), t("No waste lines were found on this page."),
        t("There's a lot here and it may be cut off. Check the last recipe."), t("This invoice is very long and may be cut off. Check the last lines."),
        t("This sheet has a lot on it and may be cut off. Check the last lines."), t("Couldn't check your plan. Try again in a minute."),
        t("Couldn't check your scanning permission. Try again in a minute."), t("Allow AI scanning first, in Settings > AI scanning."),
        t("Paid plans aren't open yet. Nothing was charged."),
        t("You're not part of this place."), t("Square wasn't connected: only the person who tapped Connect Square can finish it."),
        // The invites (supabase/migrations/..._lock_down_invites.sql)
        t("Too many tries. Wait 15 minutes and try again."), t("You can't answer this request"), t("Someone already answered this request"),
        t("Add the email of the person this invite is for"), t("That doesn't look like an email address.")
    ];
    void listed;   // listed so each has its Spanish; t(message) below finds it
    return null;
}

export function plainError(message: string): string {
    return known(message) ?? t(message);
}

// An error that came in on a link that opened the app. Anyone can make a link, so its own words
// are never shown ("Your account is locked, call this number"): only ones we know, else the usual line
export function linkError(message: string): string {
    return known(message) ?? t("That link didn't work. It may have been used already, or it's over an hour old. Ask for a new one.");
}
