// ===== SetupTip.tsx =====
// One-time nudges on Home to get going, one at a time (staff and recipe books;
// owners and managers get the bigger setup steps in pages/Home.tsx):
//     GET SET UP
//     Start My recipes                                           [Go]  ×
//     Your own creations, kept just for you...
// (Staff practice is already on Home in "Your training", so it isn't a tip too.)
// Each tip goes away for good once it's done, tapped, or skipped (×), on this device.
// When none are left, nothing shows: Home stays uncluttered.

import { useState } from "react";
import { useNavigate } from "react-router";
import { useSession, openMyRecipes } from "../cloud/session";
import { useDb } from "../data/storage";
import { t } from "../language";
import type { Database } from "../data/types";

export type HomeKind = "staff" | "book";      // owners and managers have the bigger setup steps (pages/Home.tsx)

interface Tip {
    id: string;
    title: string;
    text: string;
    to: string;                                  // where Go goes ("my-recipes" opens My recipes)
    done?: (data: Database) => boolean;          // already done: never show it
    shared?: boolean;                            // only for books other people can join (not My recipes)
}

const TIPS: Record<HomeKind, Tip[]> = {
    staff: [],                                   // My recipes has its own card at the bottom of staff Home
    book: [
        { id: "recipes", title: "Add your first recipe", text: "Snap a spec sheet or a page of your notebook and Agave types it in.", to: "/recipes", done: (d) => d.recipes.length > 0 },
        { id: "family", title: "Invite your crew", text: "Send a link so they can add their recipes too.", to: "/team", shared: true }
    ]
};

const KEY = "agave.tips.";

function seenTips(key: string): string[] {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    } catch {
        return [];
    }
}

export default function SetupTip({ kind }: { kind: HomeKind }) {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const key = KEY + session.userId + "." + (session.place?.id ?? "local");
    const [seen, setSeen] = useState<string[]>(() => seenTips(key));

    const all = TIPS[kind].filter((one) => !(one.shared && session.place?.personal));
    const left = all.filter((one) => !seen.includes(one.id) && !(one.done?.(db) ?? false));
    if (left.length === 0) return null;
    const tip = left[0];
    const number = all.length - left.length + 1;

    function markSeen() {
        const next = [...seen, tip.id];
        setSeen(next);
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* shows again next time */ }
    }

    async function go() {
        markSeen();
        if (tip.to === "my-recipes") await openMyRecipes();
        else navigate(tip.to);
    }

    return (
        <section className="setup-tip" aria-label={t("Get set up")}>
            <div className="setup-tip-text">
                <span className="setup-tip-kicker">{t("Get set up")}{all.length > 1 ? " · " + t("{n} of {total}", { n: number, total: all.length }) : ""}</span>
                <strong>{t(tip.title)}</strong>
                <span className="muted small">{t(tip.text)}</span>
            </div>
            <button className="setup-tip-go" onClick={() => void go()}>{t("Go")}</button>
            <button className="setup-tip-skip" aria-label={t("Skip: {what}", { what: t(tip.title) })} title={t("Skip")} onClick={markSeen}>×</button>
        </section>
    );
}
