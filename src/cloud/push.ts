// ===== push.ts =====
// Price-change alerts for owners and the GM (supabase/price-alerts.sql):
//
//     ON THE iPHONE   turnOnPush()  asks iOS once, then saves this phone's token on my account,
//                                   so push-alerts can reach it. Asked from a button, never on launch.
//                     refreshPush() on each open: the token can change; keep the saved one current
//                     forgetPush()  on sign-out: this phone stops getting my alerts
//     AFTER A CHANGE  nudgeAlerts(placeId)  the manager's app pokes push-alerts once the change has
//                                   synced (the alert itself is made by the database, not by this)
//     IN THE APP      loadAlerts(placeId)   the last week's alerts, for the card on Home (owners and GM)
//                     seen / markSeen     per phone: the card shows only what's new since "Heard!"
// Push needs the Apple secrets (supabase/functions/_shared/apns.ts); without them the card on
// Home still shows every change.

import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "./client";
import { isNative } from "../native";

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
function register(): Promise<string | null> {
    return new Promise((resolve) => {
        let done = false;
        const finish = (value: string | null) => { if (!done) { done = true; resolve(value); } };
        void PushNotifications.addListener("registration", async ({ value }) => {
            const { error } = await supabase!.rpc("save_push_token", { new_token: value, new_platform: "ios" });
            if (!error) localStorage.setItem(TOKEN_KEY, value);
            finish(error ? error.message : null);
        });
        void PushNotifications.addListener("registrationError", (e) => finish(e.error || "iOS didn't give Agave a notification token."));
        void PushNotifications.register();
        setTimeout(() => finish("No answer from iOS. Try again in a minute."), 15000);
    });
}

// "Turn on" -> null when it worked, or what went wrong
export async function turnOnPush(): Promise<string | null> {
    if (!isNative) return "Notifications work in the Agave app on iPhone.";
    const asked = await PushNotifications.requestPermissions();
    if (asked.receive !== "granted") return "Notifications are off for Agave. Turn them on in the iPhone's Settings > Agave > Notifications.";
    return register();
}

export async function refreshPush() {
    if ((await pushState()) === "on") await register();
}

export async function forgetPush() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    localStorage.removeItem(TOKEN_KEY);
    await supabase!.rpc("forget_push_token", { old_token: token });
}

// A manager just changed a price: once it has synced, ask push-alerts to send it.
// Twice, a little apart, in case the first try beat the sync (sending is only ever done once).
export function nudgeAlerts(placeId: string) {
    for (const wait of [4000, 15000]) {
        setTimeout(() => void supabase!.functions.invoke("push-alerts", { body: { barId: placeId } }).catch(() => {}), wait);
    }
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

// The last week's alerts, newest first ([] for anyone who isn't an owner or the GM, or before price-alerts.sql)
export async function loadAlerts(placeId: string): Promise<PriceAlert[]> {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { data, error } = await supabase!.from("alerts").select("*").eq("bar_id", placeId).gte("created_at", since).order("created_at", { ascending: false }).limit(20);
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
