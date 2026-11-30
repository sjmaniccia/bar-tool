// ===== Account.tsx =====
// Your account: who you're signed in as, and deleting the account.
// Apple requires that anyone who can make an account in the app can delete it in the app.
//
//     LOAD   what deleting would do (places you own alone go too; others you just leave)
//     ASK    type DELETE to confirm, so it can't happen by a stray tap
//     DELETE then this device is signed out and back at the sign-in screen

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { switchBar, updateProfile, useSession } from "../cloud/session";
import AboutYou from "../components/AboutYou";
import { PRIVACY_URL, TERMS_URL } from "../native";
import { supabase } from "../cloud/client";
import { deleteAccount, previewDeletion, type DeletionPlan } from "../cloud/account";
import { makeHandoffLink, renameBar } from "../cloud/team";
import { placeDetails, setPlaceDetails, useRecipesOnly, type PlaceDetails } from "../data/place";
import { findOnMap, mapsEnabled, suggestAddresses, type Suggestion } from "../cloud/maps";
import { useDb } from "../data/storage";
import Sheet from "../components/Sheet";
import { setShowEverything, useSetupPrefs } from "../data/setup";
import { currentTheme, toggleTheme } from "../theme";
import { reloadNames } from "../cloud/names";
import { setCelebrations, setHaptics, setSounds, toast, useFeedbackSettings, type Celebrations } from "../feedback";

export default function Account() {
    const session = useSession();
    const [plan, setPlan] = useState<DeletionPlan | null>(null);
    const [error, setError] = useState("");
    const [asking, setAsking] = useState(false);
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const [showDelete, setShowDelete] = useState(false);     // tucked away behind a small link

    useEffect(() => {
        if (session.mode !== "ready") return;
        void previewDeletion().then((reply) => ("error" in reply ? setError(reply.error) : setPlan(reply.plan)));
    }, [session.mode]);

    if (session.mode !== "ready") {
        return (
            <div className="page page-narrow">
                <h1>Account</h1>
                <p className="muted">You're using Agave without an account, so there's nothing to delete. Your data stays on this device; clear it from <Link to="/data">Backup &amp; export</Link>.</p>
                <AppSettings />
                <PlaceSettings />
                <SoundSettings />
            </div>
        );
    }

    async function confirmDelete() {
        setBusy(true);
        setError("");
        const problem = await deleteAccount();
        setBusy(false);
        if (problem) setError(problem);
    }

    return (
        <div className="page page-narrow">
            <div className="page-header">
                <div>
                    <h1>Account</h1>
                    <p className="muted">Signed in as {session.email}</p>
                </div>
            </div>

            {/* Two clearly separate parts: what's about ME, then what's about the BUSINESS */}
            <div className="account-group">
                <h2 className="account-group-title">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8 M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>
                    You
                </h2>
                <p className="muted small account-group-note">Just you, in every place you're in.</p>
                <YourName />
                <AppSettings />
                {session.mode === "ready" && <EmailSettings />}
                <SoundSettings />
            </div>

            <div className="account-group">
                <h2 className="account-group-title">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5" /></svg>
                    Your places
                </h2>
                <p className="muted small account-group-note">The businesses and recipe books you belong to. Changes here are seen by everyone in that place.</p>
                <YourPlaces />
                {session.mode !== "ready" || session.bar ? <PlaceDetailsCard /> : null}
                <PlaceSettings />
                <HandOver />
            </div>

            <p className="muted small">How Agave handles your data: <a href={PRIVACY_URL} target="_blank" rel="noreferrer">privacy policy</a> · <a href={TERMS_URL} target="_blank" rel="noreferrer">terms of service</a>. Questions: <a href="mailto:support@getagaveapp.com">support@getagaveapp.com</a></p>

            {/* Deleting isn't a button you stumble on: a quiet link at the very bottom opens it
                (Apple requires it to be findable in the app, so it can't be removed) */}
            {showDelete ? (
                <section className="card danger-card">
                    <h2>Delete your account</h2>
                    <p>This deletes your sign-in for good. It can't be undone.</p>
                    {plan === null && !error && <p className="muted small">Checking your places…</p>}
                    {plan && plan.deleted.length > 0 && (
                        <>
                            <p><strong>These places will be deleted too</strong>, with all their recipes, products, counts and invoices, because you're their only owner:</p>
                            <ul className="plain-list">
                                {plan.deleted.map((p) => (
                                    <li key={p.barId}>
                                        <strong>{p.barName}</strong>
                                        {p.others > 0 && <span className="warn small"> · {p.others} {p.others === 1 ? "person loses" : "people lose"} access</span>}
                                    </li>
                                ))}
                            </ul>
                            <p className="muted small">
                                Want a place to live on without you? Make someone else an owner on the <Link to="/team">Team</Link> page first.
                                Want a copy of its data? Download one from <Link to="/data">Backup &amp; export</Link>.
                            </p>
                        </>
                    )}
                    {plan && plan.left.length > 0 && (
                        <p className="muted small">You'll leave {plan.left.map((p) => p.barName).join(", ")}. {plan.left.length === 1 ? "It stays" : "They stay"} as they are for everyone else.</p>
                    )}
                    {error && <p className="error" role="alert">{error}</p>}

                    {!asking ? (
                        <button className="danger" onClick={() => setAsking(true)} disabled={plan === null}>Delete my account…</button>
                    ) : (
                        <div className="delete-confirm">
                            <label>
                                Type <strong>DELETE</strong> to confirm
                                <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" aria-label="Type DELETE to confirm" />
                            </label>
                            <div className="button-row">
                                <button className="secondary" onClick={() => { setAsking(false); setTyped(""); }} disabled={busy}>Cancel</button>
                                <button className="danger solid" onClick={() => void confirmDelete()} disabled={typed.trim().toUpperCase() !== "DELETE" || busy}>
                                    {busy ? "Deleting…" : "Delete forever"}
                                </button>
                            </div>
                        </div>
                    )}
                </section>
            ) : (
                <button className="link-button small muted delete-reveal" onClick={() => setShowDelete(true)}>Delete account…</button>
            )}
        </div>
    );
}

