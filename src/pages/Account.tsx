// ===== Account.tsx =====
// Settings, laid out like a phone's own Settings app: a short list, each row showing its
// current value, and each opening its own screen.
//
//     /account                 you at the top (picture, name), then
//                              YOUR PLACES   every location you're in, with your role IN THAT PLACE
//                                            (owner of one, staff at another: both show right)
//                              RECENTLY DELETED   places you can still restore (30 days)
//                              YOU           emails, sounds, appearance
//                              help and legal, then quiet Sign out and Delete account
//     /account/profile         picture, name, phone, what you do
//     /account/place/:id       one location (pages/PlaceSettings.tsx)
//     /account/emails, sounds, appearance, language, help, delete    one setting each
// Without an account (the demo) it's the same list, minus the account parts.

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { myRecipesBook, openMyRecipes, signOut, updateProfile, useSession } from "../cloud/session";
import AboutYou from "../components/AboutYou";
import { PRIVACY_URL, TERMS_URL } from "../native";
import { supabase } from "../cloud/client";
import { deleteAccount, previewDeletion, type DeletionPlan } from "../cloud/account";
import { removeAvatar, saveAvatar } from "../cloud/avatar";
import { daysLeft, deletedPlaces, restorePlace, type DeletedPlace } from "../cloud/placeLife";
import { useRecipesOnly } from "../data/place";
import { setShowEverything, useSetupPrefs } from "../data/setup";
import { APPEARANCES, savedAppearance, setAppearance, type Appearance } from "../theme";
import { TEXT_SIZES, savedTextSize, setTextSize, type TextSize } from "../textSize";
import { reloadNames } from "../cloud/names";
import { setCelebrations, setHaptics, setSounds, toast, useFeedbackSettings, type Celebrations } from "../feedback";
import { Avatar, Group, ICONS, QuietAction, Row, RoleTag, ScreenTop, SvgIcon } from "../components/SettingsList";
import NotFound from "./NotFound";
import HeaderBox from "../components/HeaderBox";
import { ArtGears } from "../components/HeaderArt";
import { LANGUAGE_TITLE, languagePack, LANGUAGES, setLanguage, t, useLanguage } from "../language";
import { setMeasures, useMeasures, type Measures } from "../measures";

const SUPPORT = "support@getagaveapp.com";

export default function Account() {
    const session = useSession();
    if (session.mode !== "ready") return <DeviceSettings />;
    return <AccountHome />;
}

// /account/:section
export function AccountSection() {
    const { section } = useParams();
    const session = useSession();
    const signedIn = session.mode === "ready";
    if (section === "appearance") return <AppearanceScreen />;
    if (section === "language") return <LanguageScreen />;
    if (section === "measurements") return <MeasuresScreen />;
    if (section === "sounds") return <SoundsScreen />;
    if (section === "help") return <HelpScreen />;
    if (section === "profile" && signedIn) return <ProfileScreen />;
    if (section === "emails" && signedIn) return <EmailsScreen />;
    if (section === "delete" && signedIn) return <DeleteAccountScreen />;
    return <NotFound />;
}


// ===== The list =====

