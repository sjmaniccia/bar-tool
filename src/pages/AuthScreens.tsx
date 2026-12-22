// ===== AuthScreens.tsx =====
// The screens before the app: sign in, create an account, reset a password,
// and set up a place. They share one centered card with the Agave seal.

import { isNative, PRIVACY_URL, TERMS_URL } from "../native";

// iPhones and iPads (iPadOS says "Macintosh" but has a touch screen)
const onIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { squareWaiting } from "../cloud/squareReturn";
import { clearNotice, createPlace, enabledProviders, signInWith, type Provider, hasDeviceData, pendingJoinCode, sendPasswordReset, setNewPassword, signIn, signOut, signUp, startDemo, useSession, type StartWith, acceptInvite, declineInvite, pickPlace, profileSaved, joinWithCode, openMyRecipes, hasInvite, checkWaiting, stopWaiting } from "../cloud/session";
import { appJoinUrl } from "../cloud/team";
import { supabase } from "../cloud/client";
import { BrandMark } from "../components/BrandMark";
import { Icon } from "../components/LineIcon";
import { ICONS } from "../components/SettingsList";
import AboutYou from "../components/AboutYou";
import AddressInput, { NOWHERE, onTheMap, type Where } from "../components/AddressInput";
import HeaderBox, { HeaderMap } from "../components/HeaderBox";
import { setPlaceDetails } from "../data/place";
import { askLanguage, language, LANGUAGE_TITLE, LANGUAGES, setLanguage, t } from "../language";

// The card every screen sits in
//     a one-time notice (like "that link didn't work") shows at the top until dismissed
// pickLanguage: the globe in the corner, only on the sign-in screens (once they're in, it's in Settings)
function AuthCard({ title, subtitle, children, pickLanguage = false }: { title: string; subtitle?: string; children: ReactNode; pickLanguage?: boolean }) {
    const { notice } = useSession();
    return (
        <div className="auth-page">
            <div className="auth-card">
                <div className="auth-top">
                    <div className="auth-brand"><BrandMark />Agave</div>
                    {pickLanguage && (
                        <button type="button" className="auth-language" aria-label={LANGUAGE_TITLE} title={LANGUAGE_TITLE} onClick={askLanguage}>
                            <Icon d={ICONS.globe} size={18} />{language().toUpperCase()}
                        </button>
                    )}
                </div>
                {notice && (
                    <div className="auth-notice" role="status">
                        <span>{notice}</span>
                        <button type="button" className="link-button" aria-label={t("Dismiss")} onClick={clearNotice}>×</button>
                    </div>
                )}
                <h1>{title}</h1>
                {subtitle && <p className="muted">{subtitle}</p>}
                {children}
            </div>
        </div>
    );
}

export function LoadingScreen() {
    return (
        <div className="auth-page">
            <div className="auth-loading"><BrandMark /><span className="muted">{t("Opening Agave…")}</span></div>
        </div>
    );
}


// ===== English or Español? =====
// The first thing anyone sees, once per device. The phone's own language is first in line:
// one tap and it's done. Changed any time in Settings.

export function LanguageAsk() {
    const likely = language();
    return (
        <div className="auth-page">
            <div className="auth-card language-ask">
                <div className="auth-brand"><BrandMark />Agave</div>
                <h1>{LANGUAGE_TITLE}</h1>
                {[...LANGUAGES].sort((a, b) => Number(b.id === likely) - Number(a.id === likely)).map((l) => (
                    <button key={l.id} lang={l.id} className={l.id === likely ? "" : "secondary"} onClick={() => setLanguage(l.id)}>{l.label}</button>
                ))}
            </div>
        </div>
    );
}


// ===== Sign in / create account / forgot password =====

type Tab = "in" | "up" | "forgot";

