// ===== Team.tsx =====
// Who's on the team, their roles, and invites.
//     Owners: rename the place, invite anyone, change roles, remove people
//     Managers: invite staff
//     Everyone: see the team, leave the place
// An invite is just an email: when that person makes an account (or signs in)
// with that email, they join automatically. Agave doesn't send the email yet,
// so tell them yourself.
// A "Just recipes" place: called "People", only the owner invites, and everyone joins
// as a manager ("Family": add recipes, change only their own); there's no staff role to pick.
// The database enforces that too (recipes-only.sql). The owner can turn costing on or off.
// New places (another bar, or family recipes) start from "Start a new location" in the profile menu.
// FIXME: send invite emails (a Supabase Edge Function with an email service like Resend)

import { ProInline } from "../components/Pro";
import SevenShiftsCard from "../components/SevenShiftsCard";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { refreshPlaces, useSession } from "../cloud/session";
import { setRecipesOnly, useRecipesOnly } from "../data/place";
import { cancelInvite, invite, listInvites, listMembers, nameOf, removeMember, setGm, setRole, teamPhones, textLink, wayBackText, type Invite, type Member } from "../cloud/team";
import { canRun, levelLabel, levelNote, levelOf, useManagerTitle, type Level } from "../cloud/roles";
import { isNative, WEB_ADDRESS } from "../native";
import { toast } from "../feedback";
import type { Role } from "../cloud/sync";
import InviteCard from "../components/InviteCard";
import ConfirmRole from "../components/ConfirmRole";
import { TeamArt } from "../components/SectionArt";
import { t } from "../language";
import { plainError } from "../cloud/plainErrors";
import Presence from "../components/Presence";

