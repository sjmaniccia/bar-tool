// ===== PlaceSettings.tsx =====
// One place's screen (/account/place/:barId). What you see depends on YOUR role THERE:
//
//                          owner   manager   staff
//     rename (pencil)        ✓
//     details, address      edit    edit      read
//     team, connections,     ✓       ✓
//       what shows, backup
//     hand over              ✓
//     bottom of the screen  Leave   Leave     Leave
//                           Delete
//
//     The place's details live on its own data, so they show for the location that's OPEN.
//     Another place gets an "Open it" row first.
//     LEAVE and DELETE sit at the very bottom, as plain text, under empty space:
//         leave    "Leave Shady's?" -> gone from my list (the last owner is told to hand it over)
//         delete   owners: type the location's name -> hidden for everyone, restorable 30 days,
//                  restore link emailed (cloud/placeLife.ts, supabase/place-delete.sql)
//     My recipes has neither: it's yours until you delete your account.

import { usePlan, type Plan } from "../cloud/plan";
import { daysUntil } from "../data/plans";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { switchBar, useSession, type BarInfo } from "../cloud/session";
import { makeHandoffLink, renameBar, listMembers } from "../cloud/team";
import { deletePlace, leavePlace } from "../cloud/placeLife";
import { placeDetails, setPlaceDetails, useRecipesOnly, type PlaceDetails } from "../data/place";
import { findOnMap, mapsEnabled, suggestAddresses, type Suggestion } from "../cloud/maps";
import { useDb } from "../data/storage";
import { setShowEverything, useSetupPrefs } from "../data/setup";
import Sheet from "../components/Sheet";
import { toast } from "../feedback";
import { clearExamples, hasExamples } from "../data/examples";
import { BRAND_COLORS, savedBrand, setPlaceBrand } from "../data/brand";
import { removePhoto, saveLogo } from "../cloud/photos";
import { Group, ICONS, QuietAction, Row, RoleTag, ScreenTop, SvgIcon } from "../components/SettingsList";
import { MANAGER_TITLES, managerTitle, setManagerTitle, type ManagerTitle } from "../cloud/roles";
import NotFound from "./NotFound";

type Open = "" | "details" | "rename" | "handover" | "leave" | "delete" | "brand";

