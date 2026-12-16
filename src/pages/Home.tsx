// ===== Home.tsx =====
// The first screen. It grows with the location:
//
//     TOP          the Tonight box: tonight in a line, this week across it (today green, dots on
//                  days with something on); one tap to Tonight
//     MANAGERS     "Before open": the count, orders to send, prep, invoices (only what's waiting)
//     OWNERS, GMs  "Needs you": invoices, the count, orders, invites nobody took
//     NOT SET UP   one next step at a time (data/setup.ts), each saying what you get before
//                  asking for the work, with a "Later" so nobody gets stuck:
//                      1 get your recipes in      2 get your team on them
//                      3 what each recipe costs   4 which recipes make money   5 count once
//     No recipes here: they're a tap away on Recipes (the Home stays short).
//
// When a step gets done, the next time Home opens it celebrates (a chime and a pop-up).
//
// STAFF get their own Home: the Tonight box, the recipes they open most (data/opened.ts),
// then Prep, Menus and My recipes. No costs, no counts.
//
// A "Just recipes" place (data/place.ts) gets a simpler Home:
//     no recipes yet   "Let's get your family's recipes in": scan or type one
//     after that       the recipes, front and center (inviting family is the top bar's button)
//     no steps, costs or "Today"
//     My recipes, and in no location yet: "Join a location" and "Start a location", on top
//     while it's empty, under the recipes after that

import { startNewRecipe } from "../cloud/newRecipe";
import { openBilling, usePlan } from "../cloud/plan";
import { daysUntil } from "../data/plans";
import { placeBrand } from "../data/brand";
import SetupTip from "../components/SetupTip";
import { t } from "../language";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { openMyRecipes, useSession } from "../cloud/session";
import { StartChoices } from "./AuthScreens";
import HeaderBox, { HeaderWeek } from "../components/HeaderBox";
import { PAGE_ICONS } from "../components/Layout";
import { useTeam } from "../components/useTeam";
import { canRun } from "../cloud/roles";
import { invoicesWaiting, lastClosedCount, openCount, ordersToSend, prepLeft, weekDays } from "../data/glance";
import { mostOpened } from "../data/opened";
import { staffCanSee } from "../data/visibility";
import { ownRecipes } from "../data/examples";
import { cloudEnabled } from "../cloud/client";
import { listMembers, nameOf, setMyName } from "../cloud/team";
import { summarize } from "../data/costing";
import { atLeast, formatPercent } from "../data/utils";
import {
    bringBack, lastDoneCount, nextStep, putOff, saveDoneCount, setupSteps, useSetupPrefs,
    type StepId
} from "../data/setup";
import { celebrate, toast } from "../feedback";
import InviteCard from "../components/InviteCard";
import type { Database, Recipe } from "../data/types";
import { placeAddress, useRecipesOnly } from "../data/place";
import { mapPicture, mapsEnabled } from "../cloud/maps";
import { reloadNames } from "../cloud/names";
import { businessDay, eightySixed, todaysNotes } from "../data/tonight";
import { TYPE_TINTS } from "../data/tints";
import { SCAN_ICON } from "../components/LineIcon";

const STEP_NAMES: Record<StepId, string> = {
    recipes: "Recipes in",
    team: "Team on the recipes",
    costs: "Costs on your recipes",
    sales: "Sales coming in",
    count: "First count done"
};

const LATER_NAMES: Record<StepId, string> = {
    recipes: "Add recipes",
    team: "Invite your team",
    costs: "Find out what recipes cost",
    sales: "Connect your register",
    count: "Count once"
};

export default function Home() {
    const recipesOnly = useRecipesOnly();
    const staff = useSession().place?.role === "staff";
    if (recipesOnly) return <FamilyHome />;
    return staff ? <StaffHome /> : <BusinessHome />;
}

// ===== Staff =====

// Hello, the location, then big buttons. Everything that's news (notes, 86s, reminders)
// is on the strip above the tabs (components/Notices.tsx); tonight's detail is on /tonight.

