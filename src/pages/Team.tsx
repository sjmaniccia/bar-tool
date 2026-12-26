// ===== Team.tsx =====
// Who's on the team, and invites. Tapping a person opens their own page (pages/TeamMember.tsx):
// contact info, role, remove, leave. The list is just names, so it stays short with a full staff.
//     Owners: invite anyone
//     Managers: invite staff, and approve the ones who used a staff code
//     Staff: just the list of people, no invites or requests
// An invite is just an email: when that person makes an account (or signs in)
// with that email, they join automatically. Agave doesn't send the email yet,
// so tell them yourself.
// A "Just recipes" place: called "People", only the owner invites, and everyone joins
// as a manager ("Family": add recipes, change only their own); there's no staff role to pick.
// The database enforces that too (recipes-only.sql). The owner can turn costing on or off.
// New places (another bar, or family recipes) start from "Start a new location" in the profile menu.
// FIXME: send invite emails (a Supabase Edge Function with an email service like Resend)

import PageTop from "../components/PageTop";
import { ProInline } from "../components/Pro";
import SevenShiftsCard from "../components/SevenShiftsCard";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { refreshPlaces, useSession } from "../cloud/session";
import { setRecipesOnly, useRecipesOnly } from "../data/place";
import { answerRequest, cancelInvite, invite, listInvites, listJoinRequests, listMembers, nameOf, type Invite, type JoinRequest, type Member } from "../cloud/team";
import { canRun, levelChoices, levelLabel, levelOf, mayOpenPerson, mayRemove, useManagerTitle } from "../cloud/roles";
import type { Role } from "../cloud/sync";
import InviteCard from "../components/InviteCard";
import ConfirmRole from "../components/ConfirmRole";
import { t } from "../language";
import { plainError } from "../cloud/plainErrors";
import Presence from "../components/Presence";
import PencilIcon from "../components/PencilIcon";
import { Avatar } from "../components/SettingsList";