function AccountHome() {
    const session = useSession();
    const navigate = useNavigate();
    const feedback = useFeedbackSettings();
    const [deleted, setDeleted] = useState<DeletedPlace[]>([]);
    const [restoring, setRestoring] = useState("");
    const mine = myRecipesBook();
    async function openMine() {
        navigate("/");
        await openMyRecipes();
    }

    useEffect(() => {
        void deletedPlaces().then(setDeleted);
    }, [session.places.length]);

    async function restore(place: DeletedPlace) {
        setRestoring(place.id);
        const result = await restorePlace({ id: place.id });
        setRestoring("");
        if ("error" in result) return toast("Couldn't restore it", { sub: result.error, tone: "warn" });
        toast("Welcome back", { sub: result.name + " is restored for everyone." + (result.pro ? " Agave Pro is back on." : ""), sound: "success" });
        setDeleted(deleted.filter((d) => d.id !== place.id));
        navigate("/");
    }

    async function leave() {
        if (session.sync.pending > 0 && !confirm(session.sync.pending + " changes haven't been sent yet (no connection). Sign out and lose them?")) return;
        await signOut();
    }

    const textSize = savedTextSize();
    const appearance = (APPEARANCES.find((a) => a.id === savedAppearance())?.label ?? "") + (textSize === "default" ? "" : " · " + TEXT_SIZES.find((t) => t.id === textSize)?.label + " text");
    return (
        <div className="page page-narrow settings-page">
            <HeaderBox heading title="Settings" lines={[{ text: "You, your locations, and how Agave works for you." }]} art={<ArtGears />} />

            <Link to="/account/profile" className="settings-me">
                <Avatar url={session.profile.avatar} name={session.name} email={session.email} size={56} />
                <span className="settings-text">
                    <span className="settings-me-name">{session.name || "Add your name"}</span>
                    <span className="settings-sub">{session.email}</span>
                    <span className="settings-link-text">Edit profile</span>
                </span>
                <span className="settings-chevron" aria-hidden="true">›</span>
            </Link>

            {/* Places (with my role in each), then my own recipes: kept apart */}
            <Group caption="Your locations">
                {session.places.filter((b) => !b.personal).map((b) => {
                    const open = b.id === session.place?.id;
                    const sub = [open ? "Open now" : "", b.recipeBook ? "Recipe book" : ""].filter(Boolean).join(" · ");
                    return (
                        <Row key={b.id} icon={b.recipeBook ? ICONS.book : ICONS.place} title={b.name}
                            sub={sub || undefined} value={<RoleTag role={b.role} gm={b.gm} />} to={"/account/place/" + b.id} />
                    );
                })}
                <Row icon={ICONS.plus} title={session.places.some((b) => !b.personal) ? "Add a location" : "Join a team or open a location"} to="/places/new" tone="accent" />
            </Group>

            <Group caption="Your recipes">
                {mine
                    ? <Row icon={ICONS.book} title="My recipes" sub={mine.id === session.place?.id ? "Open now · Only you" : "Only you. They go with you."} to={"/account/place/" + mine.id} />
                    : <Row icon={ICONS.book} title="Start My recipes" sub="Your own specs, kept just for you, wherever you work." onClick={() => void openMine()} />}
            </Group>

            {deleted.length > 0 && (
                <Group caption="Recently deleted">
                    {deleted.map((d) => (
                        <Row key={d.id} icon={ICONS.restore} title={d.name}
                            sub={"Restorable for " + daysLeft(d.restoreUntil) + " more " + (daysLeft(d.restoreUntil) === 1 ? "day" : "days")}>
                            <button className="small-button" disabled={restoring !== ""} onClick={() => void restore(d)}>
                                {restoring === d.id ? "Restoring…" : "Restore"}
                            </button>
                        </Row>
                    ))}
                </Group>
            )}

            <Group caption="You">
                <Row icon={ICONS.mail} title="Emails" to="/account/emails" />
                <Row icon={ICONS.sound} title="Sounds and celebrations" value={feedback.sounds ? "On" : "Off"} to="/account/sounds" />
                <Row icon={ICONS.moon} title="Appearance" value={appearance} to="/account/appearance" />
                <LanguageRow />
                <MeasuresRow />
            </Group>

            <Group>
                <Row icon={ICONS.help} title="Help and legal" to="/account/help" />
            </Group>

            <div className="quiet-actions">
                <QuietAction danger onClick={() => void leave()}>Sign out</QuietAction>
                <QuietAction onClick={() => navigate("/account/delete")}>Delete account…</QuietAction>
            </div>
        </div>
    );
}

// No account (the demo): this device's settings and its one location


