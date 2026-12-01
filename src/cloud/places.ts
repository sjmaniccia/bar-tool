// ===== places.ts =====
// More than one location: read another location's data, and send it recipes.
//     Only places where you're an owner or manager (staff can't send house recipes anywhere),
//     and never a "My recipes" book or a family recipe book.

import { supabaseTransport } from "./client";
import { fromSnapshot, snapshotOfRows } from "./records";
import { currentSession, type BarInfo } from "./session";
import { db } from "../data/storage";
import { planCopy, type CopyPlan } from "../data/placeCopy";
import type { Database } from "../data/types";

// The business places I run (the open one included)
export function placesIManage(bars: BarInfo[]): BarInfo[] {
    return bars.filter((b) => b.role !== "staff" && !b.personal && !b.recipeBook);
}

// A place's data: the open one from memory, any other fetched fresh from the server
export async function placeData(barId: string): Promise<Database> {
    if (barId === currentSession().bar?.id) return db;
    const rows = await supabaseTransport.fetchAll(barId);
    return fromSnapshot(snapshotOfRows(rows));
}

// What sending would do there (to show before sending)
export async function previewSend(recipeId: string, barId: string): Promise<CopyPlan> {
    const session = currentSession();
    return planCopy(db, recipeId, await placeData(barId), session.bar?.id ?? "", session.userId);
}

// Send it: write the plan's changes into that location
export async function sendRecipe(recipeId: string, barId: string): Promise<CopyPlan> {
    const plan = await previewSend(recipeId, barId);
    await supabaseTransport.push(barId, plan.changes);
    return plan;
}
