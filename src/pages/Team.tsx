// ===== Team.tsx =====
// Who's on the team, their roles, and invites.
//     Owners: rename the bar, invite anyone, change roles, remove people
//     Managers: invite staff
//     Everyone: see the team, leave the bar
// An invite is just an email: when that person makes an account (or signs in)
// with that email, they join automatically. Agave doesn't send the email yet,
// so tell them yourself.
// A "Just recipes" place: called "People", only the owner invites, and everyone joins
// as a manager ("Family": add recipes, change only their own); there's no staff role to pick.
// The database enforces that too (recipes-only.sql). The owner can turn costing on or off.
// New places (another bar, or family recipes) start from "Start a new place" in the profile menu.
// FIXME: send invite emails (a Supabase Edge Function with an email service like Resend)

import { ProInline } from "../components/Pro";
import SevenShiftsCard from "../components/SevenShiftsCard";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { refreshBars, useSession } from "../cloud/session";
import { setRecipesOnly, useRecipesOnly } from "../data/place";
import { cancelInvite, invite, listInvites, listMembers, removeMember, ROLE_NOTES, setRole, type Invite, type Member } from "../cloud/team";
import type { Role } from "../cloud/sync";
import { formatDate } from "../data/utils";
import InviteCard from "../components/InviteCard";