// Every bar and recipe book I'm in: tap one to open it, or start a new one
function YourPlaces() {
    const session = useSession();
    const navigate = useNavigate();
    const recipesOnly = useRecipesOnly();
    const label = (b: { id: string; role: string; recipeBook: boolean }) => {
        const book = b.id === session.bar?.id ? recipesOnly : b.recipeBook;
        return book ? "Recipe book · " + (b.role === "manager" ? "family" : b.role) : b.role.charAt(0).toUpperCase() + b.role.slice(1);
    };
    async function open(id: string) {
        if (id === session.bar?.id) return;
        navigate("/");
        await switchBar(id);
    }
    return (
        <section className="card">
            <h2>Your establishments</h2>
            <ul className="place-list">
                {session.bars.map((b) => (
                    <li key={b.id}>
                        <button type="button" className={"place-item" + (b.id === session.bar?.id ? " current" : "")} aria-current={b.id === session.bar?.id}
                            onClick={() => void open(b.id)}>
                            <span className="place-check" aria-hidden="true">{b.id === session.bar?.id ? "✓" : ""}</span>
                            <span className="place-name">{b.name}</span>
                            <span className="muted small">{label(b)}</span>
                        </button>
                    </li>
                ))}
            </ul>
            <Link to="/places/new" className="place-new">+ New establishment</Link>
        </section>
    );
}

