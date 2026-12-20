// ===== account.ts =====
// Deleting your own account (the delete-account function does the work).
//     previewDeletion -> which locations go with you and which you just leave
//     deleteAccount   -> does it, then signs this device out and clears its copy

import { supabase } from "./client";
import { signedOutAfterDeletion } from "./session";
import { t } from "../language";

export interface DeletionPlan {
    deleted: { placeId: string; placeName: string; others: number }[];
    left: { placeId: string; placeName: string }[];
}

async function call(confirm: boolean): Promise<{ plan: DeletionPlan } | { error: string }> {
    const { data, error } = await supabase!.functions.invoke("delete-account", { body: confirm ? { confirm: true } : {} });
    if (!error) {
        // The server still says "bar" (see client.ts)
        const plan = (data as { plan: { deleted: { barId: string; barName: string; others: number }[]; left: { barId: string; barName: string }[] } }).plan;
        return {
            plan: {
                deleted: plan.deleted.map((p) => ({ placeId: p.barId, placeName: p.barName, others: p.others })),
                left: plan.left.map((p) => ({ placeId: p.barId, placeName: p.barName }))
            }
        };
    }
    try {
        const detail = await (error as { context?: Response }).context?.json();
        if (detail?.error) return { error: detail.error };
    } catch { /* not a JSON error body */ }
    return { error: t("Couldn't reach Agave's server. Check your connection and try again.") + " (" + error.message + ")" };
}

export function previewDeletion() {
    return call(false);
}

export async function deleteAccount(): Promise<string | null> {
    const reply = await call(true);
    if ("error" in reply) return reply.error;
    await signedOutAfterDeletion();
    return null;
}
