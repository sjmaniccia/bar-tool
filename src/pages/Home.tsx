// ===== Home.tsx =====
// The first screen. It grows with the location:
//
//     TOP          hello, and the location card (name, role, address, a faint map)
//     NOT SET UP   one next step at a time (data/setup.ts), each saying what you get before
//                  asking for the work, with a "Later" so nobody gets stuck:
//                      1 get your recipes in      2 get your team on them
//                      3 what each recipe costs   4 which recipes make money   5 count once
//     SET UP       "Today": what needs you (invoices to approve, a count to finish,
//                  recipes over their cost target); nothing at all when nothing does
//     No recipes here: they're a tap away on Recipes (the Home stays short).
//
// When a step gets done, the next time Home opens it celebrates (a chime and a pop-up).
//
// STAFF get their own Home: tonight's pre-shift notes and 86 list on top (data/tonight.ts),
// then shortcuts to what they use on shift, and a link to My recipes (staff only). No costs, no counts.
// Managers see the same notes and 86 list at the top of theirs, where they post them.
//
// A "Just recipes" place (data/place.ts) gets a simpler Home:
//     no recipes yet   "Let's get your family's recipes in": scan or type one
//     after that       the recipes, front and center (inviting family is the top bar's button)
//     no steps, costs or "Today"

import { openBilling, usePlan } from "../cloud/plan";
import { daysUntil } from "../data/plans";
import { placeBrand } from "../data/brand";
import SetupTip from "../components/SetupTip";
import TonightCrew from "../components/TonightCrew";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { cloudEnabled } from "../cloud/client";
import { listMembers, nameOf, setMyName } from "../cloud/team";
import { createRecipe } from "../data/actions";
import { summarize } from "../data/costing";
import { recipesOverTarget } from "../data/alerts";
import { invoiceTotal } from "../data/purchasing";
import { formatMoney, formatPercent } from "../data/utils";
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
import { EightySixCard, PreshiftCard } from "../components/Tonight";
import { YourTraining } from "../components/TrainingParts";
import { hiddenHolidays, upcomingHolidays, whenLabel } from "../data/holidays";
import IgnoreHoliday from "../components/IgnoreHoliday";
import { eventFor } from "../data/events";
import { businessDay } from "../data/tonight";
import { MineCard } from "./RecipesList";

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
    const staff = useSession().bar?.role === "staff";
    if (recipesOnly) return <FamilyHome />;
    return staff ? <StaffHome /> : <BusinessHome />;
}

// ===== Staff =====