// The business: owner's name and email, and the address (Google suggests as you type).
//     Owners edit it; everyone else reads it. Blank owner fields start as the signed-in owner's.
//     The address shows on Home, with a little map once it's found.
function PlaceDetailsCard() {
    const session = useSession();
    const db = useDb();
    const saved = placeDetails(db);
    const owner = session.mode !== "ready" || session.bar?.role === "owner";
    const [form, setForm] = useState<PlaceDetails | null>(null);       // null = not edited yet
    const shown: PlaceDetails = form ?? {
        ...saved,
        ownerName: saved.ownerName || (owner ? session.name : ""),
        ownerEmail: saved.ownerEmail || (owner ? session.email : "")
    };
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const change = (part: Partial<PlaceDetails>) => { setForm({ ...shown, ...part }); setNote(""); };

    // WHILE typing the address: ask Google, a moment after the last key
    useEffect(() => {
        if (form === null || form.lat !== null) return;
        const typed = form.address;
        const timer = setTimeout(() => void suggestAddresses(typed).then(setSuggestions), 250);
        return () => clearTimeout(timer);
    }, [form?.address, form?.lat]);     // eslint-disable-line react-hooks/exhaustive-deps

    async function pick(s: Suggestion) {
        setSuggestions([]);
        const found = await s.pick();
        if (found) change({ address: found.address, lat: found.spot.lat, lng: found.spot.lng });
        else change({ address: s.text });
    }

    async function save(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        setSuggestions([]);
        // Typed without picking a suggestion: find it now (it saves either way)
        let details = shown;
        if (details.address.trim() !== "" && details.lat === null) {
            const spot = await findOnMap(details.address);
            details = { ...details, lat: spot?.lat ?? null, lng: spot?.lng ?? null };
        }
        if (details.address.trim() === "") details = { ...details, lat: null, lng: null };
        setPlaceDetails(details);
        setForm(null);
        setBusy(false);
        setNote(details.address && details.lat === null && mapsEnabled ? "Saved, but Google couldn't find that address. Pick one of its suggestions." : "Saved.");
    }

    if (!owner) {
        if (!saved.address && !saved.ownerName) return null;
        return (
            <section className="card">
                <h2>{session.bar?.name}</h2>
                {saved.ownerName && <p>Owner: {saved.ownerName}{saved.ownerEmail ? " · " + saved.ownerEmail : ""}</p>}
                {saved.address && <p>{saved.address}</p>}
            </section>
        );
    }
    return (
        <section className="card">
            <div className="place-title">
                <h2>{session.bar?.name ?? "Your place"}</h2>
                {session.mode === "ready" && session.bar && <RenamePlace barId={session.bar.id} name={session.bar.name} />}
            </div>
            <form className="details-form" onSubmit={(e) => void save(e)}>
                <label className="form-field"><span>Owner's name</span>
                    <input value={shown.ownerName} maxLength={80} autoComplete="name" onChange={(e) => change({ ownerName: e.target.value })} /></label>
                <label className="form-field"><span>Owner's email</span>
                    <input type="email" value={shown.ownerEmail} maxLength={120} autoComplete="email" onChange={(e) => change({ ownerEmail: e.target.value })} /></label>
                <label className="form-field address-field"><span>Address</span>
                    <input value={shown.address} maxLength={200} autoComplete="off" placeholder={mapsEnabled ? "Start typing, then pick it" : "123 Main St, Chattanooga, TN 37402"}
                        onChange={(e) => change({ address: e.target.value, lat: null, lng: null })} />
                    {suggestions.length > 0 && (
                        <ul className="address-suggestions" role="listbox">
                            {suggestions.map((s) => (
                                <li key={s.text}><button type="button" role="option" aria-selected={false} onClick={() => void pick(s)}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4" /></svg>
                                    <span>{s.text}</span>
                                </button></li>
                            ))}
                            <li className="powered muted small">Suggestions from Google</li>
                        </ul>
                    )}
                    {shown.lat !== null && shown.address && <span className="muted small found-note">✓ On the map</span>}
                </label>
                <button type="submit" disabled={busy || form === null}>{busy ? "Saving…" : "Save"}</button>
            </form>
            {note && <p className="muted small" role="status">{note}</p>}
        </section>
    );
}