export default function Team() {
    const session = useSession();
    const place = session.place;
    const [members, setMembers] = useState<Member[]>([]);
    // Letting someone in as a manager waits for "Yes" (components/ConfirmRole.tsx)
    const [promote, setPromote] = useState<{ who: string; go: () => void } | null>(null);
    const title = useManagerTitle();
    const [invites, setInvites] = useState<Invite[]>([]);
    const [requests, setRequests] = useState<JoinRequest[]>([]);     // used a code, waiting for a yes
    const [error, setError] = useState("");
    const [email, setEmail] = useState("");
    const [role, setNewRole] = useState<Role>("staff");
    const recipesOnly = useRecipesOnly();

    // Load the team (again after every change)
    const load = useCallback(async () => {
        if (!place) return;
        try {
            const [m, i, r] = await Promise.all([listMembers(place.id), listInvites(place.id),
                place.role === "staff" ? [] : listJoinRequests(place.id)]);
            setMembers(m);
            setInvites(i);
            setRequests(r.filter((x) => !m.some((member) => member.userId === x.userId)));      // got in another way meanwhile
        } catch (e) {
            setError(t("Couldn't load the team. Check your connection.") + " (" + String(e) + ")");
        }
    }, [place]);

    // Again when the app comes back: someone may have asked to join meanwhile
    useEffect(() => {
        void load();
        const again = () => { if (document.visibilityState === "visible") void load(); };
        document.addEventListener("visibilitychange", again);
        return () => document.removeEventListener("visibilitychange", again);
    }, [load]);

    if (!place) return null;
    const isOwner = place.role === "owner";
    const runs = canRun(place);           // owner or GM (gm.sql)
    const myLevel = levelOf(place.role, place.gm);
    const canInvite = recipesOnly ? isOwner : place.role !== "staff";
    const roleName: Record<Role, string> = recipesOnly
        ? { owner: t("Owner"), manager: t("Can add recipes"), staff: t("Staff") }
        : { owner: t("Owner"), manager: t(title), staff: t("Staff") };

    // Who answers a request (the server checks too): managers for staff, the owner or GM for a manager
    //     a recipe book has no staff, so there it's always the owner
    function mayAnswer(r: JoinRequest): boolean {
        return runs || (place!.role === "manager" && r.role === "staff" && !recipesOnly);
    }

    // "Approve": becoming a manager waits for "Yes" first, like everywhere else
    function approve(r: JoinRequest) {
        const go = () => void run(answerRequest(r.id, true));
        if (r.role === "manager" && !recipesOnly) setPromote({ who: nameOf(r), go });
        else go();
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
    async function run(action: Promise<string | null>) {
        const result = await action;
        setError(result ? plainError(result) : "");
        await load();
        return result;
    }

    async function sendInvite(event: FormEvent) {
        event.preventDefault();
        const go = async () => { if ((await run(invite(place!.id, email, recipesOnly ? "manager" : role))) === null) setEmail(""); };
        if (!recipesOnly && role === "manager") setPromote({ who: email.trim(), go: () => void go() });
        else await go();
    }

    return (
        <div className="page">
            <Presence>
                {promote && (
                    <ConfirmRole who={promote.who} level="manager" title={title} place={place.name}
                        onConfirm={() => { promote.go(); setPromote(null); }} onCancel={() => setPromote(null)} />
                )}
            </Presence>
            <PageTop title={t(recipesOnly ? "People" : "Team")} sub={place.name} />
            {error && <p className="error" role="alert">{error}</p>}

            {requests.length > 0 && (
                <section className="card table-card">
                    <h2>{t("Waiting for approval")}</h2>
                    <ul className="people-list">
                        {requests.map((r) => (
                            <li key={r.id} className="person">
                                <Avatar url="" name={nameOf(r)} email={r.email} size={38} />
                                <span className="person-text">
                                    <strong>{nameOf(r)}</strong>
                                    <span className="muted small">{r.email}</span>
                                    {r.role === "manager" && <span className="muted small">{t("Opened a manager invite with a different email")}</span>}
                                    {mayAnswer(r) ? (
                                        <span className="request-answers">
                                            <button onClick={() => approve(r)}>{t("Approve")}</button>
                                            <button className="secondary" onClick={() => void run(answerRequest(r.id, false))}>{t("Deny")}</button>
                                        </span>
                                    ) : <span className="muted small">{t("Your owner or GM has to answer this one.")}</span>}
                                </span>
                                <span className="tag">{roleName[r.role]}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {canInvite && (
                <section className="card">
                    <h2>{t(recipesOnly ? "Invite people" : "Invite your team")}</h2>
                    <InviteCard />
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

            {/* Just faces and names: everything else is on the person's own page (pages/TeamMember.tsx).
                IF I may open their page (owners, the GM, or it's me) -> a pencil, or › when I can only look
                ELSE                                                  -> just their name and role */}
            <section className="card table-card">
                <h2>{t("People")}</h2>
                <ul className="people-list">
                    {members.map((m) => {
                        const me = m.userId === session.userId;
                        const level = recipesOnly ? m.role : levelOf(m.role, m.gm);
                        const canEdit = me || mayRemove(myLevel, level, recipesOnly) || levelChoices(myLevel, level, { me, book: recipesOnly }).length > 0;
                        if (!mayOpenPerson(myLevel, me)) {
                            return (
                                <li key={m.userId} className="person person-row">
                                    <Avatar url="" name={nameOf(m)} email={m.email} size={38} />
                                    <strong className="person-name">{nameOf(m)}</strong>
                                    <span className="muted small">{recipesOnly ? roleName[m.role] : levelLabel(level, title)}</span>
                                </li>
                            );
                        }
                        return (
                            <li key={m.userId}>
                                <Link to={"/team/" + encodeURIComponent(m.userId)} state={{ member: m }} className="person person-link"
                                    aria-label={canEdit ? t("Edit {name}", { name: nameOf(m) }) : undefined}>
                                    <Avatar url="" name={nameOf(m)} email={m.email} size={38} />
                                    <strong className="person-name">{nameOf(m)}{me && <span className="muted small"> {t("(you)")}</span>}</strong>
                                    <span className="person-go" aria-hidden="true">{canEdit ? <PencilIcon /> : "›"}</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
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
