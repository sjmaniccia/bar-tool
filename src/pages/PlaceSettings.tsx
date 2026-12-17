// ===== PlaceSettings.tsx =====
// One place's screen (/account/place/:placeId). What you see depends on YOUR role THERE:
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
import { stillOpen, switchPlace, useSession, type PlaceInfo } from "../cloud/session";
import { makeHandoffLink, renamePlace, listMembers } from "../cloud/team";
import { deletePlace, leavePlace } from "../cloud/placeLife";
import { placeDetails, setPlaceDetails, useRecipesOnly, type PlaceDetails } from "../data/place";
import { mapsEnabled } from "../cloud/maps";
import AddressInput, { onTheMap } from "../components/AddressInput";
import { useDb } from "../data/storage";
import { setShowEverything, useSetupPrefs } from "../data/setup";
import Sheet from "../components/Sheet";
import { toast } from "../feedback";
import { clearExamples, hasExamples } from "../data/examples";
import { BRAND_COLORS, savedBrand, setPlaceBrand } from "../data/brand";
import { changeLogo, removePhoto } from "../cloud/photos";
import { Group, ICONS, QuietAction, Row, RoleTag, ScreenTop, SvgIcon } from "../components/SettingsList";
import { canRun, MANAGER_TITLES, managerTitle, setManagerTitle, type ManagerTitle } from "../cloud/roles";
import NotFound from "./NotFound";
import { t } from "../language";
import { BoldName } from "../components/Phrase";
import { plainError } from "../cloud/plainErrors";
import Presence from "../components/Presence";

type Open = "" | "details" | "rename" | "handover" | "leave" | "delete" | "brand";

