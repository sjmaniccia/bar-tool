// ===== team.ts =====
// The Team page's reads and changes. The rules (who can invite whom, a place
// always keeps an owner) live in the database, in schema.sql; these just ask.

import { supabase } from "./client";
import { refreshPlaces, rememberMyName } from "./session";
import { isNative, WEB_ADDRESS } from "../native";
import { plainError } from "./plainErrors";
import { t } from "../language";
import type { Role } from "./sync";

export interface Member {
    userId: string;
    email: string;
    name: string;           // what they call themselves ("Mom"), "" = not set (recipes-only.sql)
    nickname: string;       // shown instead of the name ("Jess"), "" = none (nickname.sql)
    role: Role;
    gm: boolean;            // a manager who's the GM (gm.sql)
    joinedAt: string;
}

export interface Invite {
    id: string;
    email: string;
    role: Role;
    createdAt: string;
}

export async function listMembers(placeId: string): Promise<Member[]> {
    const { data, error } = await supabase!.from("members").select("*").eq("bar_id", placeId).order("joined_at");
    if (error) throw error;
    return data.map((m) => ({ userId: m.user_id, email: m.email, name: m.display_name ?? "", nickname: m.nickname ?? "", role: m.role, gm: m.gm === true, joinedAt: m.joined_at }));
}

// The name others see on recipes I add ("Added by Mom"), in every location I'm in
//     also kept on the account, for locations I join later
export async function setMyName(name: string): Promise<string | null> {
    const { error } = await supabase!.rpc("set_my_name", { new_name: name });
    if (error) return plainError(error.message);
    await supabase!.auth.updateUser({ data: { name: name.trim() } });
    rememberMyName(name);
    return null;
}

// What to call someone: their nickname, their name, or the start of their email ("sarah" from sarah@…)
export function nameOf(member: Pick<Member, "name" | "email"> & { nickname?: string }): string {
    if (member.nickname) return member.nickname;
    if (member.name) return member.name;
    const start = member.email.split("@")[0].replace(/[._-]+/g, " ").trim();
    return start.charAt(0).toUpperCase() + start.slice(1);
}

// Only owners and managers can see invites (others get an empty list)
export async function listInvites(placeId: string): Promise<Invite[]> {
    const { data, error } = await supabase!.from("invites").select("id, email, role, created_at").eq("bar_id", placeId).order("created_at");
    if (error) throw error;
    return data.map((i) => ({ id: i.id, email: i.email, role: i.role, createdAt: i.created_at }));
}

// Each returns an error message, or null if it worked
export async function invite(placeId: string, email: string, role: Role): Promise<string | null> {
    const clean = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return t("That doesn't look like an email address.");
    const { error } = await supabase!.from("invites").insert({ bar_id: placeId, email: clean, role });
    if (error?.code === "23505") return clean + " is already invited.";
    return error ? error.message : null;
}

export async function cancelInvite(inviteId: string): Promise<string | null> {
    const { error } = await supabase!.from("invites").delete().eq("id", inviteId);
    return error ? error.message : null;
}

export async function setRole(placeId: string, userId: string, role: Role): Promise<string | null> {
    const { error } = await supabase!.rpc("set_member_role", { target_bar: placeId, target_user: userId, new_role: role });
    if (!error) await refreshPlaces();
    return error ? error.message : null;
}

// Make someone the GM, or take it back (owners only; gm.sql). They become a manager if they weren't.
export async function setGm(placeId: string, userId: string, on: boolean): Promise<string | null> {
    const { error } = await supabase!.rpc("set_gm", { target_bar: placeId, target_user: userId, is_gm: on });
    if (!error) await refreshPlaces();
    if (error && /function/.test(error.message)) return "The GM level isn't set up yet: run supabase/gm.sql.";
    return error ? error.message : null;
}

export async function removeMember(placeId: string, userId: string): Promise<string | null> {
    const { error } = await supabase!.rpc("remove_member", { target_bar: placeId, target_user: userId });
    return error ? error.message : null;
}

export async function renamePlace(placeId: string, name: string): Promise<string | null> {
    const { error } = await supabase!.from("bars").update({ name: name.trim() }).eq("id", placeId);
    if (!error) await refreshPlaces();
    return error ? error.message : null;
}

export const ROLE_NOTES: Record<Role, string> = {
    owner: "Everything, including who's on the team",
    manager: "Everything except changing owners and managers",
    staff: "Shared recipes and menus, training, the prep list and logging waste"
};


// ===== Invite links (team-links.sql) =====
// A link anyone can open to join the place: shown as a QR code, or texted.

export interface InviteLink {
    code: string;
    shortCode: string;      // "KM7Q2PXR", typed instead of opening the link ("" before team-codes.sql)
    role: Role;
    url: string;
    expiresAt: string;
    uses: number;
}

// Where a link points: the website, with ?join=<code>
//     In the iPhone app the page's own address is capacitor://localhost, which isn't a link
//     anywhere else (Messages shows it as plain text, the camera can't read the QR code),
//     so links made in the app point to the website. On an iPhone that page offers
//     "Open in the Agave app" (agave://join?join=<code>).
export function linkUrl(code: string): string {
    const site = isNative ? WEB_ADDRESS : location.origin + location.pathname;
    return site + "?join=" + code;
}