export function SignInScreen() {
    // Came with an invite? "Sign in to join", starting on "Create account". Which location it's for
    // is only said once they're in: the server doesn't tell signed-out people (JoinAskScreen)
    const joinCode = pendingJoinCode();
    const invited = hasInvite();
    const [tab, setTab] = useState<Tab>(invited ? "up" : "in");
    const [name, setName] = useState("");          // Create account: what others see ("Added by Mom")
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [sent, setSent] = useState("");          // "Check your email" message
    const [busy, setBusy] = useState(false);

    // WHEN the form is sent: run the action for the open tab, show what happened
    async function submit(event: FormEvent) {
        event.preventDefault();
        setError("");
        setBusy(true);
        if (tab === "in") {
            const result = await signIn(email, password);
            if (result) setError(result);
        } else if (tab === "up") {
            if (name.trim() === "") {
                setBusy(false);
                return setError(t("Add your name, so others know which recipes and versions are yours."));
            }
            if (password.length < 8) {
                setBusy(false);
                return setError(t("Use a password of at least 8 characters."));
            }
            const result = await signUp(email, password, name);
            if (result === "confirm") setSent(t("We sent a link to {email}. Click it to finish making your account, then sign in.", { email: email.trim() }));
            else if (result) setError(result);
        } else {
            const result = await sendPasswordReset(email);
            if (result) setError(result);
            else setSent(t("If {email} has an account, a reset link is on its way.", { email: email.trim() }));
        }
        setBusy(false);
    }

    function switchTab(next: Tab) {
        setTab(next);
        setError("");
        setSent("");
    }

    if (sent) {
        return (
            <AuthCard title={t("Check your email")} subtitle={sent}>
                <p className="muted small">{t("No email after a few minutes? Check spam, or try again.")}</p>
                <button className="secondary" onClick={() => switchTab("in")}>{t("Back to sign in")}</button>
            </AuthCard>
        );
    }

    const titles: Record<Tab, string> = { in: t(invited ? "Sign in to join" : "Sign in"), up: t(invited ? "Sign in to join" : "Create your account"), forgot: t("Reset your password") };
    return (
        <AuthCard pickLanguage title={titles[tab]} subtitle={tab === "forgot" ? t("We'll email you a link to set a new one.") : undefined}>
            {invited && tab !== "forgot" && (
                <div className="auth-joining" role="status">
                    {t("Make an account or sign in, and your invite comes up next.")}
                    {onIPhone && !isNative && joinCode && (
                        <a className="button secondary app-open" href={appJoinUrl(joinCode)}>{t("Have the app? Open it there")}</a>
                    )}
                </div>
            )}
            {!invited && squareWaiting() && <div className="auth-joining" role="status">{t("Sign in to finish connecting Square.")}</div>}
            {tab !== "forgot" && (
                <div className="tab-row auth-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === "in"} className={"tab" + (tab === "in" ? " active" : "")} onClick={() => switchTab("in")}>{t("Sign in")}</button>
                    <button type="button" role="tab" aria-selected={tab === "up"} className={"tab" + (tab === "up" ? " active" : "")} onClick={() => switchTab("up")}>{t("Create account")}</button>
                </div>
            )}
            {tab !== "forgot" && <SocialButtons creating={tab === "up"} onError={setError} />}
            <form className="auth-form" onSubmit={submit}>
                {tab === "up" && (
                    <label className="form-field">
                        <span>{t("Your name")}</span>
                        <input autoComplete="given-name" required maxLength={60} value={name} placeholder={t("What your team calls you")}
                            onChange={(e) => setName(e.target.value)} />
                    </label>
                )}
                <label className="form-field">
                    <span>{t("Email")}</span>
                    <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                {tab !== "forgot" && (
                    <label className="form-field">
                        <span>{t("Password")}</span>
                        <input type="password" required minLength={tab === "up" ? 8 : undefined}
                            autoComplete={tab === "up" ? "new-password" : "current-password"}
                            value={password} onChange={(e) => setPassword(e.target.value)} />
                    </label>
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy}>
                    {busy ? t("One moment…") : tab === "in" ? t("Sign in") : tab === "up" ? t("Create account") : t("Send reset link")}
                </button>
            </form>
            <div className="auth-links">
                {tab === "in" && <button className="link-button" onClick={() => switchTab("forgot")}>{t("Forgot your password?")}</button>}
                {tab === "forgot" && <button className="link-button" onClick={() => switchTab("in")}>{t("Back to sign in")}</button>}
            </div>
            {!invited && (
                <div className="auth-demo">
                    <span className="muted small">{t("Just looking?")}</span>
                    <button className="secondary" onClick={startDemo}>{t("Try it without an account")}</button>
                </div>
            )}
            <p className="muted small auth-legal"><a href={PRIVACY_URL} target="_blank" rel="noreferrer">{t("Privacy policy")}</a> · <a href={TERMS_URL} target="_blank" rel="noreferrer">{t("Terms")}</a></p>
        </AuthCard>
    );
}


// ===== Coming back from a reset-password email =====

export function NewPasswordScreen() {
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (password.length < 8) return setError(t("Use a password of at least 8 characters."));
        const result = await setNewPassword(password);
        if (result) setError(result);
    }

    return (
        <AuthCard title={t("Set a new password")}>
            <form className="auth-form" onSubmit={submit}>
                <label className="form-field">
                    <span>{t("New password")}</span>
                    <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                </label>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit">{t("Save password")}</button>
            </form>
        </AuthCard>
    );
}


