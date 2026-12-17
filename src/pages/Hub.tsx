// ===== Hub.tsx =====
// What the Recipes, Stock and Numbers tabs open (/hub/recipes, /hub/stock, /hub/numbers).
// The same shape as Home: a title, four big tiles, and the pages used less as quiet lines.
//
//     Stock
//     ┌ Inventory ───┐ ┌ Orders ──────┐     the green one is what the section is mostly for
//     │ Count is due │ │ None waiting │     orange words = it's waiting on someone
//     └──────────────┘ └──────────────┘
//     ┌ Invoices ────┐ ┌ Products ────┐
//     │ 1 to approve │ │ 11 products  │
//     └──────────────┘ └──────────────┘
//     ( 2 recipes need a look         › )   Recipes, managers: at most one line like Home's
//     Vendors                         4 ›
//     Waste                 2 this week ›
//
//     STAFF only have Recipes: All recipes, Menus, Prep list, Training.
//     A RECIPE BOOK has no tiles of its own: straight to its recipes.
//     Every page is also in the logo's menu (components/Layout.tsx).
// The numbers come from data/glance.ts.

import { Link, Navigate, useParams } from "react-router";
import { NeedsPlace } from "../components/NeedsPlace";
import PageTop from "../components/PageTop";
import { ProMark } from "../components/Pro";
import { BigTile, QuietLines, type QuietLine } from "../components/Tiles";
import type { BoldName } from "../components/BoldIcon";
import { useDb } from "../data/storage";
import { useRecipesOnly } from "../data/place";
import { recipeCount } from "../data/examples";
import { useSession } from "../cloud/session";
import { placesIManage } from "../cloud/places";
import { eventsAhead, invoicesWaiting, lastClosedCount, openCount, ordersToSend, prepLeft, wasteThisWeek } from "../data/glance";
import { recipesToLookAt } from "../data/needsLook";
import type { Database } from "../data/types";
import { visibleMenus, visibleRecipes } from "../data/visibility";
import { dateStyle, t } from "../language";

interface Tile { to: string; icon: BoldName; label: string; sub: string; warn?: boolean; pro?: boolean }
interface Section { title: string; tiles: Tile[]; lines: (QuietLine & { label: string; pro?: boolean })[] }

// "Dec 12"
function shortDate(day: string): string {
    return new Date(day + "T12:00:00").toLocaleDateString(dateStyle(), { month: "short", day: "numeric" });
}

function recipeSection(db: Database, staff: boolean): Section {
    const recipes = recipeCount(visibleRecipes(db, staff));
    const menus = visibleMenus(db, staff).length;
    const prep = prepLeft(db, staff);
    const next = eventsAhead(db)[0];
    const tiles: Tile[] = [
        { to: "/recipes", icon: "recipes", label: "All recipes", sub: recipes === 0 ? t("None yet") : t(recipes === 1 ? "{n} recipe" : "{n} recipes", { n: recipes }) },
        { to: "/menus", icon: "menus", label: "Menus", sub: menus === 0 ? t("None yet") : t(menus === 1 ? "{n} menu" : "{n} menus", { n: menus }) },
        { to: "/prep", icon: "prep", label: "Prep list", sub: prep.total === 0 ? t("What to make today") : prep.left === 0 ? t("All made today") : t("{n} to make", { n: prep.left }) }
    ];
    if (staff) return { title: "Recipes", tiles: [...tiles, { to: "/training", icon: "training", label: "Training", sub: t("Flashcards and quizzes") }], lines: [] };
    return {
        title: "Recipes",
        tiles: [...tiles, { to: "/events", icon: "events", label: "Events", sub: next ? next.name + " · " + shortDate(next.date) : t("Parties and holidays") }],
        lines: [{ to: "/ingredients", label: "Ingredients", sub: String(db.ingredients.length) }, { to: "/training", label: "Training" }]
    };
}