const SHORTCUTS = [
    { to: "/recipes", label: "Recipes", icon: "M5 4h14l-7 8z M12 12v7 M8 20h8" },
    { to: "/menus", label: "Menus", icon: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4" },
    { to: "/training", label: "Training", icon: "M4 6h16v10H4z M8 20h8 M12 16v4" },
    { to: "/waste", label: "Spilled", icon: "M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z" }
];
// Shown once a manager has set prep pars (kitchens and prep cooks)
const PREP_SHORTCUT = { to: "/prep", label: "Prep", icon: "M9 4h6v3H9z M6 6h12v15H6z M9 12l2 2 4-4 M9 18h6" };

function StaffHome() {
    const session = useSession();
    const [params] = useSearchParams();
    const db = useDb();
    const hasPrep = db.recipes.some((r) => (r.prepPar ?? 0) > 0 && !r.archived);
    const shortcuts = hasPrep ? [SHORTCUTS[0], PREP_SHORTCUT, ...SHORTCUTS.slice(1)] : SHORTCUTS;
    return (
        <div className="page home staff-home">
            <h1 className="hello">Hi {firstName(session.name, session.email)}!</h1>
            <PlaceCard name={session.bar?.name ?? "Your location"} role="staff" kind="Bar" />
            <SetupTip kind="staff" />
            <PreshiftCard />
            <TonightCrew />
            <nav className="staff-shortcuts" aria-label="Shortcuts" style={{ "--n": shortcuts.length } as React.CSSProperties}>
                {shortcuts.map((s) => (
                    <Link key={s.to} to={s.to} className="staff-shortcut">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={s.icon} /></svg>
                        <span>{s.label}</span>
                    </Link>
                ))}
            </nav>
            {/* Spec changes to hear, progress by menu, and today's practice */}
            <YourTraining />
            {/* The + menu's "86 something" lands here with ?eightySix=1 */}
            <EightySixCard startOpen={params.get("eightySix") === "1"} />
            {session.mode === "ready" && <MineCard />}
        </div>
    );
}

// ===== Just recipes =====

function FamilyHome() {
    const db = useDb();
    const session = useSession();
    const personal = session.bar?.personal === true;
    const navigate = useNavigate();
    const newRecipe = () => navigate("/recipes/" + createRecipe("New recipe") + "?edit=1");

    if (db.recipes.length === 0) {
        return (
            <div className="page home">
                {session.mode === "ready" && session.name === "" && <AskMyName />}
                <RecipesStep onNew={newRecipe} big book={personal ? "mine" : "shared"} />
            </div>
        );
    }
    return (
        <div className="page home">
            {session.mode === "ready" && session.name === "" && <AskMyName />}
            {/* Hello, a tip, the recipe book, then its recipes; adding more is the + button */}
            <h1 className="hello">Hi {firstName(session.name, session.email)}!</h1>
            <TipCard placeId={session.bar?.id ?? "local"} tips={personal ? MINE_TIPS : BOOK_TIPS} />
            <PlaceCard name={session.bar?.name ?? "Your recipes"} role={session.bar?.role ?? "owner"} kind={personal ? "Only you" : "Recipe book"} />
            <SetupTip kind="book" />
            <div className="count-tiles">
                <CountTile label="Recipes" n={db.recipes.length} to="/recipes" />
                <CountTile label="Menus" n={db.menus.length} to="/menus" />
                {!personal && <CountTile label="Grocery lists" n={db.groceryLists.length} to="/groceries" />}
            </div>
            <RecipeStrip db={db} noCosts all />
        </div>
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
            <h2 className="step-title">What should everyone call you?</h2>
            <p className="step-body">It goes on the recipes you add ("Added by Mom") and your versions of others' recipes.</p>
            <form className="button-row" onSubmit={save}>
                <input value={name} maxLength={60} placeholder="Mom, Sarah, Uncle Joe" aria-label="Your name" onChange={(e) => setName(e.target.value)} />
                <button type="submit" disabled={name.trim() === ""}>Save</button>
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
    const placeId = session.bar?.id ?? "local";
    const prefs = useSetupPrefs(placeId);

    // How many people are on the team (accounts only); undefined while loading
    const [teamSize, setTeamSize] = useState<number | null | undefined>(session.mode === "ready" ? undefined : null);
    useEffect(() => {
        if (session.mode !== "ready" || !session.bar) {
            setTeamSize(null);
            return;
        }
        let current = true;
        listMembers(session.bar.id).then((m) => { if (current) setTeamSize(m.length); }).catch(() => { if (current) setTeamSize(1); });
        return () => { current = false; };
    }, [session.mode, session.bar]);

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
        const justDone = steps.filter((s) => s.done).map((s) => s.id).slice(-1)[0];
        celebrate("big");
        toast(doneCount === steps.length ? "All set up" : "Step done: " + STEP_NAMES[justDone ?? "recipes"],
            { sub: doneCount === steps.length ? "Agave is ready to work for you." : doneCount + " of " + steps.length + " steps" });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doneCount, teamSize]);

    function later(id: StepId) {
        putOff(placeId, id);
        toast("Saved for later", { sub: "It's at the bottom of Home when you want it.", tone: "info" });
    }

    // Day one, nothing in yet: just the first step, big
    if (db.recipes.length === 0 && step?.id === "recipes") {
        return (
            <div className="page home">
                <SetupDots steps={steps} now={step?.id ?? null} />
                <RecipesStep onNew={() => navigate("/recipes/" + createRecipe("New recipe") + "?edit=1")} big />
                <InviteLink />
            </div>
        );
    }

    return (
        <div className="page home">
            {/* The dashboard: hello, the location (with its map), the pre-shift note, the tiles (all in view
                without scrolling on a phone), then the 86 list and a tip */}
            <h1 className="hello">Hi {firstName(session.name, session.email)}!</h1>
            <PlaceCard name={session.bar?.name ?? "Your location"} role={session.bar?.role ?? "owner"} kind="Bar"
                note={step ? "Setting up · step " + (doneCount + 1) + " of " + steps.length : todayDate()} />
            <PlanNote placeId={placeId} />
            <PreshiftCard />
            <TonightCrew />
            <div className="count-tiles">
                <CountTile label="Team" n={teamSize ?? 1} to="/team" />
                <CountTile label="Recipes" n={db.recipes.filter((r) => !r.archived).length} to="/recipes" />
                <CountTile label="Menus" n={db.menus.filter((m) => !m.archived).length} to="/menus" />
                <CountTile label="Products" n={db.products.length} to="/products" />
                <CountTile label="Vendors" n={db.vendors.length} to="/vendors" />
                <CountTile label="Orders" n={db.orders.length} to="/orders" />
            </div>
            <HolidayReminder placeId={placeId} />
            <EightySixCard startOpen={new URLSearchParams(location.hash.split("?")[1] ?? "").get("eightySix") === "1"} />
            <TipCard placeId={placeId} tips={BAR_TIPS} />

            {step?.id === "recipes" && <StepCard minutes="1 min a page" onLater={() => later("recipes")}><RecipesStep onNew={() => navigate("/recipes/" + createRecipe("New recipe") + "?edit=1")} /></StepCard>}
            {step?.id === "team" && (
                <StepCard minutes="1 minute" onLater={() => later("team")}>
                    <h2 className="step-title">Get your {db.recipes.length} {db.recipes.length === 1 ? "recipe" : "recipes"} on everyone's phone</h2>
                    <p className="step-body">Staff can look up recipes and specs, take quick quizzes, do the prep list and log what they waste. They never see costs or prices.</p>
                    <InviteCard compact />
                </StepCard>
            )}
            {step?.id === "costs" && <CostsStep db={db} onLater={() => later("costs")} />}
            {step?.id === "sales" && (
                <StepCard minutes="2 minutes" onLater={() => later("sales")}>
                    <h2 className="step-title">Which recipes make you the most money?</h2>
                    <p className="step-body">Connect your register. Agave pulls in what sold each day and puts it next to what each recipe costs: your real cost %, best sellers, and the ones losing you money.</p>
                    <div className="step-actions two">
                        <Link className="button" to="/sales">Connect Toast or Square</Link>
                        <Link className="button secondary-link" to="/sales">Upload a sales report</Link>
                    </div>
                </StepCard>
            )}
            {step?.id === "count" && (
                <StepCard minutes="about 30 minutes, once" onLater={() => later("count")}>
                    <h2 className="step-title">Know what's on the shelf</h2>
                    <p className="step-body">Walk your storage areas with your phone and count. Tap a bottle for open ones, or scan barcodes. Agave shows what it's all worth, and after the next count, what went missing.</p>
                    <div className="step-actions"><Link className="button" to="/counts">Start a count</Link></div>
                </StepCard>
            )}

            {/* Only when something needs doing: no "all caught up" filler */}
            {!step && todayItems(db).length > 0 && <h2 className="section-label home-today-label">{todayTitle(db)}</h2>}
            {!step && <Today db={db} />}

            {putOffSteps.length > 0 && (
                <section className="card home-later">
                    <h2>Set up later</h2>
                    <ul className="plain-list">
                        {putOffSteps.map((s) => (
                            <li key={s.id}>
                                <span>{LATER_NAMES[s.id]}</span>
                                <button className="link-button" onClick={() => bringBack(placeId, s.id)}>Do it now</button>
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
        <div className="setup-dots" role="img" aria-label={steps.filter((s) => s.done).length + " of " + steps.length + " setup steps done"}>
            {steps.map((s) => <span key={s.id} className={s.done ? "done" : s.id === now ? "now" : ""} />)}
        </div>
    );
}

function StepCard({ minutes, onLater, children }: { minutes: string; onLater: () => void; children: ReactNode }) {
    return (
        <section className="card step-card">
            <div className="step-kicker">NEXT STEP · {minutes.toUpperCase()}</div>
            {children}
            <button className="link-button step-later" onClick={onLater}>Later</button>
        </section>
    );
}

// Getting the first recipes in
//     a location     everything builds from recipes: scan the book, the classics, or type one
//     "mine"      My recipes: someone's own specs, the ones they'd take to the next job
//     "shared"    an old shared recipe book
function RecipesStep({ onNew, big = false, book }: { onNew: () => void; big?: boolean; book?: "mine" | "shared" }) {
    const title = book === "mine" ? "Your recipes, wherever you work." : "Let's get your recipes in.";
    const body = book === "mine"
        ? "The specs you created, the ones you'd take to the next job. Only you can see them, and they stay yours when you change jobs."
        : book === "shared"
            ? "Notebooks, spec sheets, prep cards. Keep them all in one place, on everyone's phone."
            : "Everything in Agave builds from your recipes: costs, training, counts and orders. Start with what you already have.";
    return (
        <div className={"recipes-step" + (big ? " big" : "")}>
            {big ? <h1>{title}</h1> : <h2 className="step-title">Let's get your recipes in</h2>}
            <p className="step-body">{body}</p>
            <div className="start-ways">
                {cloudEnabled ? (
                    <Link to="/recipes/scan" className="start-way primary">
                        <span className="start-way-top">
                            <span className="start-way-icon"><Ic d="M4 8h3l2-3h6l2 3h3v11H4z M12 9.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7" /></span>
                            <span className="start-way-badge">FASTEST</span>
                        </span>
                        <strong>{book ? "Scan your notebook" : "Scan your recipe book"}</strong>
                        <span>Photograph the pages{book ? " or spec sheets" : ""}. Agave types them in for you, about a minute a page.</span>
                    </Link>
                ) : null}
                {book !== "shared" && (
                    <Link to="/classics" className="start-way">
                        <span className="start-way-icon"><Ic d="M5 4h14l-7 8z M12 12v7 M8 20h8" /></span>
                        <span><strong>Start from the classics</strong><span>Pick the ones you make, then make them yours</span></span>
                    </Link>
                )}
                <button className="start-way" onClick={onNew}>
                    <span className="start-way-icon"><Ic d="M12 5v14 M5 12h14" /></span>
                    <span><strong>Type one in</strong><span>Your signature, to try it out</span></span>
                </button>
            </div>
            {!book && <Link to="/data" className="small start-import">Have a spreadsheet? Import it</Link>}
        </div>
    );
}

function InviteLink() {
    const session = useSession();
    if (session.mode !== "ready" || session.bar?.role === "staff") return null;
    return <p className="muted small home-invite-note">Want the team in from the start? Use the invite button at the top.</p>;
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
        <StepCard minutes="3 minutes" onLater={onLater}>
            <h2 className="step-title">Want to know what each recipe costs you?</h2>
            <p className="step-body">Scan one invoice. Agave reads the prices and matches them to the ingredients in your recipes, so you never do the math by hand.</p>
            {busiest && (
                <div className="cost-preview" aria-hidden="true">
                    <span className="cost-preview-line">{busiest.name.toUpperCase()}<br />1 CS · $__.__</span>
                    <Ic d="M5 12h14 M13 6l6 6-6 6" />
                    <span className="cost-preview-match"><strong>{busiest.name}</strong><br />in {busiest.count} of your recipes</span>
                </div>
            )}
            <div className="step-actions">
                {cloudEnabled
                    ? <Link className="button" to="/invoices/scan">Scan an invoice</Link>
                    : <Link className="button" to="/products">Add your first product</Link>}
            </div>
            {cloudEnabled && <Link to="/products" className="small">No invoice handy? Type one price</Link>}
        </StepCard>
    );
}


// ===== Today (once set up) =====

function todayDate(): string {
    return new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

interface TodayItem {
    key: string;
    title: string;
    sub: string;
    to: string;
    tone: "good" | "warn";
    icon: string;
}

function todayItems(db: Database): TodayItem[] {
    const items: TodayItem[] = [];
    const waiting = db.invoices.filter((i) => i.status !== "approved");
    if (waiting.length > 0) {
        const total = waiting.reduce((s, i) => s + invoiceTotal(i.id), 0);
        items.push({
            key: "invoices", tone: "good", to: waiting.length === 1 ? "/invoices/" + waiting[0].id : "/invoices",
            title: waiting.length === 1 ? "Approve the " + (db.vendors.find((v) => v.id === waiting[0].vendorId)?.companyName ?? "") + " invoice" : "Approve " + waiting.length + " invoices",
            sub: formatMoney(total) + " · prices update when you approve",
            icon: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6"
        });
    }
    const open = db.stockCounts.filter((c) => c.status === "open");
    for (const count of open.slice(0, 1)) {
        const lines = db.countLines.filter((l) => l.countId === count.id).length;
        items.push({ key: "count", tone: "good", to: "/counts/" + count.id, title: "Finish " + count.name, sub: lines + " counted so far", icon: "M9 3h6v4l2 3v11H7V10l2-3z M7 14h10" });
    }
    for (const recipe of recipesOverTarget().slice(0, 2)) {
        const s = summarize(recipe);
        items.push({
            key: "over-" + recipe.id, tone: "warn", to: "/recipes/" + recipe.id,
            title: recipe.name + " is at " + formatPercent(s.ingredientRatio ?? 0),
            sub: formatMoney(Math.ceil(s.suggestedPrice)) + " would bring it to about " + formatPercent(s.ingredientCost / Math.ceil(s.suggestedPrice)),
            icon: "M4 17l6-6 4 4 6-6 M15 9h5v5"
        });
    }
    return items;
}

function todayTitle(db: Database): string {
    const n = todayItems(db).length;
    return n === 1 ? "1 thing today" : n + " things today";
}

function Today({ db }: { db: Database }) {
    const items = todayItems(db);
    if (items.length === 0) return null;
    return (
        <div className="today">
            {items.map((item) => (
                <Link key={item.key} to={item.to} className="card today-item">
                    <span className={"today-icon " + item.tone}><Ic d={item.icon} /></span>
                    <span className="today-text"><strong>{item.title}</strong><span>{item.sub}</span></span>
                    <Ic d="M9 5l7 7-7 7" />
                </Link>
            ))}
        </div>
    );
}


// ===== Recipes =====

const TINTS: Record<Recipe["type"], string> = { Cocktail: "#f3ead8", Dish: "#efe6da", Beer: "#f3f1dc", Prep: "#e6efe9" };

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
                <span className="section-label">{noCosts ? "RECIPES" : "YOUR RECIPES"} · {db.recipes.length}</span>
                <Link to="/recipes">See all</Link>
            </div>
            <div className="recipe-tiles">
                {shown.map((recipe) => {
                    let pct: number | null = null;
                    let priced = false;
                    if (!noCosts) try {
                        const s = summarize(recipe);
                        priced = s.ingredientCost > 0;
                        pct = s.ingredientRatio;
                    } catch { /* a recipe that loops has no cost */ }
                    const over = pct !== null && pct > (recipe.type === "Dish" || recipe.type === "Prep" ? 0.35 : 0.25);
                    return (
                        <Link key={recipe.id} to={"/recipes/" + recipe.id} className="recipe-tile">
                            <span className="recipe-tile-art" style={{ background: TINTS[recipe.type] }}>
                                {recipe.photo ? <img src={recipe.photo} alt="" />
                                    : noCosts ? <span className="tile-initial" aria-hidden="true">{recipe.name.trim().charAt(0).toUpperCase()}</span> : null}
                            </span>
                            <strong>{recipe.name}</strong>
                            {noCosts ? null : !priced
                                ? <span className="cost-chip ghost" title="Costs show up once Agave has prices">$ ?</span>
                                : pct !== null
                                    ? <span className={"cost-chip" + (over ? " over" : "")}>{formatPercent(pct)}</span>
                                    : <span className="cost-chip plain">{formatMoney(summarize(recipe).ingredientCost)}</span>}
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

// "Spencer" from "Spencer Maniccia", or from the email if there's no name yet
function firstName(name: string, email: string): string {
    const full = name.trim() || nameOf({ name: "", email });
    return full.split(/\s+/)[0] || "there";
}

interface Tip { id: string; title: string; body: string; to: string; action: string }

const BAR_TIPS: Tip[] = [
    { id: "scan-recipes", title: "Did you know Agave can read your spec sheets?", body: "Take a photo of a spec sheet or a recipe binder page, and it types every recipe in for you.", to: "/recipes/scan", action: "Scan recipes" },
    { id: "scan-invoice", title: "Snap your invoices", body: "Photograph each delivery's invoice. Agave reads it, adds the products, and keeps your costs current.", to: "/invoices/scan", action: "Scan an invoice" },
    { id: "count-any-day", title: "Count any day", body: "A count works any day, before you open or after you close. Two counts show what went missing.", to: "/counts", action: "Start a count" },
    { id: "scan-waste", title: "Paper waste log?", body: "Keep using it. Take a photo at the end of the night and Agave logs every line.", to: "/waste/scan", action: "Scan the waste log" }
];

// My recipes
const MINE_TIPS: Tip[] = [
    { id: "scan-cookbook", title: "Agave can read your notebook", body: "Take a photo of a handwritten spec or a printed recipe, and it types it in for you.", to: "/recipes/scan", action: "Scan recipes" },
    { id: "classics", title: "Start from the classics", body: "Add the ones you make, then change them to your spec.", to: "/classics", action: "See the classics" }
];

// An old shared recipe book
const BOOK_TIPS: Tip[] = [
    MINE_TIPS[0],
    { id: "groceries", title: "Prepping for an event?", body: "Pick the recipes you're making and Agave adds up one shopping list for all of them.", to: "/recipes", action: "Pick recipes" }
];

// One tip at a time; × hides it for good on this device and the next one shows
function TipCard({ placeId, tips }: { placeId: string; tips: Tip[] }) {
    const key = "agave.tipsSeen." + placeId;
    const [seen, setSeen] = useState<string[]>(() => {
        try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
    });
    const tip = tips.find((t) => !seen.includes(t.id));
    if (!tip) return null;
    function dismiss() {
        const next = [...seen, tip!.id];
        setSeen(next);
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
    }
    return (
        <section className="tip-card">
            <button className="tip-close" aria-label="Hide this tip" onClick={dismiss}>×</button>
            <Ic d="M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
            <h2>{tip.title}</h2>
            <p>{tip.body}</p>
            <Link to={tip.to} className="tip-action">{tip.action} →</Link>
        </section>
    );
}

const ROLE_NAMES: Record<string, string> = { owner: "Owner", manager: "Manager", staff: "Staff" };

// The place itself: its name, your role, what kind of location, where it is; tap to manage it
//     With an address found on the map: a faint, cream-colored map of the streets around it
//     fades in behind the card, with a small dot where the location is.
function PlaceCard({ name, role, kind, note }: { name: string; role: string; kind: string; note?: string }) {
    const data = useDb();
    const where = placeAddress(data);
    const logo = placeBrand(data, usePlan().isPro).logo;
    const [mapLoaded, setMapLoaded] = useState(false);
    const hasMap = mapsEnabled && where.lat !== null && where.lng !== null;
    // Two lines: as typed, or split after the street ("123 Main St, Chattanooga, TN" -> street / the rest)
    const address = where.address.replace(/,\s*(USA|United States)$/i, "");      // the country goes without saying
    const typed = address.split("\n").map((l) => l.trim()).filter(Boolean);
    const lines = typed.length > 1 ? typed : address.includes(",")
        ? [address.slice(0, address.indexOf(",")).trim(), address.slice(address.indexOf(",") + 1).trim()]
        : typed;
    return (
        <Link to="/account" className={"card place-card" + (hasMap ? " with-map" : "")}>
            {hasMap && (
                <>
                    <span className={"place-map" + (mapLoaded ? " loaded" : "")} aria-hidden="true">
                        <img src={mapPicture(where.lat!, where.lng!, 640, 260)} alt="" loading="lazy" onLoad={() => setMapLoaded(true)} />
                    </span>
                    {mapLoaded && <span className="place-map-dot" aria-hidden="true" />}
                </>
            )}
            <span className="place-card-name">{logo && <img className="place-card-logo" src={logo} alt="" />}{name}</span>
            <span className="muted">{ROLE_NAMES[role] ?? role} · {kind}</span>
            {where.address ? (
                <span className="place-card-address">
                    <Ic d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4" />
                    <span>{lines.map((l, i) => <span key={i}>{l}</span>)}</span>
                </span>
            ) : role === "owner" ? <span className="muted small place-card-note">+ Add your address</span> : null}
            {note && <span className="muted small place-card-note">{note}</span>}
        </Link>
    );
}

// A big number with what it counts; tap to go there
function CountTile({ label, n, to }: { label: string; n: number; to: string }) {
    return (
        <Link to={to} className="count-tile">
            <span>{label}</span>
            <strong>{n}</strong>
        </Link>
    );
}


// ===== Holiday reminder (owners and managers) =====
// The next holiday in its planning window with no event yet: plan it, or skip it this year.
// Plus a way into "Your week", the owner's wrap-up.
function HolidayReminder({ placeId }: { placeId: string }) {
    const db = useDb();
    const navigate = useNavigate();
    const [hide, setHide] = useState(() => hiddenHolidays(placeId));
    const next = upcomingHolidays(businessDay(), 70, hide).find((u) => u.inWindow && !eventFor(u.key, db));
    const [asking, setAsking] = useState(false);
    return (
        <section className="card holiday-card">
            {next ? (
                <>
                    <div className="holiday-card-top">
                        <span className="plan-kicker">COMING UP · {whenLabel(next.daysAway).toUpperCase()}</span>
                        <button className="link-button small muted" onClick={() => setAsking(true)}>Ignore</button>
                    </div>
                    <strong>{next.holiday.name}</strong>
                    <span className="muted small">{next.holiday.idea}</span>
                    {asking && <IgnoreHoliday upcoming={next} placeId={placeId} onClose={(changed) => { setAsking(false); if (changed) setHide(hiddenHolidays(placeId)); }} />}
                    <div className="holiday-card-actions">
                        <button className="small-button" onClick={() => navigate("/events?holiday=" + next.key)}>Plan it</button>
                        <Link to="/week" className="small">Your week →</Link>
                    </div>
                </>
            ) : (
                <div className="holiday-card-actions">
                    <span className="small muted">Nothing to plan right now.</span>
                    <Link to="/week" className="small">Your week →</Link>
                </div>
            )}
        </section>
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
    if (session.bar?.role !== "owner") return null;
    const left = daysUntil(plan.trialEndsAt);

    if (plan.status === "past_due") {
        return (
            <section className="card trial-card warn">
                <h2>Your last payment didn't go through</h2>
                <p className="muted">Update your card to keep Agave Pro. Stripe will try again in a few days.</p>
                <div className="button-row"><button onClick={() => void openBilling()}>Update card</button></div>
            </section>
        );
    }
    if (plan.status === "trialing" && plan.isPro && left <= 7) {
        return (
            <section className="card trial-card">
                <h2>Your Pro trial ends in {left} {left === 1 ? "day" : "days"}</h2>
                <p className="muted">Keep invoice scanning, Toast and Square sales, and what's missing. No charge until the trial ends.</p>
                <div className="button-row"><button onClick={() => navigate("/upgrade")}>Keep Pro</button></div>
            </section>
        );
    }
    if (plan.status === "trialing" && !plan.isPro && !dismissed) {
        const hide = () => { try { localStorage.setItem(key, "1"); } catch { /* fine */ } setDismissed(true); };
        return (
            <section className="card trial-card">
                <h2>Your Pro trial ended</h2>
                <p className="muted">Everything you made is still here, and Free keeps working. The Pro tools wait until you start Pro.</p>
                <div className="button-row">
                    <button onClick={() => navigate("/upgrade")}>See Agave Pro</button>
                    <button className="secondary" onClick={hide}>Not now</button>
                </div>
            </section>
        );
    }
    return null;
}
