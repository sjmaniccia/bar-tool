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
