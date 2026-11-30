// ===== profile.ts =====
// "About you": a new account's short first step (name, phone, what you do), and the same
// card in Account settings. Kept on the account itself (Supabase user_metadata), so it
// follows the person to every place they join.
//     name    shown on recipes they add ("Added by Jess") and on the team list
//     phone   optional, for the people they work with
//     job     what they do, so Home suggests the right first steps

import type { User } from "@supabase/supabase-js";
import { supabase } from "./client";
import { setMyName } from "./team";

export type Job = "owner" | "manager" | "bartender" | "server" | "kitchen" | "other";

export const JOBS: { id: Job; label: string }[] = [
    { id: "owner", label: "Owner" },
    { id: "manager", label: "Manager" },
    { id: "bartender", label: "Bartender" },
    { id: "server", label: "Server" },
    { id: "kitchen", label: "Kitchen" },
    { id: "other", label: "Something else" }
];

export interface Profile {
    name: string;
    phone: string;
    job: Job | "";
}

export function profileOf(user: User): Profile {
    const meta = user.user_metadata ?? {};
    return {
        name: String(meta.name ?? meta.full_name ?? "").trim().slice(0, 60),
        phone: String(meta.phone ?? "").trim(),
        job: JOBS.some((j) => j.id === meta.job) ? meta.job as Job : ""
    };
}

// Ask a new account once: made in the last week and never saved
//     (accounts from before this step aren't stopped on their way in)
export function needsProfile(user: User, now = Date.now()): boolean {
    if (user.user_metadata?.profile_saved === true) return false;
    const made = Date.parse(user.created_at ?? "");
    return Number.isFinite(made) && now - made < 7 * 86400000;
}

// "Jess", "(423) 555-0142", job -> on the account; the name also goes to every place they're in
export async function saveProfile(profile: Profile): Promise<string | null> {
    if (profile.name.trim() === "") return "Add your name, so your team knows who's who.";
    const failed = await setMyName(profile.name);
    if (failed) return failed;
    const { error } = await supabase!.auth.updateUser({ data: { phone: profile.phone.trim(), job: profile.job, profile_saved: true } });
    return error ? error.message : null;
}
