// ===== squareReturn.ts =====
// Coming back from Square's approval page, to finish connecting.
//
//     Square -> our server -> www.getagaveapp.com/#/sales?square=finish&code=...&state=...
//
//     CATCH    when the page opens: keep the code and take it out of the address
//     FINISH   once someone is signed in: hand it to the server, which only accepts it from the
//              person who tapped Connect Square. So nobody can send another bar's owner an
//              approval link and end up with that bar's sales.
//     IF nobody is signed in here (the iPhone app opens Square in Safari) -> the code waits
//     through sign-in, for as long as it's good (15 minutes)

import { t } from "../language";
import { toast } from "../feedback";
import { finishSquare } from "./pos";
import { plainError } from "./plainErrors";
import { useSession } from "./session";
import { useEffect } from "react";

const KEY = "agave.square";
const DEMO_KEY = "agave.demo";          // session.ts: this browser was looking at the demo
const GOOD_FOR = 15 * 60000;            // same as STATE_MINUTES in supabase/functions/square

interface Waiting {
    code: string;
    state: string;
    at: number;
}

// The code and state in "#/sales?square=finish&code=...&state=...", or null
export function readReturn(hash: string): { code: string; state: string } | null {
    const params = new URLSearchParams(hash.split("?")[1] ?? "");
    const code = params.get("code");
    const state = params.get("state");
    return params.get("square") === "finish" && code && state ? { code, state } : null;
}

// Run once, before the app reads the address or who's signed in (main.tsx)
export function catchSquareReturn() {
    const back = readReturn(location.hash);
    if (!back) return;
    try {
        localStorage.setItem(KEY, JSON.stringify({ ...back, at: Date.now() }));
        localStorage.removeItem(DEMO_KEY);
    } catch { /* storage blocked: they'll have to tap Connect Square again */ }
    history.replaceState(null, "", location.pathname + location.search + "#/sales");
}

function waiting(): Waiting | null {
    try {
        const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Waiting | null;
        if (kept && Date.now() - kept.at < GOOD_FOR) return kept;
        if (kept) localStorage.removeItem(KEY);
    } catch { /* unreadable: nothing waiting */ }
    return null;
}

// Is a connection waiting for someone to sign in? (the sign-in screen says so)
export function squareWaiting(): boolean {
    return waiting() !== null;
}

// The Square card asks to hear when it's done, so it can show the connection
const listeners = new Set<(placeId: string) => void>();
export function onSquareFinished(run: (placeId: string) => void): () => void {
    listeners.add(run);
    return () => { listeners.delete(run); };
}

export async function finishWaiting() {
    const kept = waiting();
    if (!kept) return;
    localStorage.removeItem(KEY);           // it only works once
    const result = await finishSquare(kept.code, kept.state);
    if ("error" in result) return toast(plainError(result.error), { tone: "warn" });
    toast(t("Square is connected."), { sound: "success" });
    for (const run of listeners) run(result.barId);
}

// In Gate: finish as soon as someone is signed in, whichever screen they land on
export function useSquareReturn() {
    const { mode, userId } = useSession();
    const signedIn = userId !== "" && ["ready", "pick", "waiting", "no-place"].includes(mode);
    useEffect(() => {
        if (signedIn) void finishWaiting();
    }, [signedIn]);
}
