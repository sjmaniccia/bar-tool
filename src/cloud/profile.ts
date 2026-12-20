// ===== profile.ts =====
// "About you": a new account's short first step (name, phone, what you do), and the same
// card in Account settings. Kept on the account itself (Supabase user_metadata), so it
// follows the person to every location they join.
//     name    shown on recipes they add ("Added by Jess") and on the team list
//     nickname  optional: shown instead of the name, at every location (supabase/nickname.sql)
//     phone   optional, for the people they work with
//     job     what they do, so Home suggests the right first steps
//     avatar  their picture's address (cloud/avatar.ts); Google sign-ins start with theirs

import type { User } from "@supabase/supabase-js";
import { supabase } from "./client";
import { setMyName } from "./team";
import { plainError } from "./plainErrors";
import { t } from "../language";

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
    nickname: string;       // "" = go by the name
    phone: string;
    job: Job | "";
    avatar: string;         // "" = no picture: initials instead
}

export function profileOf(user: User): Profile {
    const meta = user.user_metadata ?? {};
    return {
        name: String(meta.name ?? meta.full_name ?? "").trim().slice(0, 60),
        nickname: String(meta.nickname ?? "").trim().slice(0, 30),
        phone: String(meta.phone ?? "").trim(),
        job: JOBS.some((j) => j.id === meta.job) ? meta.job as Job : "",
        avatar: avatarOf(meta)
    };
}

// Their own picture first (agave_avatar: "" = they removed it), then the one Google or Facebook
// gave us. Ours has its own key because Google rewrites avatar_url at every sign-in.
function avatarOf(meta: Record<string, unknown>): string {
    const url = String("agave_avatar" in meta ? meta.agave_avatar ?? "" : meta.avatar_url ?? meta.picture ?? "");
    return /^https:\/\//.test(url) ? url : "";
}

// "Spencer Maniccia" -> "SM", "jess" -> "J", "" -> "?"
export function initialsOf(name: string, email = ""): string {
    const words = (name.trim() || email.split("@")[0]).split(/[\s._-]+/).filter(Boolean);
    if (words.length === 0) return "?";
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

// Ask a new account once: made in the last week and never saved
//     (accounts from before this step aren't stopped on their way in, and neither is anyone who
//     just typed their name to sign up: signUp in session.ts marks it saved)
export function needsProfile(user: User, now = Date.now()): boolean {
    if (user.user_metadata?.profile_saved === true) return false;
    const made = Date.parse(user.created_at ?? "");
    return Number.isFinite(made) && now - made < 7 * 86400000;
}

// "Jess", "(423) 555-0142", job -> on the account; the name also goes to every location they're in,
// and the number to their owners and managers
export async function saveProfile(profile: Profile): Promise<string | null> {
    if (profile.name.trim() === "") return t("Add your name, so your team knows who's who.");
    const failed = await setMyName(profile.name);
    if (failed) return failed;
    // The nickname too. Before nickname.sql is run it's only kept on the account, and that file brings it over
    const nickname = profile.nickname.trim();
    const nick = await supabase!.rpc("set_my_nickname", { new_nickname: nickname });
    if (nick.error && !/function/.test(nick.error.message)) return plainError(nick.error.message);
    // The number also goes where the owners and managers of my locations can see it (team-codes.sql),
    // so they can text me an invite or a way back in. Before that file is run, it's just skipped.
    const phone = await supabase!.rpc("set_my_phone", { new_phone: profile.phone.trim() });
    if (phone.error && !/function/.test(phone.error.message)) return plainError(phone.error.message);
    const { error } = await supabase!.auth.updateUser({ data: { nickname, phone: profile.phone.trim(), job: profile.job, profile_saved: true } });
    return error ? plainError(error.message) : null;
}
