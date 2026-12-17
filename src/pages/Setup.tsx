// ===== Setup.tsx =====
// Getting a location set up, on its own page (/setup) so Home can stay four tiles.
// One next step at a time (data/setup.ts), each saying what you get before asking for the work:
//     1 get your recipes in      2 get your team on them
//     3 what each recipe costs   4 which recipes make money   5 count once
// "Later" puts a step off; it waits in a short list at the bottom.
// Home's one line and Settings both lead here.

import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useDb } from "../data/storage";
import { myRecipesBook, useSession } from "../cloud/session";
import { cloudEnabled } from "../cloud/client";
import { usePlan } from "../cloud/plan";
import { startNewRecipe } from "../cloud/newRecipe";
import { ownRecipes } from "../data/examples";
import { bringBack, LATER_NAMES, putOff, type StepId } from "../data/setup";
import type { Database } from "../data/types";
import InviteCard from "../components/InviteCard";
import { SCAN_ICON } from "../components/LineIcon";
import { useSetupSteps } from "../components/useSetupSteps";
import { toast } from "../feedback";
import { t } from "../language";

export default function Setup() {
    const db = useDb();
    const navigate = useNavigate();
    const placeId = useSession().place?.id ?? "local";
    const { ready, steps, step, putOff: waiting } = useSetupSteps();
    const mine = ownRecipes(db).length;           // the examples aren't theirs, so they aren't counted

    function later(id: StepId) {
        putOff(placeId, id);
        toast(t("Saved for later"), { sub: t("It's at the bottom of this page when you want it."), tone: "info" });
    }

    return (
        <div className="page home">
            <Link to="/" className="back">← {t("Home")}</Link>
            <h1>{t("Get set up")}</h1>
            <SetupDots steps={steps} now={step?.id ?? null} />

            {ready && step === null && <p className="muted">{waiting.length > 0 ? t("That's everything for now.") : t("Agave is ready to work for you.")}</p>}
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

            {waiting.length > 0 && (
                <section className="card home-later">
                    <h2>{t("Set up later")}</h2>
                    <ul className="plain-list">
                        {waiting.map((s) => (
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

// Getting the first recipes in. Everything builds from them: scan the book, the classics, or type one
function RecipesStep({ onNew }: { onNew: () => void }) {
    return (
        <div className="recipes-step">
            <h2 className="step-title">{t("Let's get your recipes in")}</h2>
            <p className="step-body">{t("Everything builds from them. Start with what you have.")}</p>
            <div className="start-ways">
                {cloudEnabled && (
                    <Link to="/recipes/scan" className="start-way primary">
                        <span className="start-way-top">
                            <span className="start-way-icon"><Ic d={SCAN_ICON} /></span>
                            <span className="start-way-badge">{t("Fastest")}</span>
                        </span>
                        <strong>{t("Scan your recipe book")}</strong>
                        <span>{t("Photograph the pages. About a minute each.")}</span>
                    </Link>
                )}
                <Link to="/menus/classics" className="start-way">
                    <span className="start-way-icon"><Ic d="M5 4h14l-7 8z M12 12v7 M8 20h8" /></span>
                    <span><strong>{t("Start from the classics")}</strong><span>{t("Pick the ones you make")}</span></span>
                </Link>
                <button className="start-way" onClick={onNew}>
                    <span className="start-way-icon"><Ic d="M12 5v14 M5 12h14" /></span>
                    <span><strong>{t("Type one in")}</strong><span>{t("Start from scratch")}</span></span>
                </button>
            </div>
            {myRecipesBook() && <Link to="/recipes/bring" className="small start-import">{t("Bring from My recipes")}</Link>}
            <Link to="/data" className="small start-import">{t("Have a spreadsheet? Import it")}</Link>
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

// Scanning an invoice is Pro, so on Free the button is the free way (type a price) and the scan is the small link
function CostsStep({ db, onLater }: { db: Database; onLater: () => void }) {
    const pro = usePlan().isPro;
    const scans = cloudEnabled && pro;
    const busiest = busiestIngredient(db);
    return (
        <StepCard minutes={t("3 minutes")} onLater={onLater}>
            <h2 className="step-title">{t("Want to know what each recipe costs you?")}</h2>
            <p className="step-body">{t(scans ? "Scan one invoice. Agave matches the prices to your recipes." : "Type what you pay for a bottle or a case. Agave does the math.")}</p>
            {busiest && (
                <div className="cost-preview" aria-hidden="true">
                    <span className="cost-preview-line">{busiest.name.toUpperCase()}<br />1 CS · $__.__</span>
                    <Ic d="M5 12h14 M13 6l6 6-6 6" />
                    <span className="cost-preview-match"><strong>{busiest.name}</strong><br />{t("in {n} of your recipes", { n: busiest.count })}</span>
                </div>
            )}
            <div className="step-actions">
                {scans
                    ? <Link className="button" to="/invoices/scan">{t("Scan an invoice")}</Link>
                    : <Link className="button" to="/products">{t("Add your first product")}</Link>}
            </div>
            {scans && <Link to="/products" className="small">{t("No invoice handy? Type one price")}</Link>}
            {cloudEnabled && !scans && <Link to="/upgrade?from=invoices" className="small">{t("Or scan invoices with Agave Pro")}</Link>}
        </StepCard>
    );
}

function Ic({ d }: { d: string }) {
    return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}