export default function Team() {
    const session = useSession();
    const place = session.place;
    const [members, setMembers] = useState<Member[]>([]);
    const [phones, setPhones] = useState<Map<string, string>>(new Map());
    // A change that gives more than staff access waits for "Yes" (components/ConfirmRole.tsx)
    const [promote, setPromote] = useState<{ member: Member | null; level: Level; go: () => void; who?: string } | null>(null);
    const title = useManagerTitle();
    const [invites, setInvites] = useState<Invite[]>([]);
    const [error, setError] = useState("");
    const [email, setEmail] = useState("");
    const [role, setNewRole] = useState<Role>("staff");
    const recipesOnly = useRecipesOnly();
    // Goes up when someone is removed or moved down: the server just turned off the open invite
    // links (security.sql), so the invite card starts over with a fresh one
    const [linksClosed, setLinksClosed] = useState(0);

    // Load the team (again after every change)
    const load = useCallback(async () => {
        if (!place) return;
        try {
            const [m, i, p] = await Promise.all([listMembers(place.id), listInvites(place.id), place.role === "staff" ? new Map<string, string>() : teamPhones(place.id)]);
            setMembers(m);
            setInvites(i);
            setPhones(p);
        } catch (e) {
            setError(t("Couldn't load the team. Check your connection.") + " (" + String(e) + ")");
        }
    }, [place]);

    useEffect(() => { void load(); }, [load]);

    if (!place) return null;
    const isOwner = place.role === "owner";
    const runs = canRun(place);           // owner or GM (gm.sql)
    const myLevel = levelOf(place.role, place.gm);
    const canInvite = recipesOnly ? isOwner : place.role !== "staff";
    const roleName: Record<Role, string> = recipesOnly
        ? { owner: t("Owner"), manager: t("Can add recipes"), staff: t("Staff") }
        : { owner: t("Owner"), manager: t(title), staff: t("Staff") };
    const roleNotes: Record<Role, string> = recipesOnly
        ? { owner: t("Everything: changes anyone's recipes, and who's in it"), manager: t("Adds recipes and changes their own. For anyone else's, makes their own version."), staff: t("Shared recipes and menus, no costs") }
        : { owner: levelNote("owner", title), manager: levelNote("manager", title), staff: levelNote("staff", title) };
    const shownRoles: Role[] = recipesOnly ? ["owner", "manager"] : ["owner", "manager", "staff"];
    const shownLevels: Level[] = ["owner", "gm", "manager", "staff"];

    // Moving someone: anything above staff waits for "Yes" (ConfirmRole); GM is its own switch (set_gm)
    function changeLevel(m: Member, next: Level) {
        const now = levelOf(m.role, m.gm);
        if (next === now) return;
        const go = next === "gm" ? () => void run(setGm(place!.id, m.userId, true), now === "owner")
            : now === "gm" && next === "manager" ? () => void run(setGm(place!.id, m.userId, false), true)
            : () => void run(setRole(place!.id, m.userId, next), shownLevels.indexOf(next) > shownLevels.indexOf(now));
        if (next === "staff" || (now === "gm" && next === "manager")) go();
        else setPromote({ member: m, level: next, go });
    }

    // Owners remove anyone; the GM removes managers and staff; managers remove staff (gm.sql)
    function mayRemove(m: Member): boolean {
        const level = levelOf(m.role, m.gm);
        if (recipesOnly) return isOwner;
        if (isOwner) return true;
        if (myLevel === "gm") return level === "manager" || level === "staff";
        return myLevel === "manager" && level === "staff";
    }

    // "Text a way back in": Messages, to their number, saying where to go and which account
    // they used. It never signs them in by itself (see wayBackText). No number on file:
    // the share sheet, or copy.
    async function wayBack(member: Member, phone: string) {
        const site = isNative ? WEB_ADDRESS : location.origin + location.pathname;
        const text = wayBackText(place!.name, member, site);
        if (phone) {
            location.href = textLink(phone, text);
            return;
        }
        if (navigator.share) {
            try { await navigator.share({ text }); } catch { /* closed it */ }
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            toast(t("Copied"), { sub: t("Paste it in a text to {name}. No number on file for them yet.", { name: nameOf(member) }) });
        } catch {
            prompt(t("Copy this and send it to {name}:", { name: nameOf(member) }), text);
        }
    }

    // An old recipe book -> a business (nothing is deleted). The other way was retired.
    function switchCosting(on: boolean) {
        const ask = t("Turn on costing, stock and sales for {place}? Everyone here will see costs, the Stock and Numbers sections, and invoice scanning.", { place: place!.name });
        if (!confirm(ask)) return;
        setRecipesOnly(!on);
        setTimeout(() => void refreshPlaces(), 2500);
        // The server moves staff over once the change arrives (recipes-only.sql): show it
        setTimeout(() => void load(), 1500);
    }

    // Run a change, show its error if any, then reload
    async function run(action: Promise<string | null>, closesLinks = false) {
        const result = await action;
        setError(result ? plainError(result) : "");
        if (closesLinks && result === null) setLinksClosed((n) => n + 1);
        await load();
        return result;
    }

    async function sendInvite(event: FormEvent) {
        event.preventDefault();
        const go = async () => { if ((await run(invite(place!.id, email, recipesOnly ? "manager" : role))) === null) setEmail(""); };
        if (!recipesOnly && role === "manager") setPromote({ member: null, level: "manager", go: () => void go(), who: email.trim() });
        else await go();
    }

    return (
        <div className="page">
            <Presence>
                {promote && (
                    <ConfirmRole who={promote.member ? nameOf(promote.member) : promote.who ?? null} level={promote.level} title={title} place={place.name}
                        onConfirm={() => { promote.go(); setPromote(null); }} onCancel={() => setPromote(null)} />
                )}
            </Presence>
            <div className="page-header with-art">
                <TeamArt />
                <div>
                    <h1>{t(recipesOnly ? "People" : "Team")}</h1>
                    <p className="muted">{t(recipesOnly ? "Everyone in {place}, and what they can do." : "Everyone at {place}, and what they can do.", { place: place.name })}</p>
                </div>
            </div>
            {error && <p className="error" role="alert">{error}</p>}

            {canInvite && (
                <section className="card">
                    <h2>{t(recipesOnly ? "Invite people" : "Invite your team")}</h2>
                    <InviteCard key={linksClosed} />
                </section>
            )}

            {/* An old family recipe book can still turn into a business (the other way was retired).
                Renaming lives in Settings, behind its pencil and warning (pages/PlaceSettings.tsx). */}
            {isOwner && recipesOnly && !place.personal && (
                <section className="card">
                    <h2>{t("This recipe book")}</h2>
                    <label className="menu-toggle costing-toggle">
                        <span>
                            <strong>{t("Costing, stock and sales")}</strong>
                            <span className="muted small">{t("Off: it's a recipe book. Turn it on to cost recipes, count stock and scan invoices.")}</span>
                        </span>
                        <input type="checkbox" checked={false} onChange={() => switchCosting(true)} />
                    </label>
                </section>
            )}

            {/* Everyone in the location: name, email and number, their role, and for owners and
                managers a one-tap "Text a way back in" for anyone locked out or on a new phone */}
            <section className="card table-card">
                <h2>{t("People")}</h2>
                <ul className="people-list">
                    {members.map((m) => {
                        const me = m.userId === session.userId;
                        const phone = phones.get(m.userId) ?? "";
                        return (
                            <li key={m.userId} className="person">
                                <span className="person-avatar" aria-hidden="true">{initials(nameOf(m))}</span>
                                <span className="person-text">
                                    <strong>{nameOf(m)}{m.nickname && m.name && m.nickname !== m.name && <span className="muted small"> ({m.name})</span>}{me && <span className="muted small"> {t("(you)")}</span>}</strong>
                                    <span className="muted small">{m.email}</span>
                                    {phone && <span className="muted small">{phone}</span>}
                                    {!me && canInvite && (
                                        <button className="link-button small person-way-back" onClick={() => void wayBack(m, phone)}>
                                            {t(phone ? "Text a way back in" : "Send a way back in")}
                                        </button>
                                    )}
                                </span>
                                <span className="person-role">
                                    {recipesOnly ? (
                                        isOwner ? (
                                            <select aria-label={t("Role for {name}", { name: nameOf(m) })} value={m.role}
                                                onChange={(e) => void run(setRole(place.id, m.userId, e.target.value as Role), e.target.value !== "owner")}>
                                                {shownRoles.map((r) => <option key={r} value={r}>{roleName[r]}</option>)}
                                            </select>
                                        ) : <span className="tag">{roleName[m.role]}</span>
                                    ) : (() => {
                                        // Who can move whom (gm.sql): an owner moves anyone to anything; the GM
                                        // moves managers and staff between those two; everyone else just sees the tag
                                        const level = levelOf(m.role, m.gm);
                                        const choices: Level[] = isOwner ? ["owner", "gm", "manager", "staff"]
                                            : myLevel === "gm" && !me && (level === "manager" || level === "staff") ? ["manager", "staff"] : [];
                                        if (choices.length === 0) return <span className={"tag level-" + level}>{levelLabel(level, title)}</span>;
                                        return (
                                            <select aria-label={t("Role for {name}", { name: nameOf(m) })} value={level}
                                                onChange={(e) => changeLevel(m, e.target.value as Level)}>
                                                {choices.map((l) => <option key={l} value={l}>{levelLabel(l, title)}</option>)}
                                            </select>
                                        );
                                    })()}
                                    {me ? (
                                        <button className="link-button small" onClick={() => {
                                            if (confirm(t("Leave {place}? You'll need a new invite to come back.", { place: place.name }))) {
                                                void run(removeMember(place.id, m.userId)).then((r) => r === null && location.reload());
                                            }
                                        }}>{t("Leave")}</button>
                                    ) : mayRemove(m) && (
                                        <button className="link-button small danger-link" onClick={() => confirm(t("Remove {name} from {place}?", { name: nameOf(m), place: place.name }) + "\n\n" + t("Invite links you've already sent will stop working, so nobody can use an old one to get back in.")) && void run(removeMember(place.id, m.userId), true)}>
                                            {t("Remove")}
                                        </button>
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ul>
                <dl className="role-notes card-pad">
                    {recipesOnly
                        ? shownRoles.map((r) => <div key={r}><dt>{roleName[r]}</dt><dd className="muted">{roleNotes[r]}</dd></div>)
                        : shownLevels.map((l) => <div key={l}><dt>{levelLabel(l, title)}</dt><dd className="muted">{levelNote(l, title)}</dd></div>)}
                </dl>
            </section>

            {!recipesOnly && place.role !== "staff" && <ProInline feature="schedule"><SevenShiftsCard /></ProInline>}

            {canInvite && (
                <section className="card">
                    <h2>{t("Or invite by email")}</h2>
                    <p className="muted small">
                        {t("They join as soon as they make an Agave account with this email (or sign in, if they have one). Agave doesn't email them yet, so the link above is quicker.")}
                    </p>
                    <form className="invite-form" onSubmit={sendInvite}>
                        <label className="form-field">
                            <span>{t("Email")}</span>
                            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("name@example.com")} />
                        </label>
                        <label className="form-field">
                            <span>{t("Role")}</span>
                            {recipesOnly ? <span className="muted">{roleName.manager}</span> : (
                                <select value={role} onChange={(e) => setNewRole(e.target.value as Role)}>
                                    <option value="staff">{t("Staff")}</option>
                                    {runs && <option value="manager">{t(title)}</option>}
                                </select>
                            )}
                        </label>
                        <button type="submit">{t("Invite")}</button>
                    </form>
                    {invites.length > 0 && (
                        <>
                            <h3>{t("Waiting to join")}</h3>
                            <ul className="invite-list">
                                {invites.map((i) => (
                                    <li key={i.id}>
                                        <span>{i.email} <span className="tag">{roleName[i.role]}</span></span>
                                        <button className="link-button" onClick={() => void run(cancelInvite(i.id))}>{t("Cancel")}</button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>
            )}

        </div>
    );
}

// "Jess Park" -> "JP"
function initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
}
