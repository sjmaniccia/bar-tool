// ===== TeamMember.tsx =====
// One person on the team (/team/:userId), opened from their row on the Team page.
// Owners and the GM open anyone's; managers and staff only their own (mayOpenPerson in cloud/roles.ts).
//     Always                     name, email, phone, role, and when they joined
//     IF it isn't me             -> "Text a way back in", for anyone locked out
//     IF I may change their role -> a drop-down (moving up asks first, components/ConfirmRole.tsx)
//     IF I may remove them       -> Remove, at the very bottom
//     IF it's me                 -> Leave, at the very bottom
// Who may do what is in cloud/roles.ts, and the database checks it again (supabase/gm.sql).

import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { useSession } from "../cloud/session";
import { useRecipesOnly } from "../data/place";
import { leavePlace } from "../cloud/placeLife";
import { listMembers, nameOf, removeMember, setGm, setRole, teamPhones, textLink, wayBackText, type Member } from "../cloud/team";
import { levelChoices, levelLabel, levelNote, levelOf, mayOpenPerson, mayRemove, useManagerTitle, type Level } from "../cloud/roles";
import { plainError } from "../cloud/plainErrors";
import { isNative, WEB_ADDRESS } from "../native";
import { toast } from "../feedback";
import { dateStyle, t } from "../language";
import ConfirmRole from "../components/ConfirmRole";
import Presence from "../components/Presence";
import { Avatar, Group, ICONS, QuietAction, Row, ScreenTop } from "../components/SettingsList";

const HIGHEST_FIRST: Level[] = ["owner", "gm", "manager", "staff"];