// ===== Signed in, but not in a place yet =====

// The form for a new location: its name, and what it starts with
//     used here (first location) and on "Start a new location" (another one)
//     Always a bar, restaurant or brewery: family recipe books were retired (Nov 2026),
//     and someone's own recipes live in My recipes. Old recipe books still open and work.
// Two short screens, so a new location never opens on an empty map:
//     1  What's your location called?          -> Next
//     2  Where is it?  (address, Google suggests) -> Set it up   (or Skip for now)
//        once it's found, a preview of the location's header box with its map
// Only the person setting a location up sees these; someone joining one gives just their name and number.
// onTitle: the screen's title follows the step ("Set up your location", "Where is The Copper Still?")
export function PlaceSetupForm({ onCancel, onDone, onTitle, first = false }: {
    onCancel?: () => void; onDone?: () => void; onTitle?: (title: string) => void; first?: boolean;
}) {
    const session = useSession();
    const deviceHasData = hasDeviceData() && first;    // only offered for a first location
    const [name, setName] = useState("");
    const [start, setStart] = useState<StartWith>(deviceHasData ? "device" : "example");
    const [where, setWhere] = useState<Where>(NOWHERE);
    const [step, setStep] = useState<"name" | "where">("name");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    function go(next: "name" | "where") {
        setStep(next);
        setError("");
        onTitle?.(next === "where" ? t("Where is {place}?", { place: name.trim() }) : t("Set up your location"));
    }

    function named(event: FormEvent) {
        event.preventDefault();
        if (name.trim() === "") return setError(t("Give your location a name."));
        go("where");
    }

    // Make it, then put the address on it (the new location's own data is open by then)
    async function setUp(withAddress: boolean) {
        setBusy(true);
        const found = withAddress ? await onTheMap(where) : NOWHERE;
        const result = await createPlace(name, start);
        if (result) {
            setError(result);
            setBusy(false);
            return;
        }
        if (found.address !== "") setPlaceDetails({ ownerName: session.name, ownerEmail: session.email, ...found });
        onDone?.();
    }

    if (step === "where") {
        return (
            <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void setUp(true); }}>
                <AddressInput value={where} onChange={setWhere} autoFocus />
                {where.lat !== null && where.lng !== null && (
                    <HeaderBox title={name.trim()} lines={[{ icon: "pin", text: where.address.split(",").slice(0, 2).join(",") }]}
                        art={<HeaderMap lat={where.lat} lng={where.lng} />} />
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <div className="button-row">
                    <button type="submit" disabled={busy || where.address.trim() === ""}>{busy ? t("Setting up…") : t("Set it up")}</button>
                    <button type="button" className="secondary" disabled={busy} onClick={() => go("name")}>{t("Back")}</button>
                </div>
                <button type="button" className="link-button small" disabled={busy} onClick={() => void setUp(false)}>{t("Skip for now")}</button>
            </form>
        );
    }

    // No "start blank": every new location opens with one worked example (data/examples.ts), and
    // anyone who doesn't need it removes it in one tap. Only someone who already made recipes
    // on this device before signing up gets a choice: theirs, or the example.
    return (
        <form className="auth-form" onSubmit={named}>
            <label className="form-field">
                <span>{t("What's your location called?")}</span>
                <input required maxLength={100} value={name} placeholder="Shady's Corner" autoFocus onChange={(e) => setName(e.target.value)} />
            </label>
            {deviceHasData ? (
                <fieldset className="start-options">
                    <legend>{t("Start with")}</legend>
                    {[
                        { value: "device" as const, label: t("What I made on this device") },
                        { value: "example" as const, label: t("One example drink") }
                    ].map((o) => (
                        <label key={o.value} className={"start-option" + (start === o.value ? " chosen" : "")}>
                            <input type="radio" name="start" value={o.value} checked={start === o.value} onChange={() => setStart(o.value)} />
                            <span><strong>{o.label}</strong></span>
                        </label>
                    ))}
                </fieldset>
            ) : null}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="button-row">
                <button type="submit">{t("Next")}</button>
                {onCancel && <button type="button" className="secondary" onClick={onCancel}>{t("Back")}</button>}
            </div>
        </form>
    );
}