function DeviceSettings() {
    const recipesOnly = useRecipesOnly();
    const prefs = useSetupPrefs("local");
    const feedback = useFeedbackSettings();
    const appearance = APPEARANCES.find((a) => a.id === savedAppearance())?.label;
    return (
        <div className="page page-narrow settings-page">
            <HeaderBox heading title="Settings" lines={[{ text: "How Agave works on this device." }]} art={<ArtGears />} />
            <p className="muted small">You're using Agave without an account, so everything stays on this device.</p>
            <Group caption="This device">
                <Row icon={ICONS.sound} title="Sounds and celebrations" value={feedback.sounds ? "On" : "Off"} to="/account/sounds" />
                <Row icon={ICONS.moon} title="Appearance" value={appearance} to="/account/appearance" />
                <LanguageRow />
                <MeasuresRow />
            </Group>
            <Group caption="Your data">
                {!recipesOnly && (
                    <Row icon={ICONS.eye} title="Show everything" sub="Every section, even ones you haven't set up yet.">
                        <input type="checkbox" className="switch" checked={prefs.showAll} onChange={(e) => setShowEverything(e.target.checked)} aria-label="Show everything" />
                    </Row>
                )}
                <Row icon={ICONS.export} title="Backup and export" to="/data" />
                {!recipesOnly && <Row icon={ICONS.plug} title="POS and sales" to="/sales" />}
            </Group>
            <Group>
                <Row icon={ICONS.help} title="Help and legal" to="/account/help" />
            </Group>
        </div>
    );
}


// ===== Profile: picture, name, phone, what you do =====

function ProfileScreen() {
    const session = useSession();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function pick(file: File | undefined) {
        if (!file) return;
        setBusy(true);
        setError("");
        const result = await saveAvatar(file, session.userId, session.profile.avatar);
        setBusy(false);
        if ("error" in result) return setError(result.error);
        updateProfile({ ...session.profile, avatar: result.url });
        toast("Looking good", { sub: "Your team will see your new picture.", sound: "tick" });
    }

    async function remove() {
        setBusy(true);
        const failed = await removeAvatar(session.profile.avatar);
        setBusy(false);
        if (failed) return setError(failed);
        updateProfile({ ...session.profile, avatar: "" });
    }

    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Profile" />
            <div className="profile-photo">
                <Avatar url={session.profile.avatar} name={session.name} email={session.email} size={96} />
                <div className="profile-photo-actions">
                    <label className={"button secondary" + (busy ? " disabled" : "")}>
                        {busy ? "Saving…" : session.profile.avatar ? "Change photo" : "Add a photo"}
                        <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {session.profile.avatar && <button className="link-button small" disabled={busy} onClick={() => void remove()}>Remove</button>}
                </div>
                {error && <p className="error small" role="alert">{error}</p>}
            </div>
            <section className="card">
                <p className="muted small">Your name and picture show on recipes you add ("Added by Jess") and on your team's list. Your phone is for the people you work with.</p>
                <AboutYou key={session.profile.name + session.profile.phone + session.profile.job} start={session.profile} onSaved={(profile) => {
                    updateProfile({ ...profile, avatar: session.profile.avatar });
                    reloadNames();
                    toast("Saved", { sub: "Your info is up to date.", sound: "tick" });
                    navigate("/");
                }} />
                <p className="muted small">Signed in as {session.email}</p>
            </section>
        </div>
    );
}


// ===== One setting each =====