// Set this place up for someone else? Hand it to its real owner (owner-handoff.sql).
// The invoice copies that owners get by email link here.
//     a one-time link: they open it, sign up, and they're the owner; I become a manager
function HandOver() {
    const session = useSession();
    const recipesOnly = useRecipesOnly();
    const [link, setLink] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(false);
    if (session.mode !== "ready" || session.bar?.role !== "owner") return null;
    const name = session.bar.name;
    const what = recipesOnly ? "recipe book" : "place";

    async function make() {
        setBusy(true);
        setError("");
        const reply = await makeHandoffLink(session.bar!.id);
        if ("error" in reply) setError(reply.error);
        else setLink(reply.url);
        setBusy(false);
    }

    async function send() {
        const text = "I set up " + name + " on Agave for you. Open this to take it over as the owner: " + link;
        if (navigator.share) {
            try { await navigator.share({ text }); } catch { /* closed it */ }
        } else {
            try { await navigator.clipboard.writeText(text); setError("Copied. Paste it into a text or email."); } catch { prompt("Copy this:", text); }
        }
    }

    // On the page: one short row. Tap it for the explanation and the link.
    return (
        <>
            <section className="card handover-row-card">
                <button className="handover-row" onClick={() => setOpen(true)}>
                    <strong>Hand over {name}</strong>
                    <span className="chevron" aria-hidden="true">›</span>
                </button>
            </section>
            {open && (
                <Sheet title={"Hand over " + name} onClose={() => setOpen(false)}>
                    <p className="muted small">
                        Set this {what} up for someone else, like the owner of the bar? Send them a hand-over link. When they open it
                        and sign up, they become the owner of {name}, and you stay on as a manager. Invoice copies go to them from then on.
                    </p>
                    {link ? (
                        <>
                            <p className="handover-link small">{link}</p>
                            <div className="button-row">
                                <button onClick={() => void send()}>Text or email it</button>
                                <button className="link-button" onClick={() => void make()} disabled={busy}>New link</button>
                            </div>
                            <p className="muted small">Works once, for 7 days. A new link turns this one off.</p>
                        </>
                    ) : (
                        <button onClick={() => void make()} disabled={busy}>{busy ? "Making a link…" : "Make a hand-over link"}</button>
                    )}
                    {error && <p className="muted small" role="status">{error}</p>}
                </Sheet>
            )}
        </>
    );
}

// Your name: shown on recipes you add ("Added by Mom") and your versions ("(Mom's Version)")
// About you: name, phone, what you do (the same card a new account fills in first)
//     Save -> "Saved", and on to Home
function YourName() {
    const session = useSession();
    const navigate = useNavigate();
    return (
        <section className="card">
            <h2>About you</h2>
            <p className="muted small">Your name shows on recipes you add ("Added by Jess") and on your team's list.</p>
            <AboutYou key={session.profile.name + session.profile.phone + session.profile.job} start={session.profile} onSaved={(profile) => {
                updateProfile(profile);
                reloadNames();
                toast("Saved", { sub: "Your info is up to date.", sound: "tick" });
                navigate("/");
            }} />
        </section>
    );
}

// My own settings: how Agave looks on my devices
function AppSettings() {
    const [theme, setTheme] = useState(currentTheme);
    return (
        <section className="card">
            <h2>Settings</h2>
            <label className="menu-toggle costing-toggle">
                <span><strong>Dark mode</strong></span>
                <input type="checkbox" checked={theme === "dark"} onChange={() => setTheme(toggleTheme())} />
            </label>
        </section>
    );
}

// The open place's settings (managers and owners): what shows, backups, the POS
function PlaceSettings() {
    const session = useSession();
    const recipesOnly = useRecipesOnly();
    const prefs = useSetupPrefs(session.bar?.id ?? "local");
    if (session.bar?.role === "staff") return null;
    return (
        <section className="card">
            <h2>{session.bar?.name ?? "This place"}: settings</h2>
            {!recipesOnly && (
                <label className="menu-toggle costing-toggle">
                    <span><strong>Show everything</strong><span className="muted small">Every section, even ones you haven't set up yet.</span></span>
                    <input type="checkbox" checked={prefs.showAll} onChange={(e) => setShowEverything(e.target.checked)} />
                </label>
            )}
            <div className="settings-links">
                <Link to="/data">Backup &amp; export</Link>
                {!recipesOnly && <Link to="/sales">POS &amp; sales</Link>}
            </div>
        </section>
    );
}