// Signed in, in no location yet: ONE question, then one screen for the answer
//     How will you be using Agave?
//         Join a location           -> type the code from a manager (or paste their link) -> Join
//         Start a location          -> name the location -> in, with the worked example
//         Just for me               -> My recipes
//     Anyone with an invite link, or an email invite waiting, never sees this: they go straight in.
type StartStep = "ask" | "join" | "setup";

export function PlaceSetupScreen() {
    const session = useSession();
    const [step, setStep] = useState<StartStep>("ask");
    const [setupTitle, setSetupTitle] = useState(t("Set up your location"));
    const back = <button className="link-button small start-back" onClick={() => setStep("ask")}>‹ {t("Back")}</button>;
    if (step === "join") {
        return (
            <AuthCard title={t("Join your team")} subtitle={t("Type or paste the code your manager sent.")}>
                <JoinCard />
                {back}
            </AuthCard>
        );
    }
    if (step === "setup") {
        return (
            <AuthCard title={setupTitle}>
                <PlaceSetupForm first onCancel={() => setStep("ask")} onTitle={setSetupTitle} />
            </AuthCard>
        );
    }
    return (
        <AuthCard title={t("How will you be using Agave?")}>
            <StartChoices onPick={(choice) => choice === "mine" ? void openMyRecipes() : setStep(choice)} />
            <p className="muted small auth-signed-in">
                {t("Signed in as {email}.", { email: session.email })} <button className="link-button small" onClick={() => void signOut()}>{t("Sign out")}</button>
            </p>
        </AuthCard>
    );
}

// The answers, as big tappable rows
function StartChoices({ onPick }: { onPick: (choice: "join" | "setup" | "mine") => void }) {
    const choices: { id: "join" | "setup" | "mine"; title: string; sub: string; icon: string }[] = [
        { id: "join", title: t("Join a location"), sub: t("My team already uses Agave"), icon: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19 M10 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35 M15.5 5.2a3 3 0 0 1 0 5.6" },
        { id: "setup", title: t("Start a location"), sub: t("We're new to Agave"), icon: "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5" },
        { id: "mine", title: t("Just for me"), sub: t("My own specs and recipes"), icon: "M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z M9 3v18 M12 8h3" }
    ];
    return (
        <div className="start-choices">
            {choices.map((c) => (
                <button key={c.id} className="start-choice-row" onClick={() => onPick(c.id)}>
                    <span className="start-choice-icon" aria-hidden="true"><StartIcon d={c.icon} /></span>
                    <span className="start-choice-text"><strong>{c.title}</strong><span className="muted small">{c.sub}</span></span>
                    <span className="start-choice-go" aria-hidden="true">›</span>
                </button>
            ))}
        </div>
    );
}

// "Join your team": a code or a link, then the usual "Join Shady's Corner?"
export function JoinCard() {
    const [typed, setTyped] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [checked, setChecked] = useState(false);
    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError("");
        const failed = await joinWithCode(typed);
        if (failed) setError(failed);
        setBusy(false);
    }
    // Invited by email: take any invites waiting for this address
    async function checkEmail() {
        setBusy(true);
        const { data } = await supabase!.rpc("accept_invites");
        if (typeof data === "number" && data > 0) {
            location.reload();
            return;
        }
        setChecked(true);
        setBusy(false);
    }
    return (
        <div className="join-step">
            <form className="join-code" onSubmit={submit}>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="KM7Q-2PXR" aria-label={t("Invite code or link")} autoFocus
                    autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} />
                <button type="submit" disabled={busy}>{busy ? t("Checking…") : t("Join")}</button>
            </form>
            {error && <p className="error small" role="alert">{error}</p>}
            <button className="link-button small" disabled={busy} onClick={() => void checkEmail()}>
                {checked ? t("No email invites yet. Check again") : t("Invited by email instead? Check for it")}
            </button>
        </div>
    );
}