export default function PlaceSettings() {
    const { placeId } = useParams();
    const session = useSession();
    const navigate = useNavigate();
    const db = useDb();
    const recipesOnly = useRecipesOnly();
    const prefs = useSetupPrefs(placeId ?? "local");
    const [sheet, setSheet] = useState<Open>("");
    const [people, setPeople] = useState<number | null>(null);
    const plan = usePlan();                     // the open location's plan (cloud/plan.ts)
    const place = session.places.find((b) => b.id === placeId);

    useEffect(() => {
        if (place && !place.personal) void listMembers(place.id).then((m) => setPeople(m.length)).catch(() => setPeople(null));
    }, [place?.id]);    // eslint-disable-line react-hooks/exhaustive-deps

    if (!place) return <NotFound />;
    const open = place.id === session.place?.id;
    const owner = place.role === "owner";
    const runs = place.role !== "staff";        // owners and managers
    const details = open ? placeDetails(db) : null;
    const book = place.personal || (open ? recipesOnly : place.recipeBook);
    const name = place.personal ? t("My recipes") : place.name;
    const close = () => setSheet("");

    function removeExamples() {
        if (!confirm(t("Remove every (Example) item? The example drink, preps, products, distributor, invoice and menu go. Anything of yours stays."))) return;
        clearExamples();
        toast(t("Examples removed"), { sub: t("It's all yours from here."), sound: "tick" });
    }

    async function openIt() {
        navigate("/");
        await switchPlace(place!.id);
    }

    return (
        <div className="page page-narrow settings-page">
            <ScreenTop />
            <div className={"place-hero " + (place.personal ? "personal" : place.role)}>
                <span className="place-hero-icon"><SvgIcon d={book ? ICONS.book : ICONS.place} size={26} /></span>
                <h1>
                    {name}
                    {owner && !place.personal && (
                        <button type="button" className="icon-button plain rename-pencil" aria-label={t("Rename {name}", { name })} title={t("Rename")} onClick={() => setSheet("rename")}>
                            <SvgIcon d={ICONS.pencil} size={16} />
                        </button>
                    )}
                </h1>
                <p className="muted">
                    {place.personal ? t("Just you. It stays yours wherever you work.") : <><RoleTag role={place.role} gm={place.gm} />{people !== null && " · " + t(people === 1 ? "{n} person" : "{n} people", { n: people })}{open && " · " + t("Open now")}</>}
                </p>
            </div>

            {!open && (
                <Group>
                    <Row icon={ICONS.open} title={t("Open {name}", { name })} sub={runs && !place.personal ? t("To change its details, team and connections.") : undefined} onClick={() => void openIt()} />
                </Group>
            )}

            {open && !place.personal && (
                runs ? (
                    <Group caption={t("This location")}>
                        {planLabel(plan) && <Row icon={ICONS.star} title={t("Plan")} value={plan.status === "free" && owner ? <span className="pro-tag">{t("Try Pro")}</span> : planLabel(plan)} to="/upgrade" />}
                        <Row icon={ICONS.pin} title={t("Details and address")} value={details?.address ? shortAddress(details.address) : t("Add")} onClick={() => setSheet("details")} />
                        <Row icon={ICONS.people} title={t(book ? "People" : "Team")} value={people ?? undefined} to="/team" />
                        {!book && canRun(place) && (
                            // "Manager" or "Shift lead": what this location calls the level below the GM (cloud/roles.ts)
                            <Row icon={ICONS.user} title={t("What managers are called")} sub={t("On invites, the Team page and role tags.")}>
                                <select className="row-select" value={managerTitle(db)} aria-label={t("What managers are called")}
                                    onChange={(e) => setManagerTitle(e.target.value as ManagerTitle)}>
                                    {MANAGER_TITLES.map((title) => <option key={title} value={title}>{t(title)}</option>)}
                                </select>
                            </Row>
                        )}
                        {!book && <Row icon={ICONS.plug} title={t("POS and sales")} to="/sales" />}
                        {!book && (
                            <Row icon={ICONS.eye} title={t("Show everything")} sub={t("Every section, even ones not set up yet.")}>
                                <input type="checkbox" className="switch" checked={prefs.showAll} onChange={(e) => setShowEverything(e.target.checked)} aria-label={t("Show everything")} />
                            </Row>
                        )}
                        <Row icon={ICONS.palette} title={t("Color and logo")} value={plan.isPro ? <BrandPreview /> : <span className="pro-tag">Pro</span>}
                            onClick={() => plan.isPro ? setSheet("brand") : navigate("/upgrade?from=brand")} />
                        <Row icon={ICONS.export} title={t("Backup and export")} to="/data" />
                        {hasExamples(db) && <Row icon={ICONS.trash} title={t("Remove examples")} sub={t("The made-up Gimlet, its preps, products, distributor and invoice.")} onClick={removeExamples} />}
                    </Group>
                ) : (details?.address || details?.ownerName) ? (
                    <Group caption={t("This location")}>
                        {details.address && <Row icon={ICONS.pin} title={details.address} />}
                        {details.ownerName && <Row icon={ICONS.user} title={t("Owner")} value={details.ownerName} />}
                    </Group>
                ) : null
            )}

            {open && place.personal && (
                <Group>
                    <Row icon={ICONS.export} title={t("Backup and export")} to="/data" />
                </Group>
            )}

            {owner && !place.personal && (
                <Group>
                    <Row icon={ICONS.handover} title={t("Hand over {name}", { name })} sub={t("Set it up for someone else? Make them the owner.")} onClick={() => setSheet("handover")} />
                </Group>
            )}

            {!place.personal && (
                <div className="quiet-actions bottom">
                    <QuietAction onClick={() => setSheet("leave")}>{t("Leave {name}", { name })}</QuietAction>
                    {owner && <QuietAction danger onClick={() => setSheet("delete")}>{t("Delete {name}…", { name })}</QuietAction>}
                </div>
            )}

            <Presence>{sheet === "details" && open && <DetailsSheet onClose={close} />}</Presence>
            <Presence>{sheet === "brand" && open && plan.isPro && <BrandSheet placeId={place.id} onClose={close} />}</Presence>
            <Presence>{sheet === "rename" && <RenameSheet place={place} onClose={close} />}</Presence>
            <Presence>{sheet === "handover" && <HandOverSheet place={place} book={book} onClose={close} />}</Presence>
            <Presence>{sheet === "leave" && <LeaveSheet place={place} onClose={close} />}</Presence>
            <Presence>{sheet === "delete" && <DeleteSheet place={place} people={people} onClose={close} />}</Presence>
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
            <span className="brand-dot" style={{ width: 18, height: 18, background: color.light.accent }} aria-label={t(color.label)} />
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
        const problem = await changeLogo(session.mode === "ready" ? placeId : null, file);
        setBusy(false);
        if (problem) {
            setError(problem.error);
            if (problem.switched) toast(t("The logo wasn't saved"), { sub: problem.error, tone: "warn" });   // this sheet is gone by now
            return;
        }
        toast(t("Logo added"), { sub: t("Everyone here sees it now."), sound: "tick" });
    }

    function removeLogo() {
        const old = brand.logo;
        setPlaceBrand({ logo: "" });
        if (old) void removePhoto(old);
    }

    return (
        <Sheet title={t("Color and logo")} onClose={onClose}>
            <div className="brand-sheet">
                <p className="muted small">{t("Make Agave look like your location. Everyone here sees it: buttons, links and the header take your color, and your logo shows on Home and on printed specs.")}</p>
                <section>
                    <h3>{t("Logo")}</h3>
                    <div className="brand-logo-row">
                        <span className="brand-logo-preview">{brand.logo ? <img src={brand.logo} alt={t("Your logo")} /> : <span className="muted small">{t("None")}</span>}</span>
                        <label className={"button secondary" + (busy ? " disabled" : "")}>
                            {t(busy ? "Saving…" : brand.logo ? "Change" : "Add a logo")}
                            <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
                        </label>
                        {brand.logo && <button className="link-button small" onClick={removeLogo}>{t("Remove")}</button>}
                    </div>
                    <p className="muted small">{t("A PNG with a see-through background looks best in both light and dark.")}</p>
                    {error && <p className="error small" role="alert">{error}</p>}
                </section>
                <section>
                    <h3>{t("Color")}</h3>
                    <div className="brand-swatches" role="radiogroup" aria-label={t("Color")}>
                        {BRAND_COLORS.map((c) => (
                            <label key={c.id} className={"brand-swatch" + (brand.color === c.id ? " chosen" : "")}>
                                <input type="radio" name="brand-color" checked={brand.color === c.id} onChange={() => setPlaceBrand({ color: c.id })} />
                                <span className="brand-dot" style={{ background: c.light.accent, boxShadow: "inset 0 0 0 9px " + c.light.soft }} aria-hidden="true" />
                                {t(c.label)}
                            </label>
                        ))}
                    </div>
                </section>
                <button onClick={onClose}>{t("Done")}</button>
            </div>
        </Sheet>
    );
}