export default function Team() {
    const session = useSession();
    const bar = session.bar;
    const [members, setMembers] = useState<Member[]>([]);
    const [invites, setInvites] = useState<Invite[]>([]);
    const [error, setError] = useState("");
    const [email, setEmail] = useState("");
    const [role, setNewRole] = useState<Role>("staff");
    const recipesOnly = useRecipesOnly();

    // Load the team (again after every change)
    const load = useCallback(async () => {
        if (!bar) return;
        try {
            const [m, i] = await Promise.all([listMembers(bar.id), listInvites(bar.id)]);
            setMembers(m);
            setInvites(i);
        } catch (e) {
            setError("Couldn't load the team. Check your connection. (" + String(e) + ")");
        }
    }, [bar]);

    useEffect(() => { void load(); }, [load]);

    if (!bar) return null;
    const isOwner = bar.role === "owner";
    const canInvite = recipesOnly ? isOwner : bar.role !== "staff";
    const roleName: Record<Role, string> = recipesOnly
        ? { owner: "Owner", manager: "Family", staff: "Staff" }
        : { owner: "Owner", manager: "Manager", staff: "Staff" };
    const roleNotes: Record<Role, string> = recipesOnly
        ? { owner: "Everything: changes anyone's recipes, and who's in it", manager: "Adds recipes and changes their own. For anyone else's, makes their own version.", staff: "Shared recipes and menus, no costs" }
        : ROLE_NOTES;
    const shownRoles: Role[] = recipesOnly ? ["owner", "manager"] : ["owner", "manager", "staff"];

    // An old recipe book -> a business (nothing is deleted). The other way was retired.
    function switchCosting(on: boolean) {
        const ask = "Turn on costing, stock and sales for " + bar!.name + "? Everyone here will see costs, the Stock and Numbers sections, and invoice scanning.";
        if (!confirm(ask)) return;
        setRecipesOnly(!on);
        setTimeout(() => void refreshBars(), 2500);
        // The server moves staff over once the change arrives (recipes-only.sql): show it
        setTimeout(() => void load(), 1500);
    }

    // Run a change, show its error if any, then reload
    async function run(action: Promise<string | null>) {
        const result = await action;
        setError(result ?? "");
        await load();
        return result;
    }

    async function sendInvite(event: FormEvent) {
        event.preventDefault();
        if ((await run(invite(bar!.id, email, recipesOnly ? "manager" : role))) === null) setEmail("");
    }

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1>{recipesOnly ? "People" : "Team"}</h1>
                    <p className="muted">Everyone {recipesOnly ? "in" : "at"} {bar.name}, and what they can do.</p>
                </div>
            </div>
            {error && <p className="error" role="alert">{error}</p>}

            {canInvite && (
                <section className="card">
                    <h2>{recipesOnly ? "Invite family" : "Invite your team"}</h2>
                    <InviteCard />
                </section>
            )}

            {/* An old family recipe book can still turn into a business (the other way was retired).
                Renaming lives in Settings, behind its pencil and warning (pages/PlaceSettings.tsx). */}
            {isOwner && recipesOnly && !bar.personal && (
                <section className="card">
                    <h2>This recipe book</h2>
                    <label className="menu-toggle costing-toggle">
                        <span>
                            <strong>Costing, stock and sales</strong>
                            <span className="muted small">Off: it's a recipe book. Turn it on to cost recipes, count stock and scan invoices.</span>
                        </span>
                        <input type="checkbox" checked={false} onChange={() => switchCosting(true)} />
                    </label>
                </section>
            )}

            <section className="card table-card">
                <h2>People</h2>
                <table className="table">
                    <thead><tr><th>Email</th><th>Role</th><th className="hide-phone">Joined</th><th></th></tr></thead>
                    <tbody>
                        {members.map((m) => {
                            const me = m.userId === session.userId;
                            return (
                                <tr key={m.userId}>
                                    <td>{m.email}{me && <span className="muted small"> (you)</span>}</td>
                                    <td>
                                        {isOwner ? (
                                            <select aria-label={"Role for " + m.email} value={m.role}
                                                onChange={(e) => void run(setRole(bar.id, m.userId, e.target.value as Role))}>
                                                {(recipesOnly ? shownRoles : ["owner", "manager", "staff"] as Role[]).map((r) => (
                                                    <option key={r} value={r}>{roleName[r]}</option>
                                                ))}
                                            </select>
                                        ) : <span className="tag">{roleName[m.role]}</span>}
                                    </td>
                                    <td className="hide-phone muted">{formatDate(m.joinedAt)}</td>
                                    <td className="num">
                                        {me ? (
                                            <button className="link-button" onClick={() => {
                                                if (confirm("Leave " + bar.name + "? You'll need a new invite to come back.")) {
                                                    void run(removeMember(bar.id, m.userId)).then((r) => r === null && location.reload());
                                                }
                                            }}>Leave</button>
                                        ) : isOwner && (
                                            <button className="link-button" onClick={() => confirm("Remove " + m.email + " from " + bar.name + "?") && void run(removeMember(bar.id, m.userId))}>
                                                Remove
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <dl className="role-notes card-pad">
                    {shownRoles.map((r) => (
                        <div key={r}><dt>{roleName[r]}</dt><dd className="muted">{roleNotes[r]}</dd></div>
                    ))}
                </dl>
            </section>

            {!recipesOnly && bar.role !== "staff" && <ProInline feature="schedule"><SevenShiftsCard /></ProInline>}

            {canInvite && (
                <section className="card">
                    <h2>Or invite by email</h2>
                    <p className="muted small">
                        They join as soon as they make an Agave account with this email (or sign in, if they have one).
                        Agave doesn't email them yet, so the link above is quicker.
                    </p>
                    <form className="invite-form" onSubmit={sendInvite}>
                        <label className="form-field">
                            <span>Email</span>
                            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                        </label>
                        <label className="form-field">
                            <span>Role</span>
                            {recipesOnly ? <span className="muted">{roleName.manager}</span> : (
                                <select value={role} onChange={(e) => setNewRole(e.target.value as Role)}>
                                    <option value="staff">Staff</option>
                                    {isOwner && <option value="manager">Manager</option>}
                                </select>
                            )}
                        </label>
                        <button type="submit">Invite</button>
                    </form>
                    {invites.length > 0 && (
                        <>
                            <h3>Waiting to join</h3>
                            <ul className="invite-list">
                                {invites.map((i) => (
                                    <li key={i.id}>
                                        <span>{i.email} <span className="tag">{roleName[i.role]}</span></span>
                                        <button className="link-button" onClick={() => void run(cancelInvite(i.id))}>Cancel</button>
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