function stockSection(db: Database): Section {
    const last = lastClosedCount(db);
    const orders = ordersToSend(db).orders.length;
    const invoices = invoicesWaiting(db).invoices.length;
    const waste = wasteThisWeek(db);
    return {
        title: "Stock",
        tiles: [
            openCount(db)
                ? { to: "/inventory", icon: "inventory", label: "Inventory", sub: t("Finish the count"), warn: true }
                : { to: "/inventory", icon: "inventory", label: "Inventory", sub: last ? t("Last counted {day}", { day: shortDate(last.countedAt.slice(0, 10)) }) : t("Count once to start") },
            { to: "/orders", icon: "orders", label: "Orders", sub: orders === 0 ? t("None waiting") : t("{n} to send", { n: orders }) },
            { to: "/invoices", icon: "invoices", label: "Invoices", sub: invoices === 0 ? t("All approved") : t("{n} to approve", { n: invoices }), warn: invoices > 0 },
            { to: "/products", icon: "stock", label: "Products", sub: t(db.products.length === 1 ? "{n} product" : "{n} products", { n: db.products.length }) }
        ],
        lines: [
            { to: "/vendors", label: "Vendors", sub: String(db.vendors.length) },
            { to: "/waste", label: "Waste", sub: waste === 0 ? undefined : t("{n} this week", { n: waste }) }
        ]
    };
}

function numberSection(multi: boolean): Section {
    return {
        title: "Numbers",
        tiles: [
            { to: "/dashboard", icon: "numbers", label: "Overview", sub: t("Cost, sales and what's missing") },
            { to: "/week", icon: "tonight", label: "Your week", sub: t("The week on one page"), pro: true },
            { to: "/sales", icon: "sales", label: "Sales", sub: t("From your register"), pro: true },
            { to: "/menu-engineering", icon: "mix", label: "Menu engineering", sub: t("What sells and what earns"), pro: true }
        ],
        lines: [
            { to: "/reports", label: "Variance", sub: t("What's missing from the shelf"), pro: true },
            ...(multi ? [{ to: "/all-places", label: "All locations", sub: t("Side by side"), pro: true }] : [])
        ]
    };
}

const named = (label: string, pro?: boolean) => <>{t(label)}{pro && <> <ProMark /></>}</>;

export default function Hub() {
    const { section = "" } = useParams();
    const db = useDb();
    const session = useSession();
    const book = useRecipesOnly();
    const staff = session.place?.role === "staff";
    if (section === "recipes" && book) return <Navigate to="/recipes" replace />;
    if (!["recipes", "stock", "numbers"].includes(section)) return <Navigate to="/" replace />;
    const { title, tiles, lines } = section === "recipes" ? recipeSection(db, staff)
        : section === "stock" ? stockSection(db) : numberSection(placesIManage(session.places).length > 1);
    const look = section === "recipes" && !staff ? recipesToLookAt(db).length : 0;
    const page = (
        <div className="page hub-page">
            <PageTop title={t(title)} />
            <nav className="home-tiles" aria-label={t(title)}>
                {tiles.map((tile, i) => (
                    <BigTile key={tile.to} main={i === 0} to={tile.to} icon={tile.icon} label={named(tile.label, tile.pro)} sub={tile.sub} warn={tile.warn} />
                ))}
            </nav>
            {look > 0 && (
                <Link to="/recipes?look=1" className="home-line">
                    <span>
                        <strong>{t(look === 1 ? "{n} recipe needs a look" : "{n} recipes need a look", { n: look })}</strong>
                        <span>{t("Over the cost target, or missing a price")}</span>
                    </span>
                    <span className="chevron" aria-hidden="true">›</span>
                </Link>
            )}
            <QuietLines lines={lines.map((l) => ({ ...l, label: named(l.label, l.pro) }))} />
        </div>
    );
    // Recipes work without a location (trying Agave out); Stock and Numbers need one
    return section === "recipes" ? page : <NeedsPlace>{page}</NeedsPlace>;
}