// Three picture cards, like Supabase's: each a tiny drawing of Agave in that mode.
//     System shows whatever the phone is set to right now (light or dark), with a small phone badge
//     and "Light right now" under it, so it reads as "same as my phone", not as a third look.
function AppearanceScreen() {
    const phoneDark = usePhoneDark();
    const [picked, setPicked] = useState<Appearance>(savedAppearance);
    const choose = (a: Appearance) => { setAppearance(a); setPicked(a); };
    const [size, setSize] = useState<TextSize>(savedTextSize);
    const pickSize = (t: TextSize) => { setTextSize(t); setSize(t); };
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Appearance" />
            <p className="muted small">Choose how Agave looks to you, or match your phone. System switches with it at night.</p>
            <section className="appearance-section">
            <h2>Theme</h2>
            <div className="theme-cards" role="radiogroup" aria-label="Appearance">
                {APPEARANCES.map((a) => (
                    <label key={a.id} className={"theme-card" + (picked === a.id ? " chosen" : "")}>
                        <span className={"theme-preview " + a.id} aria-hidden="true">
                            <MiniApp tone={a.id === "dark" || (a.id === "system" && phoneDark) ? "dark" : "light"} />
                            {a.id === "system" && <span className="theme-phone"><SvgIcon d={PHONE_ICON} size={14} /></span>}
                        </span>
                        <span className="theme-label">
                            <input type="radio" name="appearance" checked={picked === a.id} onChange={() => choose(a.id)} />
                            <span className="theme-label-text">
                                {a.label}
                                {a.id === "system" && <span className="theme-now">{phoneDark ? "Dark right now" : "Light right now"}</span>}
                            </span>
                        </span>
                    </label>
                ))}
            </div>
            </section>

            <section className="appearance-section">
                <h2>Text size</h2>
                <div className="text-cards" role="radiogroup" aria-label="Text size">
                    {TEXT_SIZES.map((t) => (
                        <label key={t.id} className={"text-card" + (size === t.id ? " chosen" : "")}>
                            <input type="radio" name="text-size" checked={size === t.id} onChange={() => pickSize(t.id)} />
                            <span className="text-sample" style={{ fontSize: 22 * t.scale + "px" }} aria-hidden="true">Aa</span>
                            <span className="text-card-label">{t.label}</span>
                        </label>
                    ))}
                </div>
                <p className="muted small">On an iPhone, Agave also follows the text size in your phone's Settings. Increase Contrast and Reduce Motion are followed too.</p>
            </section>
        </div>
    );
}

// ===== Language =====
// Found by anyone, whatever it's set to now: the row and the screen say it in every language

function LanguageRow() {
    const now = useLanguage();
    return <Row icon={ICONS.globe} title={LANGUAGE_TITLE} value={LANGUAGES.find((l) => l.id === now)?.label} to="/account/language" />;
}

function LanguageScreen() {
    const now = useLanguage();
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title={LANGUAGE_TITLE} backLabel={t("Settings")} />
            <div className="language-cards" role="radiogroup" aria-label={LANGUAGE_TITLE}>
                {LANGUAGES.map((l) => (
                    <label key={l.id} className={"text-card" + (now === l.id ? " chosen" : "")} lang={l.id}>
                        <input type="radio" name="language" checked={now === l.id} onChange={() => setLanguage(l.id)} />
                        <span className="language-name">{l.label}</span>
                    </label>
                ))}
            </div>
            <p className="muted small">{t("Only for you, on this device. Everyone on your team picks their own.")}</p>
            {languagePack()?.finished === false && <p className="muted small">{t("Signing in, Home, training and recipes are translated so far. The rest is on its way. Names, ingredients and directions show the way your bar wrote them.")}</p>}
        </div>
    );
}

// ===== Measurements =====
// US is the normal setting; metric changes how amounts show, never what's saved (data/measure.ts)

const MEASURES: { id: Measures; label: string; example: string }[] = [
    { id: "us", label: "US", example: "oz, cups, lb, °F" },
    { id: "metric", label: "Metric", example: "ml, g, kg, °C" }
];

function MeasuresRow() {
    const now = useMeasures();
    return <Row icon={ICONS.ruler} title={t("Measurements")} value={t(MEASURES.find((m) => m.id === now)!.label)} to="/account/measurements" />;
}