// The Plan row's value: "Pro trial, 23 days left", "Pro, yearly", "Free"…  ("" = no row: the demo)
function planLabel(plan: Plan): string {
    if (plan.status === "trialing") return plan.isPro ? t("Pro trial, {n} days left", { n: daysUntil(plan.trialEndsAt) }) : t("Free");
    if (plan.status === "active") return t(plan.cancelAtPeriodEnd ? "Pro, ending soon" : plan.interval === "year" ? "Pro, yearly" : "Pro, monthly");
    if (plan.status === "past_due") return t("Payment didn't go through");
    if (plan.status === "canceled" || plan.status === "free") return t("Free");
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
    const owner = session.place?.role === "owner";
    const [form, setForm] = useState<PlaceDetails>({
        ...saved,
        ownerName: saved.ownerName || (owner ? session.name : ""),
        ownerEmail: saved.ownerEmail || (owner ? session.email : "")
    });
    const [busy, setBusy] = useState(false);
    const change = (part: Partial<PlaceDetails>) => setForm({ ...form, ...part });

    async function save(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        const details = { ...form, ...await onTheMap(form) };
        // IF another location was opened during the address lookup, these aren't its details
        if (!(await stillOpen(session.mode === "ready" ? session.place!.id : null))) {
            toast(t("The details weren't saved"), { sub: t("Another location was opened before it finished."), tone: "warn" });
            return;
        }
        setPlaceDetails(details);
        setBusy(false);
        toast(t("Saved"), { sub: details.address && details.lat === null && mapsEnabled ? t("Google couldn't find that address on the map.") : undefined, sound: "tick" });
        onClose();
    }

    return (
        <Sheet title={t("Details and address")} onClose={onClose}>
            <form className="details-form" onSubmit={(e) => void save(e)}>
                <label className="form-field"><span>{t("Owner's name")}</span>
                    <input value={form.ownerName} maxLength={80} autoComplete="name" onChange={(e) => change({ ownerName: e.target.value })} /></label>
                <label className="form-field"><span>{t("Owner's email")}</span>
                    <input type="email" value={form.ownerEmail} maxLength={120} autoComplete="email" onChange={(e) => change({ ownerEmail: e.target.value })} /></label>
                <AddressInput value={form} onChange={(where) => change(where)} />
                <button type="submit" disabled={busy}>{t(busy ? "Saving…" : "Save")}</button>
            </form>
        </Sheet>
    );
}


