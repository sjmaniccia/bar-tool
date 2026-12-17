// ===== Hub.tsx =====
// A section's front page (/hub/stock, /hub/numbers; /hub/recipes is pages/RecipesHome.tsx): what the Recipes, Stock and
// Numbers tabs open for managers and owners. Every page in the section is a card, with a live
// number where there's one worth showing, so nothing hides behind a menu and any page is two taps.
//
//     ┌ Stock ─────────────────────────┐
//     │ Everything you buy, count and toss
//     └────────────────────────────────┘
//     ┌ Inventory ───┐ ┌ Orders ──────┐
//     │ In progress  │ │ Ready to send│
//     │ Open         │ │ 1            │     the number, green; orange when it needs someone
//     └──────────────┘ └──────────────┘
//
// The numbers come from data/glance.ts.

import { Link, Navigate, useParams } from "react-router";
import HeaderBox from "../components/HeaderBox";
import { NeedsPlace } from "../components/NeedsPlace";
import { ArtInventory, ArtNumbers } from "../components/HeaderArt";
import { ProMark } from "../components/Pro";
import RecipesHome from "./RecipesHome";
import { PAGE_ICONS } from "../components/Layout";
import { useDb } from "../data/storage";
import { useSession } from "../cloud/session";
import { placesIManage } from "../cloud/places";
import { eventsAhead, invoicesWaiting, lastClosedCount, openCount, ordersToSend, prepLeft, wasteThisWeek } from "../data/glance";
import type { Database } from "../data/types";
import { dateStyle, t } from "../language";

interface Card {
    to: string;
    label: string;
    sub: string;
    big?: string;           // the live number (or a short word, like a date)
    pro?: boolean;          // an Agave Pro page: marked while the location is on Free
    warn?: boolean;         // it needs someone: the number goes orange
}

const HEADS: Record<string, { title: string; line: string }> = {
    recipes: { title: "Recipes", line: "Specs, menus, prep and training" },
    stock: { title: "Stock", line: "Everything you buy, count and toss" },
    numbers: { title: "Numbers", line: "What you spend, sell and keep" }
};

// "Dec 12"
function shortDate(day: string): string {
    return new Date(day + "T12:00:00").toLocaleDateString(dateStyle(), { month: "short", day: "numeric" });
}

function recipeCards(db: Database): Card[] {
    const recipes = db.recipes.filter((r) => !r.archived);
    const prep = prepLeft(db);
    const next = eventsAhead(db)[0];
    return [
        { to: "/recipes", label: "All recipes", sub: "Drinks, dishes and preps", big: String(recipes.length) },
        { to: "/menus", label: "Menus", sub: "What you pour and plate", big: String(db.menus.filter((m) => !m.archived).length) },
        prep.total > 0
            ? { to: "/prep", label: "Prep list", sub: prep.left > 0 ? "Left to make today" : "All made today", big: t("{n} of {total}", { n: prep.left, total: prep.total }) }
            : { to: "/prep", label: "Prep list", sub: "Set pars to plan prep" },
        next
            ? { to: "/events/" + next.id, label: "Events", sub: next.name, big: shortDate(next.date) }
            : { to: "/events", label: "Events", sub: "Nothing planned yet" },
        { to: "/ingredients", label: "Ingredients", sub: "What recipes are made of", big: String(db.ingredients.length) },
        { to: "/training", label: "Training", sub: "Practice and sign-offs" }
    ];
}

function stockCards(db: Database): Card[] {
    const open = openCount(db);
    const last = lastClosedCount(db);
    const orders = ordersToSend(db);
    const invoices = invoicesWaiting(db);
    return [
        open
            ? { to: "/inventory/" + open.id, label: "Inventory", sub: "Pick up where you left off", big: t("Open"), warn: true }
            : last
                ? { to: "/inventory", label: "Inventory", sub: "Last counted", big: shortDate(last.countedAt) }
                : { to: "/inventory", label: "Inventory", sub: "Count once to start" },
        { to: "/orders", label: "Orders", sub: orders.orders.length > 0 ? "Ready to send" : "None waiting", big: String(orders.orders.length) },
        { to: "/invoices", label: "Invoices", sub: invoices.invoices.length > 0 ? "To approve" : "All approved", big: String(invoices.invoices.length), warn: invoices.invoices.length > 0 },
        { to: "/products", label: "Products", sub: "Things you buy", big: String(db.products.length) },
        { to: "/vendors", label: "Vendors", sub: "Who you buy from", big: String(db.vendors.length) },
        { to: "/waste", label: "Waste", sub: "Logged this week", big: String(wasteThisWeek(db)) }
    ];
}

function numberCards(db: Database, multi: boolean): Card[] {
    return [
        { to: "/dashboard", label: "Overview", sub: "Cost, sales and what's missing" },
        { to: "/week", label: "Your week", sub: "The week on one page", pro: true },
        { to: "/menu-engineering", label: "Menu engineering", sub: "What sells and what earns", pro: true },
        { to: "/reports", label: "Variance", sub: "What's missing from the shelf", pro: true },
        { to: "/sales", label: "Sales", pro: true, sub: db.salesImports.length > 0 ? "Reports in" : "Toast, Square or a report", big: db.salesImports.length > 0 ? String(db.salesImports.length) : undefined },
        ...(multi ? [{ to: "/all-places", label: "All locations", sub: "Side by side", pro: true }] : [])
    ];
}

export default function Hub() {
    const { section = "" } = useParams();
    const db = useDb();
    const session = useSession();
    const head = HEADS[section];
    if (!head) return <Navigate to="/" replace />;
    if (section === "recipes") return <RecipesHome />;      // the recipes themselves, not a grid of pages
    const multi = placesIManage(session.places).length > 1;
    const cards = section === "recipes" ? recipeCards(db) : section === "stock" ? stockCards(db) : numberCards(db, multi);
    return (
        <NeedsPlace>
            <div className="page hub-page">
                <HeaderBox heading compact title={t(head.title)} lines={[{ text: t(head.line) }]} art={section === "stock" ? <ArtInventory /> : <ArtNumbers />} />
                <nav className="hub-cards" aria-label={t(head.title)}>
                    {cards.map((c) => (
                        <Link key={c.label} to={c.to} className={"hub-card" + (c.warn ? " warn" : "")}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d={PAGE_ICONS[c.to.split("/").slice(0, 2).join("/")] ?? PAGE_ICONS["/recipes"]} />
                            </svg>
                            <strong>{t(c.label)}{c.pro && <> <ProMark /></>}</strong>
                            <span className="hub-card-sub">{t(c.sub)}</span>
                            {c.big && <span className="hub-card-big">{c.big}</span>}
                        </Link>
                    ))}
                </nav>
            </div>
        </NeedsPlace>
    );
}