export default function PlaceSettings() {
    const { barId } = useParams();
    const session = useSession();
    const navigate = useNavigate();
    const db = useDb();
    const recipesOnly = useRecipesOnly();
    const prefs = useSetupPrefs(barId ?? "local");
    const [sheet, setSheet] = useState<Open>("");
    const [people, setPeople] = useState<number | null>(null);
    const plan = usePlan();                     // the open location's plan (cloud/plan.ts)
    const place = session.bars.find((b) => b.id === barId);

    useEffect(() => {
        if (place && !place.personal) void listMembers(place.id).then((m) => setPeople(m.length)).catch(() => setPeople(null));
    }, [place?.id]);    // eslint-disable-line react-hooks/exhaustive-deps

    if (!place) return <NotFound />;
    const open = place.id === session.bar?.id;
    const owner = place.role === "owner";
    const runs = place.role !== "staff";        // owners and managers
    const details = open ? placeDetails(db) : null;
    const book = place.personal || (open ? recipesOnly : place.recipeBook);
    const name = place.personal ? "My recipes" : place.name;
    const close = () => setSheet("");

    function removeExamples() {
        if (!confirm("Remove every (Example) item? The example drink, preps, products, distributor, invoice and menu go. Anything of yours stays.")) return;
        clearExamples();
        toast("Examples removed", { sub: "It's all yours from here.", sound: "tick" });
    }

    async function openIt() {
        navigate("/");
        await switchBar(place!.id);
    }

    return (
        <div className="page page-narrow settings-page">
            <ScreenTop />
            <div className={"place-hero " + (place.personal ? "personal" : place.role)}>
                <span className="place-hero-icon"><SvgIcon d={book ? ICONS.book : ICONS.place} size={26} /></span>
                <h1>
                    {name}
                    {owner && !place.personal && (
                        <button type="button" className="icon-button plain rename-pencil" aria-label={"Rename " + name} title="Rename" onClick={() => setSheet("rename")}>
                            <SvgIcon d={ICONS.pencil} size={16} />
                        </button>
                    )}
                </h1>
                <p className="muted">
                    {place.personal ? "Just you. It stays yours wherever you work." : <><RoleTag role={place.role} gm={place.gm} />{people !== null && " · " + people + (people === 1 ? " person" : " people")}{open && " · Open now"}</>}
                </p>
            </div>

            {!open && (
                <Group>
                    <Row icon={ICONS.open} title={"Open " + name} sub={runs && !place.personal ? "To change its details, team and connections." : undefined} onClick={() => void openIt()} />
                </Group>
            )}

            {open && !place.personal && (
                runs ? (
                    <Group caption="This location">
                        {planLabel(plan) && <Row icon={ICONS.star} title="Plan" value={planLabel(plan)} to="/upgrade" />}
                        <Row icon={ICONS.pin} title="Details and address" value={details?.address ? shortAddress(details.address) : "Add"} onClick={() => setSheet("details")} />
                        <Row icon={ICONS.people} title={book ? "People" : "Team"} value={people ?? undefined} to="/team" />
                        {!book && owner && (
                            // "Manager" or "Shift lead": what this location calls the level below the GM (cloud/roles.ts)
                            <Row icon={ICONS.user} title="What managers are called" sub="On invites, the Team page and role tags.">
                                <select className="row-select" value={managerTitle(db)} aria-label="What managers are called"
                                    onChange={(e) => setManagerTitle(e.target.value as ManagerTitle)}>
                                    {MANAGER_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
                                </select>
                            </Row>
                        )}
                        {!book && <Row icon={ICONS.plug} title="POS and sales" to="/sales" />}
                        {!book && (
                            <Row icon={ICONS.eye} title="Show everything" sub="Every section, even ones not set up yet.">
                                <input type="checkbox" className="switch" checked={prefs.showAll} onChange={(e) => setShowEverything(e.target.checked)} aria-label="Show everything" />
                            </Row>
                        )}
                        <Row icon={ICONS.palette} title="Color and logo" value={plan.isPro ? <BrandPreview /> : <span className="pro-tag">Pro</span>}
                            onClick={() => plan.isPro ? setSheet("brand") : navigate("/upgrade?from=brand")} />
                        <Row icon={ICONS.export} title="Backup and export" to="/data" />
                        {hasExamples(db) && <Row icon={ICONS.trash} title="Remove examples" sub="The made-up Gimlet, its preps, products, distributor and invoice." onClick={removeExamples} />}
                    </Group>
                ) : (details?.address || details?.ownerName) ? (
                    <Group caption="This location">
                        {details.address && <Row icon={ICONS.pin} title={details.address} />}
                        {details.ownerName && <Row icon={ICONS.user} title="Owner" value={details.ownerName} />}
                    </Group>
                ) : null
            )}

            {open && place.personal && (
                <Group>
                    <Row icon={ICONS.export} title="Backup and export" to="/data" />
                </Group>
            )}

            {owner && !place.personal && (
                <Group>
                    <Row icon={ICONS.handover} title={"Hand over " + name} sub="Set it up for someone else? Make them the owner." onClick={() => setSheet("handover")} />
                </Group>
            )}

            {!place.personal && (
                <div className="quiet-actions bottom">
                    <QuietAction onClick={() => setSheet("leave")}>Leave {name}</QuietAction>
                    {owner && <QuietAction danger onClick={() => setSheet("delete")}>Delete {name}…</QuietAction>}
                </div>
            )}

            {sheet === "details" && open && <DetailsSheet onClose={close} />}
            {sheet === "brand" && open && plan.isPro && <BrandSheet placeId={place.id} onClose={close} />}
            {sheet === "rename" && <RenameSheet place={place} onClose={close} />}
            {sheet === "handover" && <HandOverSheet place={place} book={book} onClose={close} />}
            {sheet === "leave" && <LeaveSheet place={place} onClose={close} />}
            {sheet === "delete" && <DeleteSheet place={place} people={people} onClose={close} />}
        </div>
    );
}

// ===== Color and logo (data/brand.ts): seen by everyone in the location =====
//     the color changes right away (tap and look); the logo shows in the header, on Home,
//     and on printed spec cards

function BrandPreview() {
    const brand = savedBrand(useDb());
    const color = BRAND_COLORS.find((c) => c.id === brand.color)!;
    return (
        <>
            {brand.logo && <img src={brand.logo} alt="" style={{ height: 20, maxWidth: 60, objectFit: "contain" }} />}
            <span className="brand-dot" style={{ width: 18, height: 18, background: color.light.accent }} aria-label={color.label} />
        </>
    );
}

function BrandSheet({ placeId, onClose }: { placeId: string; onClose: () => void }) {
    const db = useDb();
    const brand = savedBrand(db);
    const session = useSession();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function pickLogo(file: File | undefined) {
        if (!file) return;
        setBusy(true);
        setError("");
        const result = await saveLogo(session.mode === "ready" ? placeId : null, file);
        setBusy(false);
        if ("error" in result) return setError(result.error);
        const old = brand.logo;
        setPlaceBrand({ logo: result.url });
        if (old) void removePhoto(old);
        toast("Logo added", { sub: "Everyone here sees it now.", sound: "tick" });
    }

    function removeLogo() {
        const old = brand.logo;
        setPlaceBrand({ logo: "" });
        if (old) void removePhoto(old);
    }

    return (
        <Sheet title="Color and logo" onClose={onClose}>
            <div className="brand-sheet">
                <p className="muted small">Make Agave look like your location. Everyone here sees it: buttons, links and the header take your color, and your logo shows on Home and on printed specs.</p>
                <section>
                    <h3>Logo</h3>
                    <div className="brand-logo-row">
                        <span className="brand-logo-preview">{brand.logo ? <img src={brand.logo} alt="Your logo" /> : <span className="muted small">None</span>}</span>
                        <label className={"button secondary" + (busy ? " disabled" : "")}>
                            {busy ? "Saving…" : brand.logo ? "Change" : "Add a logo"}
                            <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
                        </label>
                        {brand.logo && <button className="link-button small" onClick={removeLogo}>Remove</button>}
                    </div>
                    <p className="muted small">A PNG with a see-through background looks best in both light and dark.</p>
                    {error && <p className="error small" role="alert">{error}</p>}
                </section>
                <section>
                    <h3>Color</h3>
                    <div className="brand-swatches" role="radiogroup" aria-label="Color">
                        {BRAND_COLORS.map((c) => (
                            <label key={c.id} className={"brand-swatch" + (brand.color === c.id ? " chosen" : "")}>
                                <input type="radio" name="brand-color" checked={brand.color === c.id} onChange={() => setPlaceBrand({ color: c.id })} />
                                <span className="brand-dot" style={{ background: c.light.accent, boxShadow: "inset 0 0 0 9px " + c.light.soft }} aria-hidden="true" />
                                {c.label}
                            </label>
                        ))}
                    </div>
                </section>
                <button onClick={onClose}>Done</button>
            </div>
        </Sheet>
    );
}

// The Plan row's value: "Pro trial, 23 days left", "Pro, yearly", "Free"…  ("" = no row: the demo)
function planLabel(plan: Plan): string {
    if (plan.status === "trialing") return plan.isPro ? "Pro trial, " + daysUntil(plan.trialEndsAt) + " days left" : "Free";
    if (plan.status === "active") return plan.cancelAtPeriodEnd ? "Pro, ending soon" : "Pro, " + (plan.interval === "year" ? "yearly" : "monthly");
    if (plan.status === "past_due") return "Payment didn't go through";
    if (plan.status === "canceled") return "Free";
    return "";
}

// "123 Market St, Chattanooga, TN 37402, USA" -> "123 Market St"
function shortAddress(address: string): string {
    return address.split(",")[0].trim();
}


// ===== Details: owner's name and email, and the address (Google suggests as you type) =====
function DetailsSheet({ onClose }: { onClose: () => void }) {
    const session = useSession();
    const db = useDb();
    const saved = placeDetails(db);
    const owner = session.bar?.role === "owner";
    const [form, setForm] = useState<PlaceDetails>({
        ...saved,
        ownerName: saved.ownerName || (owner ? session.name : ""),
        ownerEmail: saved.ownerEmail || (owner ? session.email : "")
    });
    const [typing, setTyping] = useState(false);
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [busy, setBusy] = useState(false);
    const change = (part: Partial<PlaceDetails>) => setForm({ ...form, ...part });

    // WHILE typing the address: ask Google, a moment after the last key
    useEffect(() => {
        if (!typing || form.lat !== null) return;
        const typed = form.address;
        const timer = setTimeout(() => void suggestAddresses(typed).then(setSuggestions), 250);
        return () => clearTimeout(timer);
    }, [form.address, form.lat, typing]);

    async function pick(s: Suggestion) {
        setSuggestions([]);
        setTyping(false);
        const found = await s.pick();
        if (found) change({ address: found.address, lat: found.spot.lat, lng: found.spot.lng });
        else change({ address: s.text });
    }

    async function save(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        setSuggestions([]);
        // Typed without picking a suggestion: find it now (it saves either way)
        let details = form;
        if (details.address.trim() !== "" && details.lat === null) {
            const spot = await findOnMap(details.address);
            details = { ...details, lat: spot?.lat ?? null, lng: spot?.lng ?? null };
        }
        if (details.address.trim() === "") details = { ...details, lat: null, lng: null };
        setPlaceDetails(details);
        setBusy(false);
        toast("Saved", { sub: details.address && details.lat === null && mapsEnabled ? "Google couldn't find that address on the map." : undefined, sound: "tick" });
        onClose();
    }

    return (
        <Sheet title="Details and address" onClose={onClose}>
            <form className="details-form" onSubmit={(e) => void save(e)}>
                <label className="form-field"><span>Owner's name</span>
                    <input value={form.ownerName} maxLength={80} autoComplete="name" onChange={(e) => change({ ownerName: e.target.value })} /></label>
                <label className="form-field"><span>Owner's email</span>
                    <input type="email" value={form.ownerEmail} maxLength={120} autoComplete="email" onChange={(e) => change({ ownerEmail: e.target.value })} /></label>
                <label className="form-field address-field"><span>Address</span>
                    <input value={form.address} maxLength={200} autoComplete="off" placeholder={mapsEnabled ? "Start typing, then pick it" : "123 Main St, Chattanooga, TN 37402"}
                        onChange={(e) => { setTyping(true); change({ address: e.target.value, lat: null, lng: null }); }} />
                    {suggestions.length > 0 && (
                        <ul className="address-suggestions" role="listbox">
                            {suggestions.map((s) => (
                                <li key={s.text}><button type="button" role="option" aria-selected={false} onClick={() => void pick(s)}>
                                    <SvgIcon d={ICONS.pin} size={16} />
                                    <span>{s.text}</span>
                                </button></li>
                            ))}
                            <li className="powered muted small">Suggestions from Google</li>
                        </ul>
                    )}
                    {form.lat !== null && form.address && <span className="muted small found-note">✓ On the map</span>}
                </label>
                <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            </form>
        </Sheet>
    );
}


// ===== Rename: a warning first, everyone sees the new name =====
function RenameSheet({ place, onClose }: { place: BarInfo; onClose: () => void }) {
    const [typed, setTyped] = useState(place.name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const clean = typed.trim();

    async function save() {
        setBusy(true);
        setError("");
        const failed = await renameBar(place.id, clean);
        setBusy(false);
        if (failed) return setError(failed);
        toast("Renamed", { sub: "It's " + clean + " now, for everyone.", sound: "tick" });
        onClose();
    }

    return (
        <Sheet title={"Rename " + place.name + "?"} onClose={onClose}>
            <div className="rename-sheet">
                <p className="warn-box small">
                    <strong>Everyone in {place.name} will see the new name</strong>: on their Home, in their list of locations, and on invites you've already sent.
                    Recipes, counts and everything else stay exactly as they are.
                </p>
                <label className="form-field"><span>New name</span>
                    <input value={typed} maxLength={80} autoFocus onChange={(e) => setTyped(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && clean && clean !== place.name && void save()} />
                </label>
                {error && <p className="error small">{error}</p>}
                <div className="button-row">
                    <button disabled={busy || !clean || clean === place.name} onClick={() => void save()}>{busy ? "Renaming…" : "Rename"}</button>
                    <button className="secondary" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </Sheet>
    );
}


// ===== Hand over: a one-time link that makes someone else the owner (owner-handoff.sql) =====
//     they open it and sign up -> they're the owner; I stay on as a manager
function HandOverSheet({ place, book, onClose }: { place: BarInfo; book: boolean; onClose: () => void }) {
    const [link, setLink] = useState<string | null>(null);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);

    async function make() {
        setBusy(true);
        setNote("");
        const reply = await makeHandoffLink(place.id);
        if ("error" in reply) setNote(reply.error);
        else setLink(reply.url);
        setBusy(false);
    }

    async function send() {
        const text = "I set up " + place.name + " on Agave for you. Open this to take it over as the owner: " + link;
        if (navigator.share) {
            try { await navigator.share({ text }); } catch { /* closed it */ }
        } else {
            try { await navigator.clipboard.writeText(text); setNote("Copied. Paste it into a text or email."); } catch { prompt("Copy this:", text); }
        }
    }

    return (
        <Sheet title={"Hand over " + place.name} onClose={onClose}>
            <p className="muted small">
                Set this {book ? "recipe book" : "location"} up for someone else, like the owner of the bar? Send them a hand-over link. When they open it
                and sign up, they become the owner of {place.name}, and you stay on as a manager. Invoice copies go to them from then on.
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
            {note && <p className="muted small" role="status">{note}</p>}
        </Sheet>
    );
}


// ===== Leave =====
function LeaveSheet({ place, onClose }: { place: BarInfo; onClose: () => void }) {
    const session = useSession();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function leave() {
        setBusy(true);
        setError("");
        const failed = await leavePlace(place.id, session.userId, place.name);
        setBusy(false);
        if (failed) return setError(failed);
        navigate("/account");      // the notice says "You left ..." (cloud/placeLife.ts)
    }

    return (
        <Sheet title={"Leave " + place.name + "?"} onClose={onClose}>
            <p>You'll lose access to its recipes, specs and everything else, on every device. {place.role === "owner" ? "Another owner can invite you back." : "The owner can invite you back."}</p>
            <p className="muted small">Recipes you added stay with {place.name}. Your own versions in My recipes stay yours.</p>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="button-row">
                <button className="danger solid" disabled={busy} onClick={() => void leave()}>{busy ? "Leaving…" : "Leave"}</button>
                <button className="secondary" onClick={onClose}>Cancel</button>
            </div>
        </Sheet>
    );
}


// ===== Delete (owners): type the name, restorable for 30 days =====
function DeleteSheet({ place, people, onClose }: { place: BarInfo; people: number | null; onClose: () => void }) {
    const navigate = useNavigate();
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const matches = typed.trim().toLowerCase() === place.name.trim().toLowerCase();
    const others = people === null ? 0 : people - 1;

    async function confirmDelete() {
        setBusy(true);
        setError("");
        const result = await deletePlace(place.id, place.name);
        setBusy(false);
        if (typeof result === "string") return setError(result);
        navigate("/account");      // the notice says it's deleted, and how to undo it (cloud/placeLife.ts)
    }

    return (
        <Sheet title={"Delete " + place.name + "?"} onClose={onClose}>
            <p className="warn-box small">
                <strong>Everything in {place.name} goes</strong>: recipes, specs, products, counts, invoices and its connections.
                {others > 0 && <> The {others} other {others === 1 ? "person" : "people"} in it lose access right away.</>}
            </p>
            <p className="muted small">Changed your mind? You'll have 30 days to restore it, from the email we send you or from Settings. After that it's gone for good.</p>
            <label className="form-field">
                <span>Type <strong>{place.name}</strong> to confirm</span>
                <input value={typed} autoComplete="off" autoCapitalize="off" onChange={(e) => setTyped(e.target.value)} />
            </label>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="button-row">
                <button className="danger solid" disabled={!matches || busy} onClick={() => void confirmDelete()}>{busy ? "Deleting…" : "Delete " + place.name}</button>
                <button className="secondary" onClick={onClose}>Cancel</button>
            </div>
        </Sheet>
    );
}