// A one-time link that hands the open location to its real owner (owner-handoff.sql):
// whoever opens it becomes the owner, and I become a manager. Works for 7 days.
export async function makeHandoffLink(placeId: string): Promise<{ url: string } | { error: string }> {
    const { data, error } = await supabase!.rpc("make_handoff_link", { target_bar: placeId });
    if (error) return { error: error.message.includes("function") ? "Hand-over isn't set up yet: run owner-handoff.sql in Supabase." : error.message };
    return { url: linkUrl(data as string) };
}

// The same invite, opening the iPhone app instead of the website
export function appJoinUrl(code: string): string {
    return "agave://join?join=" + code;
}

// The newest working link for a role, or a new one -> the link, or an error message
export async function inviteLinkFor(placeId: string, role: Role): Promise<InviteLink | string> {
    const { data, error } = await supabase!.from("invite_links")
        .select("*")
        .eq("bar_id", placeId).eq("role", role).eq("revoked", false)
        .gt("expires_at", new Date(Date.now() + 24 * 3600 * 1000).toISOString())   // at least a day left
        .order("created_at", { ascending: false }).limit(1);
    if (error) return /invite_links/.test(error.message) ? "Invite links aren't set up yet: run supabase/team-links.sql." : error.message;
    const row = (data ?? []).find((l) => l.uses < l.max_uses);
    if (row) return { code: row.code, shortCode: row.short_code ?? "", role: row.role, url: linkUrl(row.code), expiresAt: row.expires_at, uses: row.uses };
    const made = await supabase!.rpc("make_invite_link", { target_bar: placeId, link_role: role });
    if (made.error) return made.error.message;
    const code = made.data as string;
    // Its typeable code is made by the database (team-codes.sql)
    const fresh = await supabase!.from("invite_links").select("*").eq("code", code).maybeSingle();
    const shortCode = (fresh.data as { short_code?: string } | null)?.short_code ?? "";
    return { code, shortCode, role, url: linkUrl(code), expiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString(), uses: 0 };
}

// Turn a link off and make a fresh one (if the QR code got out somewhere it shouldn't)
export async function replaceInviteLink(placeId: string, link: InviteLink): Promise<InviteLink | string> {
    const { error } = await supabase!.rpc("revoke_invite_link", { link_code: link.code });
    if (error) return error.message;
    return inviteLinkFor(placeId, link.role);
}

// What a link is for, before signing in -> {placeName, role}, or null if it doesn't work
//     alreadyIn = the location's id IF I'm in it, null IF I'm not,
//                 undefined IF the server can't say yet (invites.sql hasn't been run)
export interface LinkInfo {
    placeName: string;
    role: Role;
    recipeBook: boolean;
    alreadyIn?: string | null;
}

export async function peekInviteLink(code: string): Promise<LinkInfo | null> {
    const { data, error } = await supabase!.rpc("peek_invite_link", { link_code: code });
    const row = (data as { bar_name: string; role: Role; recipe_book?: boolean; already_in?: string | null }[] | null)?.[0];
    return error || !row ? null : { placeName: row.bar_name, role: row.role, recipeBook: row.recipe_book === true, alreadyIn: row.already_in };
}


// ===== Typeable codes and phone numbers (team-codes.sql) =====

// "KM7Q2PXR" -> "KM7Q-2PXR", easier to read out loud
export function showCode(shortCode: string): string {
    return shortCode.length === 8 ? shortCode.slice(0, 4) + "-" + shortCode.slice(4) : shortCode;
}

// The phone numbers of the people in a location (owners and managers only; others get none)
//     account id -> number
export async function teamPhones(placeId: string): Promise<Map<string, string>> {
    const { data, error } = await supabase!.rpc("team_phones", { target: placeId });
    if (error || !Array.isArray(data)) return new Map();
    return new Map((data as { user_id: string; phone: string }[]).map((p) => [p.user_id, p.phone]));
}

// A text message, ready in the phone's Messages app
//     to: a phone number, or "" to pick someone there
//     iPhones read "&body=", most Android phones "?body="; "?&body=" works on both
export function textLink(to: string, body: string): string {
    const number = to.replace(/[^0-9+]/g, "");
    return "sms:" + number + "?&body=" + encodeURIComponent(body);
}

// What an invite text says, in the sender's language (they see it before it goes)
export function inviteText(placeName: string, link: InviteLink): string {
    const code = link.shortCode ? " " + t("Or open Agave and type the code {code}.", { code: showCode(link.shortCode) }) : "";
    return t("Join {place} on Agave: {link}", { place: placeName, link: link.url }) + code;
}

// What a "way back in" text says, in the sender's language: where to go and which account they used
//     It never signs them in by itself: they still sign in as themselves (a link that did would
//     let whoever holds it into their account, and every location they're in).
export function wayBackText(placeName: string, member: Pick<Member, "email" | "name">, site: string): string {
    const first = (member.name || "").split(" ")[0];
    return (first ? t("Hi {name}!", { name: first }) + " " : "") + t("Here's your way back into {place} on Agave: {link}", { place: placeName, link: site })
        + "\n" + t("Sign in with {email}. Forgot your password? Tap \"Forgot password\" on the sign-in screen.", { email: member.email });
}
