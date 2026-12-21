// ===== tonight.ts =====
// What the team needs to know for this shift:
//
//     PRE-SHIFT NOTES   posted by owners and managers, on top of everyone's Home
//     86 LIST           what's out. Anyone on shift can 86 something; it comes back
//                       in by a manager, or by whoever 86'd it
//     HEARD!            tapping it on a note says "I read this"; the manager sees who has
//
// Everything belongs to one business day, which turns over at 5am (like counts).
// The next day it's off the screen: notes and 86s don't need clearing.
// A manager can pin an 86 to keep it on past today (still out tomorrow).
// The database checks the same rules (supabase/tonight.sql).

import { commit, db } from "./storage";
import { guessCountTime } from "./inventory";
import { me } from "./me";
import { makeId } from "./utils";
import type { Database, EightySix, PreshiftNote } from "./types";
import type { Role } from "../cloud/sync";

// Today's business day: before 5am it's still yesterday
export function businessDay(at = new Date()): string {
    return guessCountTime(at).day;
}


// ===== Pre-shift notes =====

// Today's notes, newest first
export function todaysNotes(data: Database = db, day = businessDay()): PreshiftNote[] {
    return data.preshiftNotes.filter((n) => n.day === day).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function postNote(text: string): string | null {
    const clean = text.trim();
    if (clean === "") return null;
    const id = makeId();
    db.preshiftNotes.push({ id, day: businessDay(), text: clean.slice(0, 1000), createdBy: me(), createdAt: new Date().toISOString() });
    commit();
    return id;
}

export function removeNote(id: string) {
    db.preshiftNotes = db.preshiftNotes.filter((n) => n.id !== id);
    db.heard = db.heard.filter((h) => h.about !== "note:" + id);
    commit();
}

export function canPostNotes(role: Role | null): boolean {
    return role !== "staff";
}


// ===== Heard! =====

// Who has heard something (account ids)
export function heardBy(about: string, data: Database = db): string[] {
    return data.heard.filter((h) => h.about === about).map((h) => h.userId);
}

export function iHeard(about: string, data: Database = db): boolean {
    const mine = me();
    return data.heard.some((h) => h.about === about && h.userId === mine);
}

export function markHeard(about: string) {
    const userId = me();
    if (userId === "" || iHeard(about)) return;
    db.heard.push({ id: about + "|" + userId, about, userId, at: new Date().toISOString() });
    commit();
}


// ===== The 86 list =====

// What's out right now: 86'd today (or pinned) and not back in, oldest first
export function eightySixed(data: Database = db, day = businessDay()): EightySix[] {
    return data.eightySix
        .filter((e) => e.backAt === "" && (e.day === day || e.pinned))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// 86 something. Already out today -> nothing new (returns the one that's there)
export function addEightySix(name: string): string | null {
    const clean = name.trim().slice(0, 80);
    if (clean === "") return null;
    const already = eightySixed().find((e) => e.name.toLowerCase() === clean.toLowerCase());
    if (already) return already.id;
    const id = makeId();
    db.eightySix.push({
        id, name: clean, day: businessDay(), createdBy: me(), createdAt: new Date().toISOString(),
        pinned: false, backAt: "", backBy: ""
    });
    commit();
    return id;
}

// Owners and managers bring anything back; staff only what they 86'd themselves
export function canBringBack(item: EightySix, role: Role | null, userId = me()): boolean {
    return role !== "staff" || item.createdBy === userId;
}

export function bringBackIn(id: string) {
    const item = db.eightySix.find((e) => e.id === id);
    if (!item) return;
    item.backAt = new Date().toISOString();
    item.backBy = me();
    item.pinned = false;
    commit();
}

// Managers: keep it on the list past today
export function setPinned(id: string, pinned: boolean) {
    const item = db.eightySix.find((e) => e.id === id);
    if (!item) return;
    item.pinned = pinned;
    commit();
}

// Names to suggest while typing an 86: products and recipes this location has
export function eightySixSuggestions(data: Database = db): string[] {
    const names = new Set<string>();
    for (const p of data.products) names.add(p.name);
    for (const r of data.recipes) if (!r.archived) names.add(r.name);
    return [...names].sort((a, b) => a.localeCompare(b));
}
