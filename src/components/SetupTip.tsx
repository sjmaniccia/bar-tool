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
    staff: [
        { id: "mine", title: "Start My recipes", text: "Your own creations, kept just for you, wherever you work.", to: "my-recipes" }
    ],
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
    const key = KEY + session.userId + "." + (session.bar?.id ?? "local");
    const [seen, setSeen] = useState<string[]>(() => seenTips(key));

    const all = TIPS[kind].filter((t) => !(t.shared && session.bar?.personal));
    const left = all.filter((t) => !seen.includes(t.id) && !(t.done?.(db) ?? false));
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
        <section className="setup-tip" aria-label="Get set up">
            <div className="setup-tip-text">
                <span className="setup-tip-kicker">Get set up{all.length > 1 ? " · " + number + " of " + all.length : ""}</span>
                <strong>{tip.title}</strong>
                <span className="muted small">{tip.text}</span>
            </div>
            <button className="setup-tip-go" onClick={() => void go()}>Go</button>
            <button className="setup-tip-skip" aria-label={"Skip: " + tip.title} title="Skip" onClick={markSeen}>×</button>
        </section>
    );
}
