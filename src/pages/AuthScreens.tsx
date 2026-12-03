// ===== AuthScreens.tsx =====
// The screens before the app: sign in, create an account, reset a password,
// and set up a bar. They share one centered card with the Agave seal.

import { isNative, PRIVACY_URL, TERMS_URL } from "../native";

// iPhones and iPads (iPadOS says "Macintosh" but has a touch screen)
const onIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { clearNotice, createBar, enabledProviders, signInWith, type Provider, hasDeviceData, pendingJoinCode, sendPasswordReset, setNewPassword, signIn, signOut, signUp, startDemo, useSession, type StartWith, acceptInvite, declineInvite, pickBar, profileSaved, joinWithCode, openMyRecipes } from "../cloud/session";
import { appJoinUrl, peekInviteLink } from "../cloud/team";
import { supabase } from "../cloud/client";
import { BrandMark } from "../components/BrandMark";
import AboutYou from "../components/AboutYou";

// The card every screen sits in
//     a one-time notice (like "that link didn't work") shows at the top until dismissed
function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
    const { notice } = useSession();
    return (
        <div className="auth-page">
            <div className="auth-card">
                <div className="auth-brand"><BrandMark />Agave</div>
                {notice && (
                    <div className="auth-notice" role="status">
                        <span>{notice}</span>
                        <button type="button" className="link-button" aria-label="Dismiss" onClick={clearNotice}>×</button>
                    </div>
                )}
                <h1>{title}</h1>
                {subtitle && <p className="muted">{subtitle}</p>}
                {children}
            </div>
            <p className="auth-foot muted small">Recipe costing, inventory and ordering for bars, kitchens and breweries.</p>
        </div>
    );
}

export function LoadingScreen() {
    return (
        <div className="auth-page">
            <div className="auth-loading"><BrandMark /><span className="muted">Opening Agave…</span></div>
        </div>
    );
}


// ===== Sign in / create account / forgot password =====

type Tab = "in" | "up" | "forgot";

export function SignInScreen() {
    // Came from an invite link? Say which bar, and start on "Create account"
    const joinCode = pendingJoinCode();
    const [joining, setJoining] = useState<{ barName: string; role: string; recipeBook: boolean } | null | "bad">(null);
    useEffect(() => {
        if (!joinCode) return;
        void peekInviteLink(joinCode).then((info) => setJoining(info ?? "bad"));
    }, [joinCode]);
    const [tab, setTab] = useState<Tab>(joinCode ? "up" : "in");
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
                return setError("Add your name, so others know which recipes and versions are yours.");
            }
            if (password.length < 8) {
                setBusy(false);
                return setError("Use a password of at least 8 characters.");
            }
            const result = await signUp(email, password, name);
            if (result === "confirm") setSent("We sent a link to " + email.trim() + ". Click it to finish making your account, then sign in.");
            else if (result) setError(result);
        } else {
            const result = await sendPasswordReset(email);
            if (result) setError(result);
            else setSent("If " + email.trim() + " has an account, a reset link is on its way.");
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
            <AuthCard title="Check your email" subtitle={sent}>
                <p className="muted small">No email after a few minutes? Check spam, or try again.</p>
                <button className="secondary" onClick={() => switchTab("in")}>Back to sign in</button>
            </AuthCard>
        );
    }

    const titles: Record<Tab, string> = { in: "Sign in", up: "Create your account", forgot: "Reset your password" };
    return (
        <AuthCard title={titles[tab]} subtitle={tab === "forgot" ? "We'll email you a link to set a new one." : undefined}>
            {joining && joining !== "bad" && (
                <div className="auth-joining" role="status">
                    {joining.role === "owner"
                        ? <>You're taking over <strong>{joining.barName}</strong> as its owner.</>
                        : joining.recipeBook
                        ? <>You're joining the <strong>{joining.barName}</strong> recipe book.</>
                        : <>You're joining <strong>{joining.barName}</strong> as {joining.role === "manager" ? "a manager" : "staff"}.</>}
                    {tab === "up" ? " Make an account to get in." : " Sign in to get in."}
                    {onIPhone && !isNative && joinCode && (
                        <a className="button secondary app-open" href={appJoinUrl(joinCode)}>Have the app? Open it there</a>
                    )}
                </div>
            )}
            {joining === "bad" && <p className="error" role="alert">That invite link doesn't work anymore. Ask for a new one.</p>}
            {tab !== "forgot" && (
                <div className="tab-row auth-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === "in"} className={"tab" + (tab === "in" ? " active" : "")} onClick={() => switchTab("in")}>Sign in</button>
                    <button type="button" role="tab" aria-selected={tab === "up"} className={"tab" + (tab === "up" ? " active" : "")} onClick={() => switchTab("up")}>Create account</button>
                </div>
            )}
            {tab !== "forgot" && <SocialButtons creating={tab === "up"} onError={setError} />}
            <form className="auth-form" onSubmit={submit}>
                {tab === "up" && (
                    <label className="form-field">
                        <span>Your name</span>
                        <input autoComplete="given-name" required maxLength={60} value={name} placeholder="What your team calls you"
                            onChange={(e) => setName(e.target.value)} />
                    </label>
                )}
                <label className="form-field">
                    <span>Email</span>
                    <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                {tab !== "forgot" && (
                    <label className="form-field">
                        <span>Password</span>
                        <input type="password" required minLength={tab === "up" ? 8 : undefined}
                            autoComplete={tab === "up" ? "new-password" : "current-password"}
                            value={password} onChange={(e) => setPassword(e.target.value)} />
                    </label>
                )}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy}>
                    {busy ? "One moment…" : tab === "in" ? "Sign in" : tab === "up" ? "Create account" : "Send reset link"}
                </button>
            </form>
            <div className="auth-links">
                {tab === "in" && <button className="link-button" onClick={() => switchTab("forgot")}>Forgot your password?</button>}
                {tab === "forgot" && <button className="link-button" onClick={() => switchTab("in")}>Back to sign in</button>}
            </div>
            {!joinCode && (
                <div className="auth-demo">
                    <span className="muted small">Just looking?</span>
                    <button className="secondary" onClick={startDemo}>Try it without an account</button>
                </div>
            )}
            <p className="muted small auth-legal"><a href={PRIVACY_URL} target="_blank" rel="noreferrer">Privacy policy</a> · <a href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a></p>
        </AuthCard>
    );
}


