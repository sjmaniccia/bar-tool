// ===== SectionArt.tsx =====
// The header art for the sections whose picture uses the location's own data:
//     Prep list  today's prep on the tape strips
//     Team       everyone's initials
//     Events     the next event's date on the page
// The rest of the pictures don't need data and come straight from HeaderArt.tsx.

import { useEffect, useState } from "react";
import { ArtEventDay, ArtFaces, ArtTape } from "./HeaderArt";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { listMembers, nameOf } from "../cloud/team";
import { prepRows, prepState } from "../data/prep";
import { businessDay } from "../data/tonight";
import { dateStyle, t } from "../language";
import { eventsAhead } from "../data/glance";

export function PrepArt() {
    const db = useDb();
    const items = prepRows(prepState(businessDay(), db)).filter((r) => r.batches > 0).map((r) => ({ name: r.recipe.name, batches: r.batches }));
    return <ArtTape items={items} />;
}

export function TeamArt() {
    const session = useSession();
    const [names, setNames] = useState<string[]>([]);
    useEffect(() => {
        if (session.place) void listMembers(session.place.id).then((m) => setNames(m.map(nameOf)));
    }, [session.place]);
    return <ArtFaces names={names} />;
}

export function EventsArt() {
    const db = useDb();
    const events = eventsAhead(db);
    const next = events[0];
    // IF nothing's planned, the page shows New Year's Eve
    const date = next ? new Date(next.date + "T12:00:00") : null;
    const shown = next && date
        ? { name: next.name, month: date.toLocaleDateString(dateStyle(), { month: "short" }), day: String(date.getDate()) }
        : { name: t("New Year's Eve"), month: new Date(2026, 11, 31).toLocaleDateString(dateStyle(), { month: "short" }), day: "31" };
    return <ArtEventDay next={shown} others={events.slice(1).map((e) => e.name)} />;
}
