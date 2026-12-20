// ===== client.ts =====
// The connection to Supabase, and the Transport the sync engine uses.
//
// The project's address and publishable key come from environment variables:
//     on your computer:   .env.local          (see .env.example)
//     on GitHub Pages:    repo Settings > Secrets and variables > Actions > Variables
// The publishable key is meant to be public: Row Level Security in schema.sql
// is what protects the data, not the key.
// IF they're missing, the app runs on this device only, like before.
//
// One thing, three names. A business using Agave is:
//     a PLACE      in the app's code       place, placeId, switchPlace()
//     a BAR        on the server           bars, bar_id, target_bar, and barId sent to Edge Functions
//     a LOCATION   on screen               "Add a location"
// The server's names stay: older iPhone apps still use them. The files in src/cloud/ translate.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Change, RemoteRow } from "./records";
import { refusalFrom, type Transport } from "./sync";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key
    ? createClient(url, key, {
        auth: {
            // PKCE puts the sign-in code in ?code=... instead of #..., which
            // would clash with the app's #/page addresses
            flowType: "pkce",
            detectSessionInUrl: true,
            persistSession: true
        }
    })
    : null;

export const cloudEnabled = supabase !== null;

const PAGE = 1000;    // the most rows Supabase returns per request
const CHUNK = 500;    // rows sent per request

export const supabaseTransport: Transport = {
    // Every live record of the place, oldest first, a page at a time
    //     Each page starts after the last row of the one before. Counting rows instead ("skip 1000")
    //     would miss one whenever somebody changed something partway through.
    async fetchAll(placeId) {
        const rows: RemoteRow[] = [];
        for (let after = -1; ;) {
            const { data, error } = await supabase!
                .from("records")
                .select("kind, id, data, deleted, seq")
                .eq("bar_id", placeId)
                .eq("deleted", false)
                .gt("seq", after)
                .order("seq")
                .limit(PAGE);
            if (error) throw error;
            for (const { seq, ...row } of data as (RemoteRow & { seq: number })[]) {
                rows.push(row);
                after = seq;
            }
            if (data.length < PAGE) return rows;
        }
    },

    // Insert or update each changed record; deletes are marked, not removed
    async push(placeId, changes: Change[], signal) {
        for (let i = 0; i < changes.length; i += CHUNK) {
            const rows = changes.slice(i, i + CHUNK).map((c) => ({
                bar_id: placeId, kind: c.kind, id: c.id, data: c.data, deleted: c.data === null
            }));
            const send = supabase!.from("records").upsert(rows, { onConflict: "bar_id,kind,id" });
            const { error } = await (signal ? send.abortSignal(signal) : send);
            if (error) throw refusalFrom(error) ?? error;
        }
    },

    // Live changes from other devices
    subscribe(placeId, onRow, onLive) {
        const channel = supabase!
            .channel("records:" + placeId)
            .on("postgres_changes", { event: "*", schema: "public", table: "records", filter: "bar_id=eq." + placeId },
                (payload) => {
                    const row = payload.new as RemoteRow | undefined;
                    if (row && row.kind) onRow(row);
                })
            .subscribe((status) => onLive(status === "SUBSCRIBED"));
        return () => void supabase!.removeChannel(channel);
    }
};