export default function TeamMember() {
    const { userId } = useParams();
    const session = useSession();
    const place = session.place;
    const navigate = useNavigate();
    const recipesOnly = useRecipesOnly();
    const title = useManagerTitle();
    // The Team page hands over what it already knows, so there's no blank moment on a weak signal
    const handedOver = (useLocation().state as { member?: Member } | null)?.member ?? null;
    const [member, setMember] = useState<Member | null>(handedOver);
    const [phone, setPhone] = useState("");
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [promote, setPromote] = useState<{ level: Level; go: () => void } | null>(null);     // waiting for "Yes"

    const load = useCallback(async () => {
        if (!place) return;
        try {
            const [members, phones] = await Promise.all([listMembers(place.id), place.role === "staff" ? new Map<string, string>() : teamPhones(place.id)]);
            setMember(members.find((m) => m.userId === userId) ?? null);
            setPhone(phones.get(userId ?? "") ?? "");
            setLoaded(true);
        } catch (e) {
            setError(t("Couldn't load the team. Check your connection.") + " (" + String(e) + ")");
        }
    }, [place, userId]);

    useEffect(() => { void load(); }, [load]);

    if (!place) return null;
    // Someone else's page, typed in as an address by a manager or staff: back to the list
    if (!mayOpenPerson(levelOf(place.role, place.gm), userId === session.userId)) return <Navigate to="/team" replace />;
    const top = <ScreenTop back="/team" backLabel={t(recipesOnly ? "People" : "Team")} />;
    if (!member) {
        return (
            <div className="page page-narrow settings-page">
                {top}
                {error ? <p className="error" role="alert">{error}</p> : loaded && <p className="muted">{t("They're not on this team anymore.")}</p>}
            </div>
        );
    }

    const me = member.userId === session.userId;
    const name = nameOf(member);
    const level = recipesOnly ? member.role : levelOf(member.role, member.gm);
    const mine = levelOf(place.role, place.gm);
    const choices = levelChoices(mine, level, { me, book: recipesOnly });

    // A recipe book has two levels, with its own words for them
    const label = (l: Level) => recipesOnly && l === "manager" ? t("Can add recipes") : levelLabel(l, title);
    const note = (l: Level) => !recipesOnly ? levelNote(l, title)
        : l === "owner" ? t("Everything: changes anyone's recipes, and who's in it")
        : l === "manager" ? t("Adds recipes and changes their own. For anyone else's, makes their own version.")
        : t("Shared recipes and menus, no costs");

    // Run a change, show its error if any -> TRUE if it worked
    async function run(action: Promise<string | null>): Promise<boolean> {
        setBusy(true);
        const problem = await action;
        setBusy(false);
        setError(problem ? plainError(problem) : "");
        return problem === null;
    }

    // Moving someone: anything above staff waits for "Yes"; GM is its own switch (set_gm)
    function changeLevel(next: Level) {
        if (next === level) return;
        const change = async (action: Promise<string | null>) => { if (await run(action)) await load(); };
        const go = next === "gm" ? () => void change(setGm(place!.id, member!.userId, true))
            : level === "gm" && next === "manager" ? () => void change(setGm(place!.id, member!.userId, false))
            : () => void change(setRole(place!.id, member!.userId, next));
        if (recipesOnly || next === "staff" || (level === "gm" && next === "manager")) go();
        else setPromote({ level: next, go });
    }

    async function remove() {
        const ask = t("Remove {name} from {place}?", { name, place: place!.name }) + "\n\n"
            + t("Invite links you've already sent will stop working, so nobody can use an old one to get back in.");
        if (confirm(ask) && await run(removeMember(place!.id, member!.userId))) navigate("/team", { replace: true });
    }

    async function leave() {
        if (!confirm(t("Leave {place}? You'll need a new invite to come back.", { place: place!.name }))) return;
        if (await run(leavePlace(place!.id, session.userId, place!.name))) navigate("/account", { replace: true });
    }

    // "Text a way back in": Messages, to their number, saying where to go and which account
    // they used. It never signs them in by itself (see wayBackText). No number on file:
    // the share sheet, or copy.
    async function wayBack() {
        const site = isNative ? WEB_ADDRESS : location.origin + location.pathname;
        const text = wayBackText(place!.name, member!, site);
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
            toast(t("Copied"), { sub: t("Paste it in a text to {name}. No number on file for them yet.", { name }) });
        } catch {
            prompt(t("Copy this and send it to {name}:", { name }), text);
        }
    }

    return (
        <div className="page page-narrow settings-page">
            <Presence>
                {promote && (
                    <ConfirmRole who={name} level={promote.level} title={title} place={place.name}
                        onConfirm={() => { promote.go(); setPromote(null); }} onCancel={() => setPromote(null)} />
                )}
            </Presence>
            {top}
            <div className="member-hero">
                <Avatar url="" name={name} email={member.email} size={72} />
                <h1>{name}{me && <span className="muted small"> {t("(you)")}</span>}</h1>
                {member.nickname && member.name && member.nickname !== member.name && <p className="muted">{member.name}</p>}
            </div>
            {error && <p className="error" role="alert">{error}</p>}

            <Group>
                <Row icon={ICONS.mail} title={member.email} sub={t("Email")} />
                {phone && <Row icon={ICONS.phone} title={phone} sub={t("Phone")} />}
                <Row icon={ICONS.people} title={t("Joined")} value={new Date(member.joinedAt).toLocaleDateString(dateStyle(), { month: "short", day: "numeric", year: "numeric" })} />
                {!me && <Row icon={ICONS.restore} title={t(phone ? "Text a way back in" : "Send a way back in")} onClick={() => void wayBack()} />}
            </Group>

            <Group>
                <Row icon={ICONS.user} title={t("Role")} value={choices.length === 0 ? label(level) : undefined}>
                    {choices.length > 0 && (
                        <select className="row-select" aria-label={t("Role for {name}", { name })} value={level} disabled={busy}
                            onChange={(e) => changeLevel(e.target.value as Level)}>
                            {choices.map((l) => <option key={l} value={l}>{label(l)}</option>)}
                        </select>
                    )}
                </Row>
                {/* What each choice means, or just theirs IF I can't change it */}
                <dl className="role-notes member-role-notes">
                    {(choices.length > 0 ? HIGHEST_FIRST.filter((l) => choices.includes(l)) : [level]).map((l) => (
                        <div key={l}><dt>{label(l)}</dt><dd className="muted">{note(l)}</dd></div>
                    ))}
                </dl>
            </Group>

            {me ? (
                <div className="quiet-actions bottom"><QuietAction onClick={() => void leave()}>{t("Leave {name}", { name: place.name })}</QuietAction></div>
            ) : mayRemove(mine, level, recipesOnly) && (
                <div className="quiet-actions bottom"><QuietAction danger onClick={() => void remove()}>{t("Remove from the team")}</QuietAction></div>
            )}
        </div>
    );
}
