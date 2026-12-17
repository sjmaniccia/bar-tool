// ===== Home.tsx =====
// The first screen: hello, four big tiles, and at most ONE line under them. Nothing else goes here:
// anything with details has its own page, and a tile that leads to it.
//
//     Hi Dana!
//     The Copper Still
//     ┌ Tonight ─────┐ ┌ Recipes ─────┐     Tonight is green; My recipes has no green tile
//     │ 1 note       │ │ 12 recipes   │     each says one thing: what's new there, or what it's for
//     └──────────────┘ └──────────────┘
//     ┌ Training ────┐ ┌ Stock ───────┐
//     │ Practice 4   │ │ 1 invoice    │     orange = it's waiting on someone
//     └──────────────┘ └──────────────┘
//     ( Invite your team               › )  the one line: the most important thing waiting (useNextLine)
//
//     MANAGERS, GMs, OWNERS   Tonight, Recipes, Training, Stock
//     STAFF                   Tonight, Recipes, Training, My recipes
//     MY RECIPES              Recipes, Menus, Scan, New recipe
//
// Notes, 86s and changed specs also come up on the strip above the tabs (components/Notices.tsx).
// When a setup step gets done, the next time Home opens it celebrates (a chime and a pop-up).

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { findOnMap, mapPicture } from "../cloud/maps";
import { openMyRecipes, stillOpen, useSession } from "../cloud/session";
import { cloudEnabled } from "../cloud/client";
import { startNewRecipe } from "../cloud/newRecipe";
import { usePlan } from "../cloud/plan";
import { nameOf } from "../cloud/team";
import BoldIcon, { type BoldName } from "../components/BoldIcon";
import { studyCards } from "../components/TrainingParts";
import { useSetupSteps, type Setup } from "../components/useSetupSteps";
import { stillExample } from "../data/examples";
import { stockLine } from "../data/glance";
import { placeDetails, setPlaceDetails, useRecipesOnly } from "../data/place";
import { daysUntil } from "../data/plans";
import { practiceQueue } from "../data/practice";
import { lastDoneCount, LATER_NAMES, saveDoneCount, STEP_NAMES } from "../data/setup";
import { eightySixed, todaysNotes } from "../data/tonight";
import type { Database } from "../data/types";
import { visibleMenus, visibleRecipes } from "../data/visibility";
import { celebrate, toast } from "../feedback";
import { t } from "../language";

export default function Home() {
    const recipesOnly = useRecipesOnly();
    const staff = useSession().place?.role === "staff";
    if (recipesOnly) return <BookHome />;
    return staff ? <StaffHome /> : <BusinessHome />;
}


// ===== The three Homes =====

function StaffHome() {
    const session = useSession();
    const db = useDb();
    return (
        <HomePage>
            <TonightTile db={db} />
            <RecipesTile db={db} staff />
            <TrainingTile db={db} staff />
            {session.mode === "ready" && (
                <button className="home-tile mine-tile" onClick={() => void openMyRecipes()}>
                    <strong className="handwritten">{t("My recipes")}</strong>
                    <span>{t("Just yours, wherever you work")}</span>
                </button>
            )}
        </HomePage>
    );
}

function BusinessHome() {
    const db = useDb();
    const setup = useSetupSteps();
    useCelebration(setup);
    const stock = stockLine(db);
    return (
        <HomePage line={useNextLine(setup)}>
            <TonightTile db={db} />
            <RecipesTile db={db} />
            <TrainingTile db={db} />
            <HomeTile to="/hub/stock" icon="stock" label={t("Stock")} sub={stock.text} warn={stock.warn} />
        </HomePage>
    );
}

// My recipes, or an old shared recipe book
function BookHome() {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const menus = visibleMenus(db, false).length;
    const alone = session.mode === "ready" && session.places.every((p) => p.personal);
    // In no location yet: both ways into one are behind this line
    const line = session.mode === "ready" && session.name === "" ? { to: "/account/profile", title: t("Add your name"), sub: t("It goes on the recipes you add.") }
        : alone ? { to: "/places/new", title: t("Join or start a location"), sub: t("Work at a bar, restaurant or brewery?") } : null;
    return (
        <HomePage line={line}>
            <RecipesTile db={db} />
            <HomeTile to="/menus" icon="menus" label={t("Menus")} sub={menus === 0 ? t("Group your recipes") : t(menus === 1 ? "{n} menu" : "{n} menus", { n: menus })} />
            {cloudEnabled && <HomeTile to="/recipes/scan" icon="scan" label={t("Scan")} sub={t("From a photo")} />}
            <HomeTile onClick={() => navigate(startNewRecipe())} icon="add" label={t("New recipe")} sub={t("Type one in")} />
        </HomePage>
    );
}