function MeasuresScreen() {
    const now = useMeasures();
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title={t("Measurements")} backLabel={t("Settings")} />
            <div className="language-cards" role="radiogroup" aria-label={t("Measurements")}>
                {MEASURES.map((m) => (
                    <label key={m.id} className={"text-card" + (now === m.id ? " chosen" : "")}>
                        <input type="radio" name="measurements" checked={now === m.id} onChange={() => setMeasures(m.id)} />
                        <span className="language-name">{t(m.label)}</span>
                        <span className="text-card-label">{m.example}</span>
                    </label>
                ))}
            </div>
            <p className="muted small">{t("Changes how recipes and training show amounts, only for you, on this device. Costs, counts and orders stay the same.")}</p>
        </div>
    );
}

const PHONE_ICON = "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M11 18h2";

// Is the phone (or computer) set to dark mode right now? Updates the moment it changes.
function usePhoneDark(): boolean {
    const darkQuery = () => (typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null);
    const [dark, setDark] = useState(() => darkQuery()?.matches ?? false);
    useEffect(() => {
        const query = darkQuery();
        if (!query) return;
        const update = () => setDark(query.matches);
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);
    return dark;
}

// A tiny Agave screen: top bar with the green mark, two cards with lines (one green, like a price)
function MiniApp({ tone }: { tone: "light" | "dark" }) {
    return (
        <span className={"mini-app " + tone}>
            <span className="mini-bar"><span className="mini-mark" /><span className="mini-tab" /><span className="mini-tab" /></span>
            <span className="mini-card"><span className="mini-line short" /><span className="mini-line" /><span className="mini-line accent" /></span>
            <span className="mini-card"><span className="mini-line short" /><span className="mini-line" /></span>
        </span>
    );
}

function SoundsScreen() {
    const feedback = useFeedbackSettings();
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Sounds and celebrations" />
            <p className="muted small">The little chimes and pop-ups when something gets done. On an iPhone, sounds stay off while it's on silent.</p>
            <Group>
                <Row title="Sounds"><input type="checkbox" className="switch" checked={feedback.sounds} onChange={(e) => setSounds(e.target.checked)} aria-label="Sounds" /></Row>
                <Row title="Vibration"><input type="checkbox" className="switch" checked={feedback.haptics} onChange={(e) => setHaptics(e.target.checked)} aria-label="Vibration" /></Row>
                <Row title="Celebrations">
                    <select value={feedback.celebrations} onChange={(e) => setCelebrations(e.target.value as Celebrations)} aria-label="Celebrations">
                        <option value="full">Full</option>
                        <option value="subtle">Subtle</option>
                        <option value="off">Off</option>
                    </select>
                </Row>
            </Group>
        </div>
    );
}

// The weekly wrap-up (on unless turned off) and brand offers (off until they say yes).
// Saved on the server per person (supabase/email-list.sql), not per place.
function EmailsScreen() {
    const [prefs, setPrefs] = useState<{ weekly: boolean; brands: boolean } | null>(null);
    const [note, setNote] = useState("");
    useEffect(() => {
        void supabase!.rpc("my_email_prefs").then(({ data, error }) => {
            const row = (data as { weekly_wrap: boolean; brand_offers: boolean }[] | null)?.[0];
            setPrefs(error || !row ? { weekly: true, brands: false } : { weekly: row.weekly_wrap, brands: row.brand_offers });
        });
    }, []);
    async function save(next: { weekly: boolean; brands: boolean }) {
        setPrefs(next);
        const { error } = await supabase!.rpc("set_email_prefs", { weekly: next.weekly, brands: next.brands });
        setNote(error ? "Couldn't save. Has email-list.sql been run in Supabase?" : "Saved");
    }
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Emails" />
            {prefs && (
                <Group>
                    <Row title="Weekly wrap-up" sub="Coming soon: your week by email. Nothing goes out yet. Leave it on and you'll get it when it starts.">
                        <input type="checkbox" className="switch" checked={prefs.weekly} onChange={(e) => void save({ ...prefs, weekly: e.target.checked })} aria-label="Weekly wrap-up" />
                    </Row>
                    <Row title="Holiday ideas and offers from drink brands" sub="Now and then, from brands we work with. Off unless you turn it on.">
                        <input type="checkbox" className="switch" checked={prefs.brands} onChange={(e) => void save({ ...prefs, brands: e.target.checked })} aria-label="Offers from drink brands" />
                    </Row>
                </Group>
            )}
            {note && <p className="muted small" role="status">{note}</p>}
        </div>
    );
}

