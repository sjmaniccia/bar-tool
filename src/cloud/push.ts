// ===== push.ts =====
// Notifications on the iPhone (one switch per phone, in Settings > Notifications):
//     TONIGHT'S NOTES   to everyone else at the location (supabase/note-alerts.sql)
//     PRICE CHANGES     by a manager, to the owners and GM (supabase/price-alerts.sql)
//
//     ON THE iPHONE   turnOnPush()  asks iOS once, then saves this phone's token on my account,
//                                   so push-alerts can reach it. Asked from a button, never on launch.
//                     refreshPush() on each open: the token can change; keep the saved one current
//                     forgetPush()  on sign-out: this phone stops getting my alerts
//                     onPushTapped() a notification was tapped: open what it's about
//     AFTER A CHANGE  nudgeAlerts(placeId)  my app pokes push-alerts once everything has reached the server
//                     (session.ts calls allSent() whenever syncing finishes)
//                                   (the server decides what's new, what it says and who hears it)
//     IN THE APP      loadAlerts(placeId)   the last week's alerts, for the card on Home (owners and GM)
//                     seen / markSeen     per phone: the card shows only what's new since "Heard!"
// Push needs the Apple secrets (supabase/functions/_shared/apns.ts); without them the card on
// Home still shows every change.

import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "./client";
import { isNative } from "../native";
import { plainError } from "./plainErrors";
import { language, t } from "../language";

const TOKEN_KEY = "agave.push.token";

export type PushState = "on" | "off" | "blocked" | "unsupported";

export async function pushState(): Promise<PushState> {
    if (!isNative) return "unsupported";
    try {
        const { receive } = await PushNotifications.checkPermissions();
        if (receive === "denied") return "blocked";
        return receive === "granted" && localStorage.getItem(TOKEN_KEY) ? "on" : "off";
    } catch {
        return "unsupported";
    }
}

// Register with Apple; the token arrives in a listener, then it's saved on my account
//     the listeners go away afterward, so doing this on every open doesn't pile them up
async function register(): Promise<string | null> {
    let finish: (token: string | null) => void = () => {};
    const answer = new Promise<string | null>((resolve) => { finish = resolve; });
    const listeners = await Promise.all([
        PushNotifications.addListener("registration", ({ value }) => finish(value)),
        PushNotifications.addListener("registrationError", () => finish(null))
    ]);
    const tooLong = setTimeout(() => finish(null), 15000);
    await PushNotifications.register();
    const token = await answer;
    clearTimeout(tooLong);
    for (const listener of listeners) void listener.remove();
    if (token === null) return t("Your iPhone didn't answer. Try again in a minute.");

    const { error } = await supabase!.rpc("save_push_token", { new_token: token, new_platform: "ios" });
    if (error) return plainError(error.message);
    localStorage.setItem(TOKEN_KEY, token);
    await supabase!.rpc("set_push_language", { my_token: token, new_language: language() });     // before note-alerts.sql: just English
    return null;
}

// "Turn on" -> null when it worked, or what went wrong
export async function turnOnPush(): Promise<string | null> {
    if (!isNative) return t("Notifications work in the Agave app on iPhone.");
    try {
        const asked = await PushNotifications.requestPermissions();
        if (asked.receive !== "granted") return t("Notifications are off for Agave. Turn them on in your iPhone's Settings > Agave > Notifications.");
        return await register();
    } catch {
        return t("Your iPhone didn't answer. Try again in a minute.");
    }
}

export async function refreshPush() {
    if ((await pushState()) === "on") await register();
}

// A notification was tapped: which location it's for, and the page it's about
//     also runs when the tap is what opened the app
export function onPushTapped(open: (placeId: string, path: string) => void) {
    if (!isNative) return;
    void PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const about = (notification.data ?? {}) as { barId?: string; recipeId?: string; page?: string };
        if (about.barId) open(about.barId, about.page === "team" ? "/team" : about.recipeId ? "/recipes/" + encodeURIComponent(about.recipeId) : "/tonight");
    });
}

// -> null when it worked. IF the server couldn't be told, the phone still counts as on: it would
//    keep getting them, and the next person to sign in here takes it over (save_push_token)
export async function forgetPush(): Promise<string | null> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    const { error } = await supabase!.rpc("forget_push_token", { old_token: token });
    if (error) return plainError(error.message);
    localStorage.removeItem(TOKEN_KEY);
    return null;
}

// I just changed a price or posted a note: once it's reached the server, ask push-alerts to send it
//     No signal (the walk-in cooler), or a weak one: it waits until the change is through,
//     however long that takes. push-alerts only ever sends each one once
const waiting = new Set<string>();      // locations with an alert to send

export function nudgeAlerts(placeId: string) {
    waiting.add(placeId);
}

// Syncing finished with nothing left to send (session.ts)
export function allSent(placeId: string) {
    if (waiting.delete(placeId)) sendAlerts(placeId);
}

// Ask push-alerts to send what's new right now (asking to join is already on the server)
export function sendAlerts(placeId: string) {
    if (supabase === null) return;
    void supabase.functions.invoke("push-alerts", { body: { barId: placeId } }).catch(() => {});
}

export interface PriceAlert {
    id: string;
    recipeId: string;
    recipeName: string;
    oldPrice: number | null;
    newPrice: number | null;
    byName: string;
    at: string;
}

// The last week's price alerts, newest first ([] for anyone who isn't an owner or the GM, or before price-alerts.sql)
export async function loadAlerts(placeId: string): Promise<PriceAlert[]> {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    // Only prices: someone asking to join is an alert too, and has its own list (team.ts)
    const { data, error } = await supabase!.from("alerts").select("*").eq("bar_id", placeId).eq("kind", "price").gte("created_at", since).order("created_at", { ascending: false }).limit(20);
    if (error || !data) return [];
    return data.map((a) => ({
        id: a.id, recipeId: a.recipe_id, recipeName: a.recipe_name, byName: a.by_name, at: a.created_at,
        oldPrice: a.old_price === null ? null : Number(a.old_price), newPrice: a.new_price === null ? null : Number(a.new_price)
    }));
}

const SEEN_KEY = (placeId: string) => "agave.alerts.seen." + placeId;

export function seenUntil(placeId: string): string {
    return localStorage.getItem(SEEN_KEY(placeId)) ?? "";
}

export function markSeen(placeId: string, at: string) {
    localStorage.setItem(SEEN_KEY(placeId), at);
}