// ===== The page and its tiles =====

interface Line { to: string; title: string; sub: string; warn?: boolean; onClick?: () => void }

function HomePage({ line = null, children }: { line?: Line | null; children: React.ReactNode }) {
    const session = useSession();
    const personal = session.place?.personal === true;
    const { lat, lng } = useSpot();
    return (
        <div className="page home">
            <div className="home-hello">
                <h1>{hello(session.profile.nickname || session.name, session.email)}</h1>
                {session.place && (
                    <p className="muted home-where">
                        {personal ? t("My recipes") : session.place.name}
                        {lat !== null && lng !== null && <HomePin key={lat + "," + lng} lat={lat} lng={lng} />}
                    </p>
                )}
            </div>
            {/* Google has to be credited wherever its map is: its own logo, faint like the map */}
            {lat !== null && lng !== null && <span className="home-credit" role="img" aria-label={MAP_CREDIT} translate="no" />}
            <nav className="home-tiles" aria-label={t("Shortcuts")}>{children}</nav>
            {line && (
                <Link to={line.to} onClick={line.onClick} className={"home-line" + (line.warn ? " warn" : "")}>
                    <span>
                        <strong>{line.title}</strong>
                        <span>{line.sub}</span>
                    </span>
                    <span className="chevron" aria-hidden="true">›</span>
                </Link>
            )}
        </div>
    );
}

// A pin right after the location's name, with the streets around it faint behind the top of the page.
//     The map hangs off the pin and is centered on it, so the pin is always on the real spot,
//     however long the name is. No map (no signal) -> no pin either.
function HomePin({ lat, lng }: { lat: number; lng: number }) {
    const [loaded, setLoaded] = useState(false);
    return (
        <span className={"home-pin" + (loaded ? " loaded" : "")} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" fillRule="evenodd" d="M12 23s-8-7.2-8-13.2a8 8 0 0 1 16 0C20 15.8 12 23 12 23z M12 6.6a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" /></svg>
            <span className="home-map"><img src={mapPicture(lat, lng, 640, 440)} alt="" onLoad={() => setLoaded(true)} /></span>
        </span>
    );
}

// Where the location is on the map
//     IF it has an address that was never found (Google didn't answer when it was saved)
//         -> a manager's phone looks it up, once each time the app opens
const MAP_CREDIT = "Google Maps";     // what screen readers say for the logo: a name, the same in every language
const lookedUp = new Set<string>();
function useSpot() {
    const details = placeDetails(useDb());
    const place = useSession().place;
    const { address, lat, lng } = details;
    const placeId = place?.id ?? null;
    const lookUp = lat === null && address !== "" && placeId !== null && place?.role !== "staff";
    useEffect(() => {
        if (!lookUp || lookedUp.has(placeId + address)) return;
        lookedUp.add(placeId + address);
        void findOnMap(address).then(async (spot) => {
            if (spot === null || !(await stillOpen(placeId))) return;
            const now = placeDetails();
            if (now.address === address && now.lat === null) setPlaceDetails({ ...now, ...spot });
        });
    }, [lookUp, placeId, address]);
    return { lat, lng };
}

function HomeTile({ to, icon, label, sub, main = false, warn = false, onClick }: {
    to?: string; icon: BoldName; label: string; sub: string; main?: boolean; warn?: boolean; onClick?: () => void;
}) {
    const look = "home-tile" + (main ? " main" : "") + (warn ? " warn" : "");
    const inside = (
        <>
            <BoldIcon name={icon} size={30} />
            <strong>{label}</strong>
            <span>{sub}</span>
        </>
    );
    return onClick
        ? <button className={look} onClick={onClick}>{inside}</button>
        : <Link to={to ?? "/"} className={look}>{inside}</Link>;
}

function TonightTile({ db }: { db: Database }) {
    return <HomeTile main to="/tonight" icon="tonight" label={t("Tonight")} sub={tonightSub(db)} />;
}