function StartIcon({ d }: { d: string }) {
    return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}


// "Continue with Apple / Google / Facebook": one tap makes the account or signs in,
// bringing the name and email along. Only the ones switched on in Supabase show.
// The buttons follow each company's rules (App Store review and Google's verification check):
//     APPLE    first, black, white logo + "Sign up with Apple" / "Continue with Apple", system font,
//              no smaller than the other buttons
//     GOOGLE   white, 1px #747775 border, #1F1F1F text in Roboto Medium, and Google's own "G"
//              (the middle of its official 44 x 44 icon button, so there's no second border)
//     BOTH     the same size: full width, 44 tall; in Spanish, the words each company uses itself
// The art is the official files from Apple and Google, never redrawn (SETUP-BRAND-ASSETS.md):
//     public/brand/apple-logo-white.svg (Apple's left-aligned logo for black buttons, 31 x 44)
//     public/brand/google-g.svg (Google's light square icon-only button, 44 x 44)
const PROVIDER_NAMES: Record<Provider, string> = { apple: "Apple", google: "Google", facebook: "Facebook" };
const LOGOS: Partial<Record<Provider, string>> = { apple: "brand/apple-logo-white.svg" };
const GOOGLE_G = "brand/google-g.svg";
const ORDER: Provider[] = ["apple", "google", "facebook"];     // Apple's button goes on top