// ===== Coming back from a reset-password email =====

export function NewPasswordScreen() {
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (password.length < 8) return setError("Use a password of at least 8 characters.");
        const result = await setNewPassword(password);
        if (result) setError(result);
    }

    return (
        <AuthCard title="Set a new password">
            <form className="auth-form" onSubmit={submit}>
                <label className="form-field">
                    <span>New password</span>
                    <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                </label>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit">Save password</button>
            </form>
        </AuthCard>
    );
}


// ===== Signed in, but not in a bar yet =====

// The form for a new location: its name, and what it starts with
//     used here (first location) and on "Start a new location" (another one)
//     Always a bar, restaurant or brewery: family recipe books were retired (Nov 2026),
//     and someone's own recipes live in My recipes. Old recipe books still open and work.
export function PlaceSetupForm({ onCancel, onDone, first = false }: { onCancel?: () => void; onDone?: () => void; first?: boolean }) {
    const deviceHasData = hasDeviceData() && first;    // only offered for a first location
    const [name, setName] = useState("");
    const [start, setStart] = useState<StartWith>(deviceHasData ? "device" : "example");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (name.trim() === "") return setError("Give your location a name.");
        setBusy(true);
        const result = await createBar(name, start);
        if (result) {
            setError(result);
            setBusy(false);
        } else {
            onDone?.();
        }
    }

    // No "start blank": every new location opens with one worked example (data/examples.ts), and
    // anyone who doesn't need it removes it in one tap. Only someone who already made recipes
    // on this device before signing up gets a choice: theirs, or the example.
    return (
        <form className="auth-form" onSubmit={submit}>
            <label className="form-field">
                <span>What's your location called?</span>
                <input required maxLength={100} value={name} placeholder="Shady's Corner" onChange={(e) => setName(e.target.value)} />
            </label>
            {deviceHasData ? (
                <fieldset className="start-options">
                    <legend>Start with</legend>
                    {[
                        { value: "device" as const, label: "What I set up on this device", note: "Bring along the recipes and products you made before signing up." },
                        { value: "example" as const, label: "One example drink", note: "A Gimlet, start to finish, marked (Example). Remove it in one tap." }
                    ].map((o) => (
                        <label key={o.value} className={"start-option" + (start === o.value ? " chosen" : "")}>
                            <input type="radio" name="start" value={o.value} checked={start === o.value} onChange={() => setStart(o.value)} />
                            <span><strong>{o.label}</strong><span className="muted small">{o.note}</span></span>
                        </label>
                    ))}
                </fieldset>
            ) : (
                <p className="muted small example-promise">
                    You'll start with one drink, start to finish: a Gimlet, its simple syrup, the distributor and an invoice,
                    each marked (Example). Already know what you're doing? Remove them in one tap.
                </p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="button-row">
                <button type="submit" disabled={busy}>{busy ? "Setting up…" : "Set it up"}</button>
                {onCancel && <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Back</button>}
            </div>
        </form>
    );
}

// Signed in, in no location yet: ONE question, then one screen for the answer
//     How will you be using Agave?
//         Joining my team           -> type the code from a manager (or paste their link) -> Join
//         Setting it up for my team -> name the location -> in, with the worked example
//         Just for me               -> My recipes
//     Anyone with an invite link, or an email invite waiting, never sees this: they go straight in.
type StartStep = "ask" | "join" | "setup";

export function BarSetupScreen() {
    const session = useSession();
    const [step, setStep] = useState<StartStep>("ask");
    const back = <button className="link-button small start-back" onClick={() => setStep("ask")}>‹ Back</button>;
    if (step === "join") {
        return (
            <AuthCard title="Join your team" subtitle="Type the code from your manager, or paste the link they sent you.">
                <JoinCard />
                {back}
            </AuthCard>
        );
    }
    if (step === "setup") {
        return (
            <AuthCard title="Set up your location">
                <PlaceSetupForm first onCancel={() => setStep("ask")} />
            </AuthCard>
        );
    }
    return (
        <AuthCard title="How will you be using Agave?">
            <StartChoices onPick={(choice) => choice === "mine" ? void openMyRecipes() : setStep(choice)} />
            <p className="muted small auth-signed-in">
                Signed in as {session.email}. <button className="link-button small" onClick={() => void signOut()}>Sign out</button>
            </p>
        </AuthCard>
    );
}

// The answers, as big tappable rows
//     withMine: false when they already keep their own recipes ("Add a location" in Settings)
export function StartChoices({ onPick, withMine = true }: { onPick: (choice: "join" | "setup" | "mine") => void; withMine?: boolean }) {
    const choices: { id: "join" | "setup" | "mine"; title: string; sub: string; icon: string }[] = [
        { id: "join", title: "Joining my team", sub: "My team already uses Agave", icon: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19 M10 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35 M15.5 5.2a3 3 0 0 1 0 5.6" },
        { id: "setup", title: "Setting it up for my team", sub: "We're new to Agave", icon: "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5" },
        { id: "mine", title: "Just for me", sub: "My own specs and recipes", icon: "M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z M9 3v18 M12 8h3" }
    ];
    return (
        <div className="start-choices">
            {choices.filter((c) => withMine || c.id !== "mine").map((c) => (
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
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="KM7Q-2PXR" aria-label="Invite code or link" autoFocus
                    autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} />
                <button type="submit" disabled={busy}>{busy ? "Checking…" : "Join"}</button>
            </form>
            {error && <p className="error small" role="alert">{error}</p>}
            <button className="link-button small" disabled={busy} onClick={() => void checkEmail()}>
                {checked ? "No email invites yet. Check again" : "Invited by email instead? Check for it"}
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
//     BOTH     the same size: full width, 44 tall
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
                    <span>{busy === p ? "Opening " + PROVIDER_NAMES[p] + "…" : (creating ? "Sign up with " : "Continue with ") + PROVIDER_NAMES[p]}</span>
                </button>
            ))}
            <div className="or-line"><span>or use your email</span></div>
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
        ? "You're joining the " + invite.barName + " recipe book."
        : "You're joining " + invite.barName + " as " + ROLE_WORDS[invite.role] + ".";
    return (
        <AuthCard title={"Join " + invite.barName + "?"} subtitle={what}>
            <div className="join-ask">
                <button disabled={busy} onClick={() => void join()}>{busy ? "Joining…" : "Join " + invite.barName}</button>
                <button className="link-button" disabled={busy} onClick={() => void declineInvite()}>Not now</button>
                {error && <p className="error small">{error}</p>}
                <p className="muted small">Signed in as {email}. Not you? <button className="link-button small" onClick={() => void signOut()}>Sign out</button></p>
            </div>
        </AuthCard>
    );
}

// Several places on this account: which one to open
export function PickPlaceScreen() {
    const { bars, email } = useSession();
    const [opening, setOpening] = useState<string | null>(null);

    async function open(id: string) {
        setOpening(id);
        await pickBar(id);
    }

    const places = bars.filter((b) => !b.personal);
    const mine = bars.find((b) => b.personal);
    const icon = (d: string) => (
        <span className="pick-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
        </span>
    );
    return (
        <AuthCard title="Which location?" subtitle={"Signed in as " + email + ". You can switch any time from the Agave menu."}>
            <ul className="pick-places">
                {places.map((bar) => (
                    <li key={bar.id}>
                        <button className="pick-place" disabled={opening !== null} onClick={() => void open(bar.id)}>
                            {icon(bar.recipeBook ? "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11" : "M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5")}
                            <span className="pick-text">
                                <strong>{bar.name}</strong>
                                <span className="muted small">{bar.recipeBook ? "Recipe book" : bar.role === "owner" ? "Owner" : bar.gm ? "GM" : bar.role === "manager" ? "Manager" : "Staff"}</span>
                            </span>
                            <span className="pick-go" aria-hidden="true">{opening === bar.id ? "…" : "›"}</span>
                        </button>
                    </li>
                ))}
            </ul>
            {mine && (
                <>
                    <p className="pick-group-label">Your recipes</p>
                    <button className="pick-place personal" disabled={opening !== null} onClick={() => void open(mine.id)}>
                        {icon("M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z M9 3v18 M12 8h3")}
                        <span className="pick-text">
                            <strong className="handwritten">My recipes</strong>
                            <span className="muted small">Only you</span>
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
        <AuthCard title="Welcome to Agave" subtitle="What should your team call you?">
            <AboutYou start={profile} saveLabel="Continue" onSaved={profileSaved} askJob={false} />
            <p className="muted small auth-signed-in">Signed in as {email}.</p>
        </AuthCard>
    );
}