// How many are theirs (the examples don't count, unless that's all there is)
function RecipesTile({ db, staff = false }: { db: Database; staff?: boolean }) {
    const all = visibleRecipes(db, staff);
    const own = all.filter((r) => !stillExample(r)).length;
    const n = own > 0 ? own : all.length;
    return <HomeTile to="/hub/recipes" icon="recipes" label={t("Recipes")} sub={n === 0 ? t("None yet") : t(n === 1 ? "{n} recipe" : "{n} recipes", { n })} />;
}

// Staff: how many drinks are due today. Managers: what it's for
function TrainingTile({ db, staff = false }: { db: Database; staff?: boolean }) {
    const due = staff ? practiceQueue(studyCards(db, null, true)).length : 0;
    const sub = due > 0 ? t(due === 1 ? "Practice {n} drink" : "Practice {n} drinks", { n: due }) : t("Flashcards and quizzes");
    return <HomeTile to="/training" icon="training" label={t("Training")} sub={sub} />;
}

// "2 pre-shift notes · Gimlet 86'd", or "All quiet"
function tonightSub(db: Database): string {
    const notes = todaysNotes(db).length;
    const out = eightySixed(db);
    const outText = out.length === 0 ? "" : out.length <= 2 ? t("{what} 86'd", { what: out.map((e) => e.name).join(" " + t("and") + " ") }) : t("{n} things 86'd", { n: out.length });
    const parts = [notes > 0 ? t(notes === 1 ? "{n} pre-shift note" : "{n} pre-shift notes", { n: notes }) : "", outText].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : t("All quiet");
}

// "Hi Spencer!" from "Spencer Maniccia", or from the email if there's no name yet
function hello(name: string, email: string): string {
    const full = name.trim() || nameOf({ name: "", email });
    const first = full.split(/\s+/)[0];
    return first ? t("Hi {name}!", { name: first }) : t("Hi there!");
}


// ===== The one line under the tiles =====
// Only the most important thing, or nothing:
//     IF a payment didn't go through (owner) -> that
//     ELSE IF there's a setup step to do     -> the step (pages/Setup.tsx)
//     ELSE IF the Pro trial ends in a week, or just ended (owner) -> that
function useNextLine(setup: Setup): Line | null {
    const plan = usePlan();
    const session = useSession();
    const owner = session.place?.role === "owner";
    const left = daysUntil(plan.trialEndsAt);
    const endedKey = "agave.trialEndedSeen." + (session.place?.id ?? "local");

    if (owner && plan.status === "past_due") {
        return { to: "/upgrade", title: t("Your last payment didn't go through"), sub: t("Update card"), warn: true };
    }
    if (setup.step !== null) {
        return { to: "/setup", title: t(LATER_NAMES[setup.step.id]), sub: t("Next step · {n} of {total} done", { n: setup.doneCount, total: setup.steps.length }) };
    }
    if (owner && plan.status === "trialing" && plan.isPro && left <= 7) {
        return { to: "/upgrade", title: t(left === 1 ? "Your Pro trial ends in {n} day" : "Your Pro trial ends in {n} days", { n: left }), sub: t("Keep Pro") };
    }
    // Said once: it's gone after they've looked
    if (owner && plan.status === "trialing" && !plan.isPro && !wasSeen(endedKey)) {
        return { to: "/upgrade", title: t("Your Pro trial ended"), sub: t("Everything you made is still here."), onClick: () => markSeen(endedKey) };
    }
    return null;
}

function wasSeen(key: string): boolean {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
}
function markSeen(key: string) {
    try { localStorage.setItem(key, "1"); } catch { /* private mode: it shows again */ }
}

// A step got done since this device last looked: celebrate it
function useCelebration({ ready, steps, doneCount }: Setup) {
    const placeId = useSession().place?.id ?? "local";
    useEffect(() => {
        if (!ready) return;
        const before = lastDoneCount(placeId);
        saveDoneCount(placeId, doneCount);
        if (before === null || doneCount <= before) return;
        const justDone = STEP_NAMES[steps.filter((s) => s.done).map((s) => s.id).slice(-1)[0] ?? "recipes"];
        const all = doneCount === steps.length;
        celebrate("big");
        toast(all ? t("All set up") : t("Step done: {step}", { step: t(justDone) }),
            { sub: all ? t("Agave is ready to work for you.") : t("{n} of {total} steps", { n: doneCount, total: steps.length }) });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doneCount, ready]);
}