// Sounds, vibration and celebrations: on by default, switches for anyone who'd rather not
//     iPhones: sounds also stay quiet when the phone is on silent
function SoundSettings() {
    const feedback = useFeedbackSettings();
    return (
        <section className="card">
            <h2>Sounds &amp; celebrations</h2>
            <p className="muted small">The little chimes and pop-ups when something gets done. On an iPhone, sounds stay off while it's on silent.</p>
            <label className="menu-toggle costing-toggle"><span><strong>Sounds</strong></span>
                <input type="checkbox" checked={feedback.sounds} onChange={(e) => setSounds(e.target.checked)} /></label>
            <label className="menu-toggle costing-toggle"><span><strong>Vibration</strong></span>
                <input type="checkbox" checked={feedback.haptics} onChange={(e) => setHaptics(e.target.checked)} /></label>
            <label className="menu-toggle costing-toggle"><span><strong>Celebrations</strong></span>
                <select value={feedback.celebrations} onChange={(e) => setCelebrations(e.target.value as Celebrations)}>
                    <option value="full">Full</option>
                    <option value="subtle">Subtle</option>
                    <option value="off">Off</option>
                </select></label>
        </section>
    );
}


// ===== Emails =====
// The weekly wrap-up (on unless turned off) and brand offers (off until they say yes).
// Saved on the server per person (supabase/email-list.sql), not per place.
function EmailSettings() {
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
    if (!prefs) return null;
    return (
        <section className="card">
            <h2>Emails</h2>
            <label className="check-row">
                <input type="checkbox" checked={prefs.weekly} onChange={(e) => void save({ ...prefs, weekly: e.target.checked })} />
                <span><strong>Weekly wrap-up</strong><span className="muted small"> Your week every Monday: sales, pour cost, what's missing, and the next holiday to plan.</span></span>
            </label>
            <label className="check-row">
                <input type="checkbox" checked={prefs.brands} onChange={(e) => void save({ ...prefs, brands: e.target.checked })} />
                <span><strong>Holiday ideas and offers from drink brands</strong><span className="muted small"> Now and then, from brands we work with. Off unless you turn it on.</span></span>
            </label>
            {note && <p className="muted small" role="status">{note}</p>}
        </section>
    );
}


// Rename the place: a small pencil (not something to tap by accident), then a warning first
//     everyone in the place sees the new name, and so does anyone with an old invite
function RenamePlace({ barId, name }: { barId: string; name: string }) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState(name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const clean = typed.trim();

    async function save() {
        setBusy(true);
        setError("");
        const failed = await renameBar(barId, clean);
        setBusy(false);
        if (failed) return setError(failed);
        toast("Renamed", { sub: "It's " + clean + " now, for everyone.", sound: "tick" });
        setOpen(false);
    }

    return (
        <>
            <button type="button" className="icon-button plain rename-pencil" aria-label={"Rename " + name} title="Rename" onClick={() => { setTyped(name); setError(""); setOpen(true); }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4" /></svg>
            </button>
            {open && (
                <Sheet title={"Rename " + name + "?"} onClose={() => setOpen(false)}>
                    <div className="rename-sheet">
                        <p className="warn-box small">
                            <strong>Everyone in {name} will see the new name</strong>: on their Home, in the place list, and on invites you've already sent.
                            Recipes, counts and everything else stay exactly as they are.
                        </p>
                        <label className="form-field"><span>New name</span>
                            <input value={typed} maxLength={80} autoFocus onChange={(e) => setTyped(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && clean && clean !== name && void save()} />
                        </label>
                        {error && <p className="error small">{error}</p>}
                        <div className="button-row">
                            <button disabled={busy || !clean || clean === name} onClick={() => void save()}>{busy ? "Renaming…" : "Rename"}</button>
                            <button className="secondary" onClick={() => setOpen(false)}>Cancel</button>
                        </div>
                    </div>
                </Sheet>
            )}
        </>
    );
}
