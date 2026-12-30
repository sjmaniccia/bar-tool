// ===== plan.ts =====
// The open location's plan: Free, trying Pro, paying, or behind on a payment
// (supabase/billing.sql, then try-pro.sql).
//
//     LOAD      when a location opens (once, however many parts of a page ask), and again whenever the app comes back to the front or the
//               in-app browser closes (that's where Stripe checkout happens on an iPhone)
//     DEMO      no account (or no server) -> everything unlocked, so the demo shows it all
//     NOT SET   billing.sql not run yet -> unlocked too (nothing breaks mid-setup)
//     startTrial()     owners: the 30 days of Pro start now, once per location, no card
//     useSelling()     can Pro be bought yet? A switch on the server (PAYMENTS_OPEN), so it needs no app update
//     startCheckout(interval)  owners: Stripe's checkout page;  openBilling()  Stripe's billing page

import { useEffect, useState, useSyncExternalStore } from "react";
import { Browser } from "@capacitor/browser";
import { supabase } from "./client";
import { currentSession, useSession } from "./session";
import { isNative, openInSafari } from "../native";
import { t } from "../language";
import { plainError } from "./plainErrors";

export type PlanStatus = "demo" | "unknown" | "free" | "trialing" | "active" | "past_due" | "canceled";

export interface Plan {
    placeId: string | null;
    loaded: boolean;
    status: PlanStatus;
    isPro: boolean;
    trialEndsAt: Date | null;
    periodEnd: Date | null;
    interval: "month" | "year" | null;
    cancelAtPeriodEnd: boolean;
    hasBilling: boolean;
}

const UNLOCKED: Plan = { placeId: null, loaded: true, status: "demo", isPro: true, trialEndsAt: null, periodEnd: null, interval: null, cancelAtPeriodEnd: false, hasBilling: false };

let plan: Plan = UNLOCKED;
const listeners = new Set<() => void>();
function set(next: Plan) {
    plan = next;
    for (const l of listeners) l();
}

export async function loadPlan(placeId: string | null) {
    if (!supabase || placeId === null || currentSession().mode !== "ready") return set({ ...UNLOCKED, placeId });
    if (plan.placeId !== placeId) set({ ...UNLOCKED, placeId, loaded: false, status: "unknown" });
    const { data, error } = await supabase.rpc("my_plan", { target: placeId });
    if (currentSession().place?.id !== placeId) return;          // they switched places meanwhile
    const row = (data as { status: string; is_pro: boolean; trial_ends_at: string | null; period_end: string | null; billing_interval: string | null; cancel_at_period_end: boolean; has_billing: boolean }[] | null)?.[0];
    // No signal -> keep what we knew. Never knew -> unlocked (nothing breaks mid-setup)
    if (error && plan.placeId === placeId && plan.status !== "unknown") return;
    if (error || !row) return set({ ...UNLOCKED, placeId, status: "unknown" });
    set({
        placeId,
        loaded: true,
        status: row.status as PlanStatus,
        isPro: row.is_pro,
        trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null,
        periodEnd: row.period_end ? new Date(row.period_end) : null,
        interval: row.billing_interval === "year" ? "year" : row.billing_interval === "month" ? "month" : null,
        cancelAtPeriodEnd: row.cancel_at_period_end,
        hasBilling: row.has_billing
    });
}

function reload() {
    void loadPlan(currentSession().place?.id ?? null);
}

let watching = false;
function watch() {
    if (watching || typeof document === "undefined") return;
    watching = true;
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reload(); });
    if (isNative) void Browser.addListener("browserFinished", () => reload());
}

// The open location's plan, kept current
export function usePlan(): Plan {
    const session = useSession();
    const placeId = session.mode === "ready" ? session.place?.id ?? null : null;
    useEffect(() => {
        watch();
        // IF this place's plan is known, or being asked for right now -> don't ask again
        const asked = placeId !== null && plan.placeId === placeId && (plan.status !== "unknown" || !plan.loaded);
        if (!asked) void loadPlan(placeId);
    }, [placeId, session.mode]);
    return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => plan);
}

// "Try Pro" -> null once it's on, or what went wrong
//     IF it says no because someone already started it -> the fresh plan shows that
export async function startTrial(): Promise<string | null> {
    const placeId = currentSession().place?.id;
    if (!supabase || !placeId) return t("Sign in first.");
    const { error } = await supabase.rpc("start_pro_trial", { target: placeId });
    if (error && !/already used/.test(error.message)) return t("Couldn't start your trial. Check the connection and try again.");
    await loadPlan(placeId);
    return plan.isPro ? null : t("This location already used its free trial.");
}

// Ask the billing function for a Stripe page, then open it (in-app browser on an iPhone)
async function openStripe(body: Record<string, unknown>): Promise<string | null> {
    const placeId = currentSession().place?.id;
    if (!supabase || !placeId) return t("Sign in first.");
    const { data, error } = await supabase.functions.invoke("billing", { body: { barId: placeId, ...body } });
    const url = (data as { url?: string } | null)?.url;
    if (error || !url) {
        let message = t("Couldn't open checkout. Try again in a minute.");
        try {
            const reply = await (error as { context?: Response })?.context?.json();
            if (reply?.error) message = plainError(reply.error);
        } catch { /* keep the general message */ }
        return message;
    }
    if (isNative) await openInSafari(url);
    else location.href = url;
    return null;
}

// Can Pro be bought yet?   null = still asking
//     IF it can't be asked right now -> true: the button shows, and the server still refuses if it's off
export function useSelling(): boolean | null {
    const placeId = useSession().place?.id ?? null;
    const [open, setOpen] = useState<boolean | null>(null);
    useEffect(() => {
        if (!supabase || placeId === null) return;
        let current = true;
        void supabase.functions.invoke("billing", { body: { action: "selling" } })
            .then(({ data, error }) => { if (current) setOpen(error ? true : (data as { open?: boolean } | null)?.open === true); });
        return () => { current = false; };
    }, [placeId]);
    return open;
}

export const startCheckout = (interval: "month" | "year") => openStripe({ action: "checkout", interval });
export const openBilling = () => openStripe({ action: "portal" });