const TILE = {
    tonight: "M12 3a6 6 0 1 0 9 9a8 8 0 1 1-9-9z",
    prep: "M9 4h6v3H9z M6 6h12v15H6z M9 12l2 2 4-4 M9 18h6",
    menus: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4",
    mine: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
    team: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M16 5a3 3 0 0 1 0 6 M18 14c2 .6 3 2.6 3 5",
    recipes: "M5 4h14l-7 8z M12 12v7 M8 20h8",
    products: "M9 3h6v4l2 3v11H7V10l2-3z M7 14h10",
    orders: "M2 7h11v9H2z M13 10h4l3 3v3h-7 M6 19a1.5 1.5 0 1 0 0-.01 M17 19a1.5 1.5 0 1 0 0-.01"
};

function HomeTile({ to, icon, label, sub, onClick }: { to?: string; icon: string; label: string; sub?: string; onClick?: () => void }) {
    const inside = (
        <>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {icon.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
            </svg>
            <strong>{label}</strong>
            {sub && <span>{sub}</span>}
        </>
    );
    return onClick
        ? <button className="home-tile" onClick={onClick}>{inside}</button>
        : <Link to={to ?? "/"} className="home-tile">{inside}</Link>;
}

// "2 pre-shift notes · Gimlet 86'd", or "All quiet"
function tonightSub(db: Database): string {
    const notes = todaysNotes(db).length;
    const out = eightySixed(db);
    const outText = out.length === 0 ? "" : out.length <= 2 ? t("{what} 86'd", { what: out.map((e) => e.name).join(" " + t("and") + " ") }) : t("{n} things 86'd", { n: out.length });
    const parts = [notes > 0 ? t(notes === 1 ? "{n} pre-shift note" : "{n} pre-shift notes", { n: notes }) : "", outText].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : t("All quiet");
}

// The Tonight box at the top of Home: tonight in a line, this week across it. One tap to Tonight.
function TonightBox() {
    const db = useDb();
    return (
        <HeaderBox title={t("Tonight")} to="/tonight" lines={[{ text: tonightSub(db) }]}
            week={<HeaderWeek days={weekDays(db, businessDay(), todaysNotes(db).length)} />} />
    );
}

// The recipes this person opens most (data/opened.ts), as chips; until there are a few,
// the ones on the menu
function OpenedMost({ staff }: { staff: boolean }) {
    const db = useDb();
    const placeId = useSession().place?.id ?? "local";
    const usable = (r: Recipe | undefined): r is Recipe => r !== undefined && !r.archived && (!staff || staffCanSee(r));
    const opened = mostOpened(placeId).map((id) => db.recipes.find((r) => r.id === id)).filter(usable);
    const onMenu = new Set(db.menuItems.map((m) => m.recipeId));
    const shown = opened.length >= 2 ? opened
        : db.recipes.filter((r) => usable(r) && r.type !== "Prep" && onMenu.has(r.id)).slice(0, 4);
    if (shown.length === 0) return null;
    return (
        <section className="home-chips" aria-label={opened.length >= 2 ? t("Opened most") : t("On the menu")}>
            <span className="section-label">{opened.length >= 2 ? t("Opened most") : t("On the menu")}</span>
            <div className="spec-chips">
                {shown.map((r) => <Link key={r.id} to={"/recipes/" + r.id} className="spec-chip">{r.name}</Link>)}
            </div>
        </section>
    );
}

function StaffHome() {
    const session = useSession();
    const db = useDb();
    const prep = prepLeft(db, true);
    return (
        <div className="page home clean-home">
            <TonightBox />
            <OpenedMost staff />
            <nav className="home-tiles" aria-label={t("Shortcuts")}>
                {prep.total > 0 && <HomeTile to="/prep" icon={TILE.prep} label={t("Prep")} sub={prep.left > 0 ? t("{n} to make", { n: prep.left }) : t("All made")} />}
                <HomeTile to="/menus" icon={TILE.menus} label={t("Menus")} sub={t("What we pour")} />
                {session.mode === "ready" && (
                    <button className="home-tile mine-tile" onClick={() => void openMyRecipes()}>
                        <span className="handwritten">{t("My recipes")}</span>
                        <span>{t("Just yours, wherever you work")}</span>
                    </button>
                )}
            </nav>
        </div>
    );
}

// ===== What needs doing =====
// Managers: "Before open" (the count, orders to send, prep, invoices).
// Owners and the GM: "Needs you" (invoices, the count, orders, invites nobody took).
// Only what's actually waiting: nothing here means nothing needs anyone.

interface Row { to: string; icon: string; title: string; sub: string; warn?: boolean }

function daysSince(day: string, today = businessDay()): number {
    return Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
}

function needsRows(db: Database, owner: boolean, waiting: number | null): Row[] {
    const rows: Row[] = [];
    const open = openCount(db);
    const last = lastClosedCount(db);
    const count: Row | null = open
        ? { to: "/inventory/" + open.id, icon: PAGE_ICONS["/inventory"], title: t("Finish the count"), sub: t("Pick up where you left off"), warn: true }
        : last && daysSince(last.countedAt) >= 7
            ? { to: "/inventory", icon: PAGE_ICONS["/inventory"], title: t("A count is due"), sub: t("Last one was {n} days ago", { n: daysSince(last.countedAt) }) }
            : null;
    const orders = ordersToSend(db);
    const order: Row | null = orders.orders.length === 0 ? null : {
        to: orders.orders.length === 1 ? "/orders/" + orders.orders[0].id : "/orders", icon: PAGE_ICONS["/orders"],
        title: orders.orders.length === 1 ? (orders.vendors[0] ? t("{vendor} order is ready", { vendor: orders.vendors[0] }) : t("An order is ready")) : t("{n} orders are ready", { n: orders.orders.length }),
        sub: t("Send it when you're ready")
    };
    const inv = invoicesWaiting(db);
    const invoices: Row | null = inv.invoices.length === 0 ? null : {
        to: "/invoices", icon: PAGE_ICONS["/invoices"], warn: true,
        title: t(inv.invoices.length === 1 ? "{n} invoice to approve" : "{n} invoices to approve", { n: inv.invoices.length }),
        sub: inv.vendors.slice(0, 3).join(", ") || t("Check the prices, then approve")
    };
    const prep = prepLeft(db);
    const prepRow: Row | null = prep.total === 0 ? null : {
        to: "/prep", icon: PAGE_ICONS["/prep"],
        title: prep.left === 0 ? t("Prep is done") : t("Prep: {n} of {total} done", { n: prep.total - prep.left, total: prep.total }),
        sub: prep.left === 0 ? t("Everything's made") : prep.next.join(", ") + (prep.left > prep.next.length ? "…" : "")
    };
    const invites: Row | null = waiting && waiting > 0 ? {
        to: "/team", icon: TILE.team,
        title: t(waiting === 1 ? "{n} person hasn't joined" : "{n} people haven't joined", { n: waiting }),
        sub: t("Send their invite again")
    } : null;
    if (owner) rows.push(...[invoices, count, order, invites].filter((r): r is Row => r !== null));
    else rows.push(...[count, order, prepRow, invoices].filter((r): r is Row => r !== null));
    return rows;
}

function NeedsList({ label, rows }: { label: string; rows: Row[] }) {
    if (rows.length === 0) return null;
    return (
        <section className="needs-list" aria-label={label}>
            <span className="section-label">{label}</span>
            {rows.map((r) => (
                <Link key={r.title} to={r.to} className={"needs-row" + (r.warn ? " warn" : "")}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={r.icon} /></svg>
                    <span>
                        <strong>{r.title}</strong>
                        <span>{r.sub}</span>
                    </span>
                </Link>
            ))}
        </section>
    );
}

// ===== Just recipes =====

function FamilyHome() {
    const db = useDb();
    const session = useSession();
    const personal = session.place?.personal === true;
    const navigate = useNavigate();
    const newRecipe = () => navigate(startNewRecipe());
    const alone = personal && session.mode === "ready" && session.places.every((p) => p.personal);

    if (db.recipes.length === 0) {
        return (
            <div className="page home">
                {session.mode === "ready" && session.name === "" && <AskMyName />}
                {alone && <GetALocation />}
                <RecipesStep onNew={newRecipe} big book={personal ? "mine" : "shared"} />
            </div>
        );
    }
    return (
        <div className="page home">
            {session.mode === "ready" && session.name === "" && <AskMyName />}
            {/* Hello, a tip, the recipe book, then its recipes; adding more is the + button */}
            <h1 className="hello">{hello(session.profile.nickname || session.name, session.email)}</h1>
            <TipCard placeId={session.place?.id ?? "local"} tips={personal ? MINE_TIPS : BOOK_TIPS} />
            <PlaceCard name={personal ? t("My recipes") : session.place?.name ?? t("Your recipes")} role={session.place?.role ?? "owner"} kind={personal ? t("Only you") : t("Recipe book")} />
            <SetupTip kind="book" />
            <div className="count-tiles">
                <CountTile label={t("Recipes")} n={db.recipes.length} to="/recipes" />
                <CountTile label={t("Menus")} n={db.menus.length} to="/menus" />
            </div>
            <RecipeStrip db={db} noCosts all />
            {alone && <GetALocation />}
        </div>
    );
}

// In no location yet: both ways into one, each straight to its own screen
function GetALocation() {
    const navigate = useNavigate();
    return (
        <section className="get-location">
            <h2 className="step-title">{t("Work at a bar, restaurant or brewery?")}</h2>
            <StartChoices withMine={false} onPick={(choice) => navigate("/places/new?step=" + choice)} />
            {/* Not theirs to set up? One to send to whoever runs the place */}
            <Link to="/pitch" className="small get-location-ask">{t("Want Agave at work?")} {t("Send your manager an invite.")}</Link>
        </section>
    );
}

// Joined a recipe book without a name (an account from before names were asked)
function AskMyName() {
    const [name, setName] = useState("");
    const [error, setError] = useState("");
    async function save(event: React.FormEvent) {
        event.preventDefault();
        if (name.trim() === "") return;
        const problem = await setMyName(name);
        if (problem) setError(problem);
        else reloadNames();
    }
    return (
        <section className="card step-card">
            <h2 className="step-title">{t("What should everyone call you?")}</h2>
            <p className="step-body">{t("It goes on the recipes you add.")}</p>
            <form className="button-row" onSubmit={save}>
                <input value={name} maxLength={60} placeholder={t("Mom, Sarah, Uncle Joe")} aria-label={t("Your name")} onChange={(e) => setName(e.target.value)} />
                <button type="submit" disabled={name.trim() === ""}>{t("Save")}</button>
            </form>
            {error && <p className="error">{error}</p>}
        </section>
    );
}

// ===== Bars, restaurants, breweries =====

function BusinessHome() {
    const db = useDb();
    const session = useSession();
    const navigate = useNavigate();
    const placeId = session.place?.id ?? "local";
    const prefs = useSetupPrefs(placeId);
    const owner = canRun(session.place);          // owner or GM: "Needs you"
    const location = useLocation();
    const team = useTeam(session.place?.id ?? null, session.mode === "ready", location.pathname);

    // How many people are on the team (accounts only); undefined while loading
    const [teamSize, setTeamSize] = useState<number | null | undefined>(session.mode === "ready" ? undefined : null);
    useEffect(() => {
        if (session.mode !== "ready" || !session.place) {
            setTeamSize(null);
            return;
        }
        let current = true;
        listMembers(session.place.id).then((m) => { if (current) setTeamSize(m.length); }).catch(() => { if (current) setTeamSize(1); });
        return () => { current = false; };
    }, [session.mode, session.place]);

    const mine = ownRecipes(db).length;           // the examples aren't theirs, so they aren't counted
    const steps = setupSteps(db, teamSize === undefined ? null : teamSize);
    const doneCount = steps.filter((s) => s.done).length;
    const step = teamSize === undefined ? null : nextStep(steps, prefs.later);
    const putOffSteps = steps.filter((s) => !s.done && prefs.later.includes(s.id));

    // A step got done since this device last looked: celebrate it
    useEffect(() => {
        if (teamSize === undefined) return;
        const before = lastDoneCount(placeId);
        saveDoneCount(placeId, doneCount);
        if (before === null || doneCount <= before) return;
        const justDone = STEP_NAMES[steps.filter((s) => s.done).map((s) => s.id).slice(-1)[0] ?? "recipes"];
        celebrate("big");
        toast(doneCount === steps.length ? t("All set up") : t("Step done: {step}", { step: t(justDone) }),
            { sub: doneCount === steps.length ? t("Agave is ready to work for you.") : t("{n} of {total} steps", { n: doneCount, total: steps.length }) });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doneCount, teamSize]);

    function later(id: StepId) {
        putOff(placeId, id);
        toast(t("Saved for later"), { sub: t("It's at the bottom of Home when you want it."), tone: "info" });
    }

    // Day one, nothing in yet: just the first step, big
    if (db.recipes.length === 0 && step?.id === "recipes") {
        return (
            <div className="page home">
                <SetupDots steps={steps} now={step?.id ?? null} />
                <RecipesStep onNew={() => navigate(startNewRecipe())} big />
            </div>
        );
    }

    return (
        <div className="page home">
            {/* Tonight and this week, then only what's waiting on someone. Notes, 86s, price changes and
                reminders are also on the notices strip above the tabs (components/Notices.tsx) */}
            <TonightBox />
            <PlanNote placeId={placeId} />
            <NeedsList label={owner ? t("Needs you") : t("Before open")} rows={needsRows(db, owner, team.waiting)} />

            {step?.id === "recipes" && <StepCard minutes={t("1 min a page")} onLater={() => later("recipes")}><RecipesStep onNew={() => navigate(startNewRecipe())} /></StepCard>}
            {step?.id === "team" && (
                <StepCard minutes={t("1 minute")} onLater={() => later("team")}>
                    <h2 className="step-title">{mine === 0 ? t("Invite your team") : t(mine === 1 ? "Get your {n} recipe on everyone's phone" : "Get your {n} recipes on everyone's phone", { n: mine })}</h2>
                    <p className="step-body">{t("Specs, prep and quizzes on their phones. Never your costs.")}</p>
                    <InviteCard compact />
                </StepCard>
            )}
            {step?.id === "costs" && <CostsStep db={db} onLater={() => later("costs")} />}
            {step?.id === "sales" && (
                <StepCard minutes={t("2 minutes")} onLater={() => later("sales")}>
                    <h2 className="step-title">{t("Which recipes make you the most money?")}</h2>
                    <p className="step-body">{t("Connect your register to see what each drink really makes you.")}</p>
                    <div className="step-actions two">
                        <Link className="button" to="/sales">{t("Connect Toast or Square")}</Link>
                        <Link className="button secondary-link" to="/sales">{t("Upload a sales report")}</Link>
                    </div>
                </StepCard>
            )}
            {step?.id === "count" && (
                <StepCard minutes={t("about 30 minutes, once")} onLater={() => later("count")}>
                    <h2 className="step-title">{t("Know what's on the shelf")}</h2>
                    <p className="step-body">{t("Walk your shelves with your phone. Agave adds it up.")}</p>
                    <div className="step-actions"><Link className="button" to="/inventory">{t("Start a count")}</Link></div>
                </StepCard>
            )}

            {/* Only when something needs doing: no "all caught up" filler */}

            {putOffSteps.length > 0 && (
                <section className="card home-later">
                    <h2>{t("Set up later")}</h2>
                    <ul className="plain-list">
                        {putOffSteps.map((s) => (
                            <li key={s.id}>
                                <span>{t(LATER_NAMES[s.id])}</span>
                                <button className="link-button" onClick={() => bringBack(placeId, s.id)}>{t("Do it now")}</button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}


// ===== Steps =====

function SetupDots({ steps, now }: { steps: { id: StepId; done: boolean }[]; now: StepId | null }) {
    return (
        <div className="setup-dots" role="img" aria-label={t("{n} of {total} setup steps done", { n: steps.filter((s) => s.done).length, total: steps.length })}>
            {steps.map((s) => <span key={s.id} className={s.done ? "done" : s.id === now ? "now" : ""} />)}
        </div>
    );
}

function StepCard({ minutes, onLater, children }: { minutes: string; onLater: () => void; children: ReactNode }) {
    return (
        <section className="card step-card">
            <div className="step-kicker">{t("Next step · {time}", { time: minutes })}</div>
            {children}
            <button className="link-button step-later" onClick={onLater}>{t("Later")}</button>
        </section>
    );
}

// Getting the first recipes in
//     a location     everything builds from recipes: scan the book, the classics, or type one
//     "mine"      My recipes: someone's own specs, the ones they'd take to the next job
//     "shared"    an old shared recipe book
function RecipesStep({ onNew, big = false, book }: { onNew: () => void; big?: boolean; book?: "mine" | "shared" }) {
    const title = book === "mine" ? t("Your recipes, wherever you work.") : t("Let's get your recipes in.");
    const body = book === "mine"
        ? t("Only you see them, and they stay yours when you change jobs.")
        : book === "shared"
            ? t("Notebooks, spec sheets, prep cards, all in one place.")
            : t("Everything builds from them. Start with what you have.");
    return (
        <div className={"recipes-step" + (big ? " big" : "")}>
            {big ? <h1>{title}</h1> : <h2 className="step-title">{t("Let's get your recipes in")}</h2>}
            <p className="step-body">{body}</p>
            <div className="start-ways">
                {cloudEnabled ? (
                    <Link to="/recipes/scan" className="start-way primary">
                        <span className="start-way-top">
                            <span className="start-way-icon"><Ic d={SCAN_ICON} /></span>
                            <span className="start-way-badge">{t("Fastest")}</span>
                        </span>
                        <strong>{book ? t("Scan your notebook") : t("Scan your recipe book")}</strong>
                        <span>{t("Photograph the pages. About a minute each.")}</span>
                    </Link>
                ) : null}
                {book !== "shared" && (
                    <Link to="/classics" className="start-way">
                        <span className="start-way-icon"><Ic d="M5 4h14l-7 8z M12 12v7 M8 20h8" /></span>
                        <span><strong>{t("Start from the classics")}</strong><span>{t("Pick the ones you make")}</span></span>
                    </Link>
                )}
                <button className="start-way" onClick={onNew}>
                    <span className="start-way-icon"><Ic d="M12 5v14 M5 12h14" /></span>
                    <span><strong>{t("Type one in")}</strong><span>{t("Start from scratch")}</span></span>
                </button>
            </div>
            {!book && <Link to="/data" className="small start-import">{t("Have a spreadsheet? Import it")}</Link>}
        </div>
    );
}

// The ingredient used in the most recipes, to make the payoff concrete
function busiestIngredient(db: Database): { name: string; count: number } | null {
    const uses = new Map<string, Set<string>>();
    for (const line of db.recipeLines) {
        if (!line.ingredientId) continue;
        if (!uses.has(line.ingredientId)) uses.set(line.ingredientId, new Set());
        uses.get(line.ingredientId)!.add(line.recipeId);
    }
    let best: { name: string; count: number } | null = null;
    for (const [id, recipes] of uses) {
        const ingredient = db.ingredients.find((i) => i.id === id);
        if (ingredient && (best === null || recipes.size > best.count)) best = { name: ingredient.name, count: recipes.size };
    }
    return best;
}

function CostsStep({ db, onLater }: { db: Database; onLater: () => void }) {
    const busiest = busiestIngredient(db);
    return (
        <StepCard minutes={t("3 minutes")} onLater={onLater}>
            <h2 className="step-title">{t("Want to know what each recipe costs you?")}</h2>
            <p className="step-body">{t("Scan one invoice. Agave matches the prices to your recipes.")}</p>
            {busiest && (
                <div className="cost-preview" aria-hidden="true">
                    <span className="cost-preview-line">{busiest.name.toUpperCase()}<br />1 CS · $__.__</span>
                    <Ic d="M5 12h14 M13 6l6 6-6 6" />
                    <span className="cost-preview-match"><strong>{busiest.name}</strong><br />{t("in {n} of your recipes", { n: busiest.count })}</span>
                </div>
            )}
            <div className="step-actions">
                {cloudEnabled
                    ? <Link className="button" to="/invoices/scan">{t("Scan an invoice")}</Link>
                    : <Link className="button" to="/products">{t("Add your first product")}</Link>}
            </div>
            {cloudEnabled && <Link to="/products" className="small">{t("No invoice handy? Type one price")}</Link>}
        </StepCard>
    );
}



// ===== Recipes =====


//     noCosts -> no cost chips (Just recipes); all -> every recipe, A to Z, not just 6
function RecipeStrip({ db, noCosts = false, all = false }: { db: Database; noCosts?: boolean; all?: boolean }) {
    const shown = useMemo(() => {
        const menuIds = new Set(db.menuItems.map((m) => m.recipeId));
        // Menu recipes first, then the rest; preps last
        const sorted = db.recipes.filter((r) => !r.archived)
            .sort((a, b) => all ? a.name.localeCompare(b.name) : Number(b.type !== "Prep") - Number(a.type !== "Prep") || Number(menuIds.has(b.id)) - Number(menuIds.has(a.id)) || a.name.localeCompare(b.name));
        return all ? sorted : sorted.slice(0, 6);
    }, [db.recipes, db.menuItems, all]);
    if (db.recipes.length === 0) return null;
    return (
        <section className="home-recipes">
            <div className="home-recipes-head">
                <span className="section-label">{noCosts ? t("Recipes") : t("Your recipes")} · {db.recipes.length}</span>
                <Link to="/recipes">{t("See all")}</Link>
            </div>
            <div className="recipe-tiles">
                {shown.map((recipe) => {
                    let pct: number | null = null;
                    let priced = false;
                    let complete = true;
                    const s = noCosts ? null : summarize(recipe);
                    if (s !== null && !s.loops) {       // a recipe that loops has no cost
                        priced = s.ingredientCost > 0;
                        pct = s.ingredientRatio;
                        complete = s.complete;
                    }
                    const over = pct !== null && pct > (recipe.type === "Dish" || recipe.type === "Prep" ? 0.35 : 0.25);
                    return (
                        <Link key={recipe.id} to={"/recipes/" + recipe.id} className="recipe-tile">
                            <span className="recipe-tile-art" style={{ background: TYPE_TINTS[recipe.type] }}>
                                {recipe.photo ? <img src={recipe.photo} alt="" />
                                    : noCosts ? <span className="tile-initial" aria-hidden="true">{recipe.name.trim().charAt(0).toUpperCase()}</span> : null}
                            </span>
                            <strong>{recipe.name}</strong>
                            {noCosts ? null : !priced
                                ? <span className="cost-chip ghost" title={t("Costs show up once Agave has prices")}>$ ?</span>
                                : pct !== null
                                    ? <span className={"cost-chip" + (over ? " over" : "")}>{atLeast(pct, complete, formatPercent)}</span>
                                    : <span className="cost-chip plain">{atLeast(s!.ingredientCost, complete)}</span>}
                        </Link>
                    );
                })}
            </div>
        </section>
    );
}

function Ic({ d }: { d: string }) {
    return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}


// ===== Dashboard pieces =====

// "Hi Spencer!" from "Spencer Maniccia", or from the email if there's no name yet
function hello(name: string, email: string): string {
    const full = name.trim() || nameOf({ name: "", email });
    const first = full.split(/\s+/)[0];
    return first ? t("Hi {name}!", { name: first }) : t("Hi there!");
}

interface Tip { id: string; title: string; body: string; to: string; action: string }

// My recipes
const MINE_TIPS: Tip[] = [
    { id: "scan-cookbook", title: "Agave can read your notebook", body: "Take a photo of a handwritten spec or a printed recipe, and it types it in for you.", to: "/recipes/scan", action: "Scan recipes" },
    { id: "classics", title: "Start from the classics", body: "Add the ones you make, then change them to your spec.", to: "/classics", action: "See the classics" }
];

// An old shared recipe book
const BOOK_TIPS: Tip[] = [
    MINE_TIPS[0]
];

// One tip at a time; × hides it for good on this device and the next one shows
function TipCard({ placeId, tips }: { placeId: string; tips: Tip[] }) {
    const key = "agave.tipsSeen." + placeId;
    const [seen, setSeen] = useState<string[]>(() => {
        try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
    });
    const tip = tips.find((one) => !seen.includes(one.id));
    if (!tip) return null;
    function dismiss() {
        const next = [...seen, tip!.id];
        setSeen(next);
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
    }
    return (
        <section className="tip-card">
            <button className="tip-close" aria-label={t("Hide this tip")} onClick={dismiss}>×</button>
            <Ic d="M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
            <h2>{t(tip.title)}</h2>
            <p>{t(tip.body)}</p>
            <Link to={tip.to} className="tip-action">{t(tip.action)} →</Link>
        </section>
    );
}

const ROLE_NAMES: Record<string, string> = { owner: "Owner", manager: "Manager", staff: "Staff" };

// The place itself: its name, your role, what kind of location, where it is; tap to manage it
//     With an address found on the map: a faint, cream-colored map of the streets around it
//     fades in behind the card, with a small dot where the location is.
function PlaceCard({ name, role, kind, note }: { name: string; role: string; kind: string; note?: string }) {
    return <PlaceCardSmall name={name} role={role} kind={kind} note={note} />;
}

// Two lines: as typed, or split after the street ("123 Main St, Chattanooga, TN" -> street / the rest)
function addressLines(raw: string): string[] {
    const address = raw.replace(/,\s*(USA|United States)$/i, "");      // the country goes without saying
    const typed = address.split("\n").map((l) => l.trim()).filter(Boolean);
    return typed.length > 1 ? typed : address.includes(",")
        ? [address.slice(0, address.indexOf(",")).trim(), address.slice(address.indexOf(",") + 1).trim()]
        : typed;
}

// The smaller location card (the longer Home)
function PlaceCardSmall({ name, role, kind, note }: { name: string; role: string; kind: string; note?: string }) {
    const data = useDb();
    const where = placeAddress(data);
    const logo = placeBrand(data, usePlan().isPro).logo;
    const [mapLoaded, setMapLoaded] = useState(false);
    const hasMap = mapsEnabled && where.lat !== null && where.lng !== null;
    const lines = addressLines(where.address);
    const inside = (
        <>
            {hasMap && (
                <>
                    <span className={"place-map" + (mapLoaded ? " loaded" : "")} aria-hidden="true">
                        <img src={mapPicture(where.lat!, where.lng!, 640, 260)} alt="" loading="lazy" onLoad={() => setMapLoaded(true)} />
                    </span>
                    {mapLoaded && <span className="place-map-dot" aria-hidden="true" />}
                </>
            )}
            <span className="place-card-name">{logo && <img className="place-card-logo" src={logo} alt="" />}{name}</span>
            <span className="muted">{t(ROLE_NAMES[role] ?? role)} · {kind}</span>
            {where.address ? (
                <span className="place-card-address">
                    <Ic d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4" />
                    <span>{lines.map((l, i) => <span key={i}>{l}</span>)}</span>
                </span>
            ) : role === "owner" ? <span className="muted small place-card-note">{t("+ Add your address")}</span> : null}
            {note && <span className="muted small place-card-note">{note}</span>}
        </>
    );
    return <Link to="/account" className={"card place-card" + (hasMap ? " with-map" : "")}>{inside}</Link>;
}

// A big number with what it counts; tap to go there
// invite: the Team tile while it's just you says how to change that
function CountTile({ label, n, to, invite = false }: { label: string; n: number; to: string; invite?: boolean }) {
    return (
        <Link to={to} className="count-tile">
            <span>{label}</span>
            <strong>{n}</strong>
            {invite && <span className="tile-invite">{t("+ Invite")}</span>}
        </Link>
    );
}



// ===== Agave Pro on Home (owners only; quiet unless something needs them) =====
//     trial, more than a week left   nothing here (it's in Settings > Plan)
//     trial, a week or less          "Your Pro trial ends in 5 days"  Keep Pro
//     card didn't go through         "Your last payment didn't go through"  Update card
//     trial over, never paid         once: "Your Pro trial ended. Everything you made is still here."
function PlanNote({ placeId }: { placeId: string }) {
    const plan = usePlan();
    const session = useSession();
    const navigate = useNavigate();
    const key = "agave.trialEndedSeen." + placeId;
    const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
    if (session.place?.role !== "owner") return null;
    const left = daysUntil(plan.trialEndsAt);

    if (plan.status === "past_due") {
        return (
            <section className="card trial-card warn">
                <h2>{t("Your last payment didn't go through")}</h2>
                <p className="muted">{t("Update your card to keep Agave Pro. Stripe will try again in a few days.")}</p>
                <div className="button-row"><button onClick={() => void openBilling()}>{t("Update card")}</button></div>
            </section>
        );
    }
    if (plan.status === "trialing" && plan.isPro && left <= 7) {
        return (
            <section className="card trial-card">
                <h2>{t(left === 1 ? "Your Pro trial ends in {n} day" : "Your Pro trial ends in {n} days", { n: left })}</h2>
                <p className="muted">{t("Keep invoice scanning, Toast and Square sales, and what's missing. No charge until the trial ends.")}</p>
                <div className="button-row"><button onClick={() => navigate("/upgrade")}>{t("Keep Pro")}</button></div>
            </section>
        );
    }
    if (plan.status === "trialing" && !plan.isPro && !dismissed) {
        const hide = () => { try { localStorage.setItem(key, "1"); } catch { /* fine */ } setDismissed(true); };
        return (
            <section className="card trial-card">
                <h2>{t("Your Pro trial ended")}</h2>
                <p className="muted">{t("Everything you made is still here, and Free keeps working. The Pro tools wait until you start Pro.")}</p>
                <div className="button-row">
                    <button onClick={() => navigate("/upgrade")}>{t("See Agave Pro")}</button>
                    <button className="secondary" onClick={hide}>{t("Not now")}</button>
                </div>
            </section>
        );
    }
    return null;
}

