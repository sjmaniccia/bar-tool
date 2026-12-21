// ===== apns.ts =====
// Sending a push notification to an iPhone, straight through Apple (no other service).
//
//     apnsReady()               are the four Apple secrets set?
//     sendPush(token, title, body, data) -> "sent" | "gone" (the phone uninstalled or turned it off) | "failed"
//         never throws, so one phone's trouble can't stop the others. A dropped connection is tried twice
//
//     HOW   Apple wants a short signed note (a JWT) with each batch: it's signed with the .p8 key
//           from the Apple Developer site, using the phone's own crypto (ES256). It's good for
//           an hour, so it's made once per run of the function.
//
// Secrets (Supabase > Edge Functions > Secrets), from developer.apple.com > Keys:
//     APNS_KEY        the whole .p8 file's text, BEGIN/END lines included
//     APNS_KEY_ID     the key's 10-character ID
//     APNS_TEAM_ID    your Team ID (top right of the Apple Developer site)
//     APNS_TOPIC      the app's bundle id: com.getagaveapp.agave
//     APNS_SANDBOX    "true" while testing from Xcode; leave it out for TestFlight and the App Store

import { env } from "./scan-server.ts";

export function apnsReady(): boolean {
    return env("APNS_KEY") !== "" && env("APNS_KEY_ID") !== "" && env("APNS_TEAM_ID") !== "" && env("APNS_TOPIC") !== "";
}

// "-----BEGIN PRIVATE KEY-----\nMIGT...\n-----END..." -> the key bytes
//     (a secret pasted with its line breaks written out as \n works too)
function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
    const base64 = pem.replace(/-----[^-]+-----/g, "").replace(/\\n|\s+/g, "");
    return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function base64url(bytes: Uint8Array | string): string {
    const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
    let text = "";
    for (const b of raw) text += String.fromCharCode(b);
    return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cached: { jwt: string; madeAt: number } | null = null;

// The signed note Apple asks for (made again after 50 minutes; Apple allows up to 60)
export async function apnsJwt(now = Date.now()): Promise<string> {
    if (cached && now - cached.madeAt < 50 * 60 * 1000) return cached.jwt;
    const key = await crypto.subtle.importKey("pkcs8", pemBytes(env("APNS_KEY")), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const head = base64url(JSON.stringify({ alg: "ES256", kid: env("APNS_KEY_ID") }));
    const claims = base64url(JSON.stringify({ iss: env("APNS_TEAM_ID"), iat: Math.floor(now / 1000) }));
    const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + claims)));
    cached = { jwt: head + "." + claims + "." + base64url(signature), madeAt: now };
    return cached.jwt;
}

export async function sendPush(token: string, title: string, body: string, data: Record<string, string> = {}): Promise<"sent" | "gone" | "failed"> {
    try {
        return await askApple(token, title, body, data).catch(() => askApple(token, title, body, data));
    } catch (e) {
        console.error("push couldn't go out", e);
        return "failed";
    }
}

async function askApple(token: string, title: string, body: string, data: Record<string, string>): Promise<"sent" | "gone" | "failed"> {
    const host = env("APNS_SANDBOX") === "true" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
    const res = await fetch(host + "/3/device/" + token, {
        method: "POST",
        headers: {
            authorization: "bearer " + await apnsJwt(),
            "apns-topic": env("APNS_TOPIC"),
            "apns-push-type": "alert",
            "apns-priority": "10",
            "content-type": "application/json"
        },
        body: JSON.stringify({ aps: { alert: { title, body }, sound: "default" }, ...data })
    });
    if (res.ok) return "sent";
    const reason = await res.text().catch(() => "");
    // 410, or 400 BadDeviceToken: that phone isn't listening anymore, so stop trying it
    if (res.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(reason)) return "gone";
    console.error("push failed", res.status, reason);
    return "failed";
}