function HelpScreen() {
    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Help and legal" />
            <Group>
                <Row title="Send feedback or report a problem" to="/feedback" />
                <Row title="Email support" value={SUPPORT} onClick={() => { location.href = "mailto:" + SUPPORT; }} />
            </Group>
            <Group>
                <Row title="Privacy policy" onClick={() => window.open(PRIVACY_URL, "_blank", "noreferrer")} />
                <Row title="Terms of service" onClick={() => window.open(TERMS_URL, "_blank", "noreferrer")} />
            </Group>
        </div>
    );
}


// ===== Delete account =====
// Apple requires that anyone who can make an account in the app can delete it in the app.
//     LOAD   what deleting would do (places you own alone go too; others you just leave)
//     ASK    type DELETE to confirm, so it can't happen by a stray tap
//     DELETE then this device is signed out and back at the sign-in screen
function DeleteAccountScreen() {
    const session = useSession();
    const [plan, setPlan] = useState<DeletionPlan | null>(null);
    const [error, setError] = useState("");
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        void previewDeletion().then((reply) => ("error" in reply ? setError(reply.error) : setPlan(reply.plan)));
    }, []);

    const coOwned = (plan?.left ?? []).filter((p) => session.places.some((s) => s.id === p.placeId && s.role === "owner"));

    async function confirmDelete() {
        setBusy(true);
        setError("");
        const problem = await deleteAccount();
        setBusy(false);
        if (problem) setError(problem);
    }

    return (
        <div className="page page-narrow settings-page">
            <ScreenTop title="Delete your account" />
            <section className="card danger-card">
                <p>This deletes your sign-in for good, with your profile and My recipes. It can't be undone.</p>
                {plan === null && !error && <p className="muted small">Checking your locations…</p>}
                {plan && plan.deleted.length > 0 && (
                    <>
                        <p><strong>These locations will be deleted too</strong>, with all their recipes, products, counts and invoices, because you're their only owner:</p>
                        <ul className="plain-list">
                            {plan.deleted.map((p) => (
                                <li key={p.placeId}>
                                    <strong>{p.placeName}</strong>
                                    {p.others > 0 && <span className="warn small"> · {p.others} {p.others === 1 ? "person loses" : "people lose"} access</span>}
                                </li>
                            ))}
                        </ul>
                        <p className="muted small">If any of them are on Agave Pro, it's cancelled right away and you won't be charged again.</p>
                        <p className="muted small">
                            Want a location to live on without you? Hand it over or make someone else an owner from that location's settings first.
                            Want a copy of its data? Download one from <Link to="/data">Backup and export</Link>.
                        </p>
                    </>
                )}
                {plan && plan.left.length > 0 && (
                    <p className="muted small">You'll leave {plan.left.map((p) => p.placeName).join(", ")}. {plan.left.length === 1 ? "It stays" : "They stay"} as they are for everyone else.</p>
                )}
                {/* Another owner stays, so its plan does too, on whoever's card it's on */}
                {coOwned.length > 0 && (
                    <p className="warn small">If your card pays for Agave Pro at {coOwned.map((p) => p.placeName).join(", ")}, it keeps paying. Change the card or cancel in that location's plan first.</p>
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <label className="form-field">
                    <span>Type <strong>DELETE</strong> to confirm</span>
                    <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" />
                </label>
                <button className="danger solid" onClick={() => void confirmDelete()} disabled={plan === null || typed.trim().toUpperCase() !== "DELETE" || busy}>
                    {busy ? "Deleting…" : "Delete my account forever"}
                </button>
            </section>
        </div>
    );
}