function SocialButtons({ creating, onError }: { creating: boolean; onError: (error: string) => void }) {
    const [providers, setProviders] = useState<Provider[]>([]);
    const [busy, setBusy] = useState<Provider | null>(null);
    const [googleG, setGoogleG] = useState(true);          // false = the file is missing: text only
    useEffect(() => { void enabledProviders().then((found) => setProviders(ORDER.filter((p) => found.includes(p)))); }, []);
    if (providers.length === 0) return null;

    async function go(provider: Provider) {
        setBusy(provider);
        onError("");
        const problem = await signInWith(provider);
        if (problem) onError(problem);
        setBusy(null);
    }

    return (
        <div className="social-sign-in">
            {providers.map((p) => (
                <button key={p} type="button" className={"social-button " + p} disabled={busy !== null} onClick={() => void go(p)}>
                    {p === "google" && googleG && (
                        <span className="google-g" aria-hidden="true">
                            <img src={import.meta.env.BASE_URL + GOOGLE_G} width={44} height={44} alt="" onError={() => setGoogleG(false)} />
                        </span>
                    )}
                    {LOGOS[p] && <img className="social-logo" src={import.meta.env.BASE_URL + LOGOS[p]} alt="" aria-hidden="true"
                        onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                    <span>{busy === p ? t("Opening {name}…", { name: PROVIDER_NAMES[p] }) : t(creating ? "Sign up with {name}" : "Continue with {name}", { name: PROVIDER_NAMES[p] })}</span>
                </button>
            ))}
            <div className="or-line"><span>{t("or use your email")}</span></div>
        </div>
    );
}


// ===== Right after signing in =====

const ROLE_WORDS: Record<string, string> = { owner: "the owner", manager: "a manager", staff: "staff" };

// Opened someone's invite link: ask before joining
//     "Join Shady's Corner as staff?"  [Join]  Not now
export function JoinAskScreen() {
    const { invite, email } = useSession();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    if (!invite) return null;

    async function join() {
        setBusy(true);
        const failed = await acceptInvite();
        if (failed) {
            setError(failed);
            setBusy(false);
        }
    }

    // Just the access level: "You're joining Shady's Corner as a manager."
    const what = invite.recipeBook
        ? t("You're joining the {place} recipe book.", { place: invite.placeName })
        : t("You're joining {place} as {role}.", { place: invite.placeName, role: t(ROLE_WORDS[invite.role]) });
    return (
        <AuthCard title={t("Join {place}?", { place: invite.placeName })} subtitle={what}>
            <div className="join-ask">
                {invite.role === "staff" && <p>{t("A manager approves you before you're in.")}</p>}
                {invite.sameName && <p>{t("You're already in a location with this name. This is a different one.")}</p>}
                <button disabled={busy} onClick={() => void join()}>{busy ? t("Joining…") : t("Join {place}", { place: invite.placeName })}</button>
                <button className="link-button" disabled={busy} onClick={() => void declineInvite()}>{t("Not now")}</button>
                {error && <p className="error small">{error}</p>}
                <p className="muted small">{t("Signed in as {email}. Not you?", { email })} <button className="link-button small" onClick={() => void signOut()}>{t("Sign out")}</button></p>
            </div>
        </AuthCard>
    );
}

// Asked to join, and nobody has answered yet
//     asks the server again every 20 seconds, and when the app comes back to the screen
//     IF approved -> the location opens by itself. IF denied -> the first question, with a notice
const ASK_AGAIN_MS = 20 * 1000;

export function WaitingScreen() {
    const { waitingFor, email } = useSession();
    const [checked, setChecked] = useState<"no" | "asking" | "not yet">("no");

    useEffect(() => {
        const look = () => { if (document.visibilityState === "visible") void checkWaiting(); };
        const timer = setInterval(look, ASK_AGAIN_MS);
        document.addEventListener("visibilitychange", look);
        return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
    }, []);

    async function look() {
        setChecked("asking");
        if (!(await checkWaiting())) setChecked("not yet");
    }

    return (
        <AuthCard title={t("Waiting for a manager to approve you")}
            subtitle={waitingFor ? t("{place} has your request. This opens by itself once they say yes.", { place: waitingFor }) : t("They have your request. This opens by itself once they say yes.")}>
            <div className="join-ask">
                <button disabled={checked === "asking"} onClick={() => void look()}>{checked === "asking" ? t("Checking…") : t("Check now")}</button>
                {checked === "not yet" && <p className="muted small" role="status">{t("Not yet. In a hurry? Ask them to open Team in Agave.")}</p>}
                <button className="link-button" onClick={stopWaiting}>{t("Do something else meanwhile")}</button>
                <p className="muted small">{t("Signed in as {email}. Not you?", { email })} <button className="link-button small" onClick={() => void signOut()}>{t("Sign out")}</button></p>
            </div>
        </AuthCard>
    );
}

// Several places on this account: which one to open
export function PickPlaceScreen() {
    const { places } = useSession();
    const [opening, setOpening] = useState<string | null>(null);

    async function open(id: string) {
        setOpening(id);
        await pickPlace(id);
    }

    const workplaces = places.filter((b) => !b.personal);
    const mine = places.find((b) => b.personal);
    const icon = (d: string) => (
        <span className="pick-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
        </span>
    );
    return (
        <AuthCard title={t("Which location?")} subtitle={t("Switch any time from the Agave menu.")}>
            <ul className="pick-places">
                {workplaces.map((place) => (
                    <li key={place.id}>
                        <button className="pick-place" disabled={opening !== null} onClick={() => void open(place.id)}>
                            {icon(place.recipeBook ? "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11" : "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5")}
                            <span className="pick-text">
                                <strong>{place.name}</strong>
                                <span className="muted small">{place.recipeBook ? t("Recipe book") : place.role === "owner" ? t("Owner") : place.gm ? "GM" : place.role === "manager" ? t("Manager") : t("Staff")}</span>
                            </span>
                            <span className="pick-go" aria-hidden="true">{opening === place.id ? "…" : "›"}</span>
                        </button>
                    </li>
                ))}
            </ul>
            {mine && (
                <>
                    <p className="pick-group-label">{t("Your recipes")}</p>
                    <button className="pick-place personal" disabled={opening !== null} onClick={() => void open(mine.id)}>
                        {icon("M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z M9 3v18 M12 8h3")}
                        <span className="pick-text">
                            <strong className="handwritten">{t("My recipes")}</strong>
                            <span className="muted small">{t("Only you")}</span>
                        </span>
                        <span className="pick-go" aria-hidden="true">{opening === mine.id ? "…" : "›"}</span>
                    </button>
                </>
            )}
        </AuthCard>
    );
}

// A new account's first step: a little about you, then Home
export function ProfileScreen() {
    const { profile, email } = useSession();
    return (
        <AuthCard title={t("Welcome to Agave")}>
            <AboutYou start={profile} saveLabel="Continue" onSaved={profileSaved} full={false} />
            <p className="muted small auth-signed-in">{t("Signed in as {email}.", { email })}</p>
        </AuthCard>
    );
}