// ===== Rename: a warning first, everyone sees the new name =====
function RenameSheet({ place, onClose }: { place: PlaceInfo; onClose: () => void }) {
    const [typed, setTyped] = useState(place.name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const clean = typed.trim();

    async function save() {
        setBusy(true);
        setError("");
        const failed = await renamePlace(place.id, clean);
        setBusy(false);
        if (failed) return setError(plainError(failed));
        toast(t("Renamed"), { sub: t("It's {name} now, for everyone.", { name: clean }), sound: "tick" });
        onClose();
    }

    return (
        <Sheet title={t("Rename {name}?", { name: place.name })} onClose={onClose}>
            <div className="rename-sheet">
                <p className="warn-box small">
                    <strong>{t("Everyone in {place} will see the new name", { place: place.name })}</strong>{t(": on their Home, in their list of locations, and on invites you've already sent.")}
                    {" " + t("Recipes, counts and everything else stay exactly as they are.")}
                </p>
                <label className="form-field"><span>{t("New name")}</span>
                    <input value={typed} maxLength={80} autoFocus onChange={(e) => setTyped(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && clean && clean !== place.name && void save()} />
                </label>
                {error && <p className="error small">{error}</p>}
                <div className="button-row">
                    <button disabled={busy || !clean || clean === place.name} onClick={() => void save()}>{t(busy ? "Renaming…" : "Rename")}</button>
                    <button className="secondary" onClick={onClose}>{t("Cancel")}</button>
                </div>
            </div>
        </Sheet>
    );
}


// ===== Hand over: a one-time link that makes someone else the owner (owner-handoff.sql) =====
//     they open it and sign up -> they're the owner; I stay on as a manager
function HandOverSheet({ place, book, onClose }: { place: PlaceInfo; book: boolean; onClose: () => void }) {
    const [link, setLink] = useState<string | null>(null);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);

    async function make() {
        setBusy(true);
        setNote("");
        const reply = await makeHandoffLink(place.id);
        if ("error" in reply) setNote(plainError(reply.error));
        else setLink(reply.url);
        setBusy(false);
    }

    async function send() {
        const text = t("I set up {place} on Agave for you. Open this to take it over as the owner: {link}", { place: place.name, link: link ?? "" });
        if (navigator.share) {
            try { await navigator.share({ text }); } catch { /* closed it */ }
        } else {
            try { await navigator.clipboard.writeText(text); setNote(t("Copied. Paste it into a text or email.")); } catch { prompt(t("Copy this:"), text); }
        }
    }

    return (
        <Sheet title={t("Hand over {name}", { name: place.name })} onClose={onClose}>
            <p className="muted small">
                {t(book
                    ? "Set this recipe book up for someone else, like the owner of the bar? Send them a hand-over link. When they open it and sign up, they become the owner of {place}, and you stay on as a manager. Invoice copies go to them from then on."
                    : "Set this location up for someone else, like the owner of the bar? Send them a hand-over link. When they open it and sign up, they become the owner of {place}, and you stay on as a manager. Invoice copies go to them from then on.", { place: place.name })}
            </p>
            {link ? (
                <>
                    <p className="handover-link small">{link}</p>
                    <div className="button-row">
                        <button onClick={() => void send()}>{t("Text or email it")}</button>
                        <button className="link-button" onClick={() => void make()} disabled={busy}>{t("New link")}</button>
                    </div>
                    <p className="muted small">{t("Works once, for 7 days. A new link turns this one off.")}</p>
                </>
            ) : (
                <button onClick={() => void make()} disabled={busy}>{t(busy ? "Making a link…" : "Make a hand-over link")}</button>
            )}
            {note && <p className="muted small" role="status">{note}</p>}
        </Sheet>
    );
}


// ===== Leave =====
function LeaveSheet({ place, onClose }: { place: PlaceInfo; onClose: () => void }) {
    const session = useSession();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function leave() {
        setBusy(true);
        setError("");
        const failed = await leavePlace(place.id, session.userId, place.name);
        setBusy(false);
        if (failed) return setError(plainError(failed));
        navigate("/account");      // the notice says "You left ..." (cloud/placeLife.ts)
    }

    return (
        <Sheet title={t("Leave {name}?", { name: place.name })} onClose={onClose}>
            <p>{t("You'll lose access to its recipes, specs and everything else, on every device.") + " " + t(place.role === "owner" ? "Another owner can invite you back." : "The owner can invite you back.")}</p>
            <p className="muted small">{t("Recipes you added stay with {place}. Your own versions in My recipes stay yours.", { place: place.name })}</p>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="button-row">
                <button className="danger solid" disabled={busy} onClick={() => void leave()}>{t(busy ? "Leaving…" : "Leave")}</button>
                <button className="secondary" onClick={onClose}>{t("Cancel")}</button>
            </div>
        </Sheet>
    );
}


// ===== Delete (owners): type the name, restorable for 30 days =====
function DeleteSheet({ place, people, onClose }: { place: PlaceInfo; people: number | null; onClose: () => void }) {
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
        if (typeof result === "string") return setError(plainError(result));
        navigate("/account");      // the notice says it's deleted, and how to undo it (cloud/placeLife.ts)
    }

    return (
        <Sheet title={t("Delete {name}?", { name: place.name })} onClose={onClose}>
            <p className="warn-box small">
                <strong>{t("Everything in {place} goes", { place: place.name })}</strong>{t(": recipes, specs, products, counts, invoices and its connections.")}
                {others > 0 && " " + t(others === 1 ? "The 1 other person in it loses access right away." : "The {n} other people in it lose access right away.", { n: others })}
            </p>
            <p className="muted small">{t("Changed your mind? You'll have 30 days to restore it, from the email we send you or from Settings. After that it's gone for good.")}</p>
            <p className="muted small">{t("On Agave Pro? You won't be charged again. If you restore it before your paid time is up, Pro comes back on.")}</p>
            <label className="form-field">
                <span><BoldName text={t("Type {name} to confirm")} name={place.name} /></span>
                <input value={typed} autoComplete="off" autoCapitalize="off" onChange={(e) => setTyped(e.target.value)} />
            </label>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="button-row">
                <button className="danger solid" disabled={!matches || busy} onClick={() => void confirmDelete()}>{busy ? t("Deleting…") : t("Delete {name}", { name: place.name })}</button>
                <button className="secondary" onClick={onClose}>{t("Cancel")}</button>
            </div>
        </Sheet>
    );
}
