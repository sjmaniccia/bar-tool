// ===== Layout.tsx =====
// The frame around every page.
//
//     PHONE     four tabs at the bottom, by role, and the round search button (Call it):
//                   staff     Home · Tonight · Recipes · Training
//                   manager   Home · Recipes · Stock · Team
//                   owner/GM  Home · Recipes · Stock · Numbers (the GM runs the place like an owner: cloud/roles.ts)
//               Recipes, Stock and Numbers open their tiles (pages/Hub.tsx). Inside, an arrow goes back
//               to the tiles (components/PageTop.tsx), and the logo's menu jumps straight to any page.
//     COMPUTER  the same sections down the left, with their pages under them
//     TOP BAR   the location's name, saved/offline, the profile menu. On Home only: Scan (managers and
//               owners) and Invite
//               Scan opens "What are you scanning?" (pages/Scan.tsx): invoice, recipe, waste log, barcode
//
// Sections show up as the location sets up (data/setup.ts): a new location sees only Home and
// Recipes. "Show everything" in the profile menu turns them all on.
// The + button opens what people actually do on a shift: scan an invoice, count,
// log something broken, scan recipes, add a recipe, invite the team, order.
// Staff get their own tabs: Home · Recipes · (+) · Training. They log waste from (+); counts and fixing the waste log are managers'.
// A "Just recipes" place (data/place.ts) gets Home and Recipes only, and a + with
// recipe things: scan, new, invite family. No costs, stock, sales or invoices.
// "My recipes" (someone's own book) gets a notebook look, and nobody to invite.
// Staff can't copy or print house recipes: selecting text, copying and printing are
// blocked for them (a screenshot can't be stopped, but leaving the place ends access).

import { startNewRecipe } from "../cloud/newRecipe";
import { usePlan } from "../cloud/plan";
import { ProMark } from "./Pro";
import { Avatar } from "./SettingsList";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { okToLeave } from "./recipe/unsaved";
import { currentSession, leaveDemo, openMyRecipes, sendNow, signOut, switchPlace, useSession, clearNotice, type Session } from "../cloud/session";
import { placesIManage } from "../cloud/places";
import { cloudEnabled } from "../cloud/client";
import { canOpen } from "../cloud/access";
import { couldNotSave, useDb } from "../data/storage";
import { usePersonalBook, useRecipesOnly } from "../data/place";
import { unlockedTabs, useSetupPrefs } from "../data/setup";
import { toast, unlockSound } from "../feedback";
import { BrandMark } from "./BrandMark";
import { applyBrand, placeBrand } from "../data/brand";
import Toasts from "./Toasts";
import { SpecStamper } from "./TrainingParts";
import Sheet from "./Sheet";
import AiConsentSheet from "./AiConsentSheet";
import { useAsking } from "../cloud/aiConsent";
import InviteCard from "./InviteCard";
import CallIt from "./CallIt";
import { useScrollMemory } from "./useScrollMemory";
import { SMALL_TEAM, useTeamSize } from "./useTeam";
import { t } from "../language";
import BoldIcon, { type BoldName } from "./BoldIcon";
import { canRun } from "../cloud/roles";
import Presence, { Fold } from "./Presence";
import { SCAN_ICON } from "./LineIcon";

// Settings, in the side menu and the profile menu
const GEAR = "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6 M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";

type SectionId = "home" | "recipes" | "stock" | "numbers" | "staff-recipes" | "staff-training" | "staff-counts" | "staff-waste";

interface Section {
    id: SectionId;
    label: string;
    to: string;
    icon: string;                       // SVG path(s)
    pages: { to: string; label: string }[];
    match: string[];                    // address starts that belong to this section
}

const ICONS = {
    home: "M4 11l8-7 8 7v9H4z M10 20v-6h4v6",
    recipes: "M5 4h14l-7 8z M12 12v7 M8 20h8",
    stock: "M9 3h6v4l2 3v11H7V10l2-3z M7 14h10",
    numbers: "M5 20V11 M12 20V5 M19 20v-6",
    training: "M4 6h16v12H4z M8 10h8 M8 14h5",
    waste: "M12 3l9 16H3z M12 10v4 M12 17v.5",
    plus: "M12 5v14 M5 12h14",
    invite: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M18 8v6 M15 11h6"
};

const MANAGER_SECTIONS: Section[] = [
    { id: "home", label: "Home", to: "/", icon: ICONS.home, pages: [], match: [] },
    {
        id: "recipes", label: "Recipes", to: "/recipes", icon: ICONS.recipes,
        pages: [
            { to: "/recipes", label: "All recipes" },
            { to: "/menus", label: "Menus" },
            { to: "/prep", label: "Prep list" },
            { to: "/events", label: "Events" },
            { to: "/ingredients", label: "Ingredients" },     // what recipes are made of (Products, in Stock, is what you buy)
            { to: "/training", label: "Training" }
        ],
        match: ["/hub/recipes", "/recipes", "/menus", "/prep", "/events", "/ingredients", "/training"]
    },
    {
        id: "stock", label: "Stock", to: "/inventory", icon: ICONS.stock,
        pages: [
            { to: "/inventory", label: "Inventory" },
            { to: "/products", label: "Products" },
            { to: "/orders", label: "Orders" },
            { to: "/invoices", label: "Invoices" },
            { to: "/vendors", label: "Vendors" },
            { to: "/waste", label: "Waste" }
        ],
        match: ["/hub/stock", "/inventory", "/products", "/catalog", "/orders", "/invoices", "/vendors", "/waste"]
    },
    {
        id: "numbers", label: "Numbers", to: "/dashboard", icon: ICONS.numbers,
        pages: [
            { to: "/dashboard", label: "Overview" },
            { to: "/week", label: "Your week" },
            { to: "/menu-engineering", label: "Menu engineering" },
            { to: "/all-places", label: "All locations" },
            { to: "/reports", label: "Variance" },
            { to: "/sales", label: "Sales" }
        ],
        match: ["/hub/numbers", "/dashboard", "/week", "/menu-engineering", "/all-places", "/reports", "/sales"]
    }
];

// My recipes: someone's own book
const MINE_SECTIONS: Section[] = [
    MANAGER_SECTIONS[0],
    {
        id: "recipes", label: "Recipes", to: "/recipes", icon: ICONS.recipes,
        pages: [{ to: "/recipes", label: "All recipes" }, { to: "/menus", label: "Menus" }],
        match: ["/recipes", "/menus"]
    }
];

// An old shared recipe book: the recipe list is the whole Recipes section
const FAMILY_SECTIONS: Section[] = [
    MANAGER_SECTIONS[0],
    {
        id: "recipes", label: "Recipes", to: "/recipes", icon: ICONS.recipes,
        pages: [{ to: "/recipes", label: "All recipes" }, { to: "/menus", label: "Menus" }],
        match: ["/recipes", "/menus"]
    }
];

const STAFF_SECTIONS: Section[] = [
    { id: "home", label: "Home", to: "/", icon: ICONS.home, pages: [], match: [] },
    { id: "staff-recipes", label: "Recipes", to: "/recipes", icon: ICONS.recipes,
        pages: [{ to: "/recipes", label: "All recipes" }, { to: "/menus", label: "Menus" }, { to: "/prep", label: "Prep list" }], match: ["/recipes", "/menus", "/prep"] },
    { id: "staff-training", label: "Training", to: "/training", icon: ICONS.training, pages: [], match: ["/training"] }
];

// Icons for each page in the logo's menu (a page without one uses its section's)
export const PAGE_ICONS: Record<string, string> = {
    "/recipes": ICONS.recipes,
    "/menus": "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4",
    "/ingredients": "M7 3h10 M9 3v5l-4 10a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3L15 8V3 M7 14h10",
    "/training": ICONS.training,
    "/inventory": "M8 4h8v3H8z M6 5H5v16h14V5h-1 M9 12l2 2 4-4",
    "/products": ICONS.stock,
    "/orders": "M3 4h2l2.4 11h10.2L20 7H6.2 M9 20a1 1 0 1 0 0-.01 M17 20a1 1 0 1 0 0-.01",
    "/invoices": "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6 M9 16h3",
    "/vendors": "M2 7h11v9H2z M13 10h4l3 3v3h-7 M6 19a1.5 1.5 0 1 0 0-.01 M17 19a1.5 1.5 0 1 0 0-.01",
    "/waste": "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
    "/dashboard": ICONS.numbers,
    "/reports": "M4 19h16 M7 15l4-4 3 3 5-6",
    "/sales": "M12 3v18 M16 7H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8",
    "/prep": "M9 4h6v3H9z M6 6h12v15H6z M9 12l2 2 4-4 M9 18h6",
    "/menu-engineering": "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
    "/all-places": "M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.5-6 10-6 10z M12 9a1.5 1.5 0 1 0 0 .01",
    "/week": "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",
    "/events": "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M12 13v4 M10 15h4"
};

// The logo's menu: every page, grouped by section, with icons (like a sidebar)
//     Home on top · one group per section (tap the heading to fold it) · Settings at the bottom
function NavMenu({ sections, home, extras = [], onClose }: { sections: Section[]; home: string | null; extras?: { to: string; label: string; icon: string }[]; onClose: () => void }) {
    const location = useLocation();
    const session = useSession();
    const navigate = useNavigate();
    // Other places I'm in, and My recipes (made the first time it's opened)
    const others = session.mode === "ready" ? session.places.filter((b) => b.id !== session.place?.id && !b.personal) : [];
    const inMine = session.place?.personal === true;
    async function go(open: () => Promise<unknown>) {
        onClose();
        if (!(await okToLeave())) return;       // a recipe with unsaved changes
        await sendNow();
        navigate("/");
        await open();
    }
    const [folded, setFolded] = useState<Set<string>>(new Set());
    const here = (to: string) => to === "/" ? location.pathname === "/" : location.pathname === to || location.pathname.startsWith(to + "/");
    const fold = (id: string) => {
        const next = new Set(folded);
        if (next.has(id)) next.delete(id); else next.add(id);
        setFolded(next);
    };
    const item = (to: string, label: string, icon: string) => (
        <Link key={to} to={to} className={"nav-item" + (here(to) ? " here" : "")} onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
            <span>{t(label)}</span>
        </Link>
    );

    // Escape closes it
    useEffect(() => {
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    }, [onClose]);

    return (
        <>
            <div className="nav-backdrop" onClick={onClose} />
            <nav className="nav-menu" aria-label={t("All pages")}>
                <div className="nav-scroll">
                    {home && <div className="nav-home">{item(home, "Home", ICONS.home)}{extras.map((e) => item(e.to, e.label, e.icon))}</div>}
                    {sections.filter((s) => s.id !== "home").map((section) => section.pages.length === 0 ? (
                        <div key={section.id} className="nav-group">{item(section.to, section.label, section.icon)}</div>
                    ) : (
                        <div key={section.id} className="nav-group">
                            <button className="nav-head" aria-expanded={!folded.has(section.id)} onClick={() => fold(section.id)}>
                                <span>{t(section.label)}</span>
                                <span className={"nav-chevron" + (folded.has(section.id) ? " folded" : "")} aria-hidden="true">⌃</span>
                            </button>
                            <Fold open={!folded.has(section.id)}>{section.pages.map((page) => item(page.to, page.label, PAGE_ICONS[page.to] ?? section.icon))}</Fold>
                        </div>
                    ))}
                    {/* At the bottom: your other locations, then your own recipes (kept apart from this place's pages) */}
                    {session.mode === "ready" && (
                        <div className="nav-places">
                            {(others.length > 0 || inMine) && <span className="nav-group-label">{inMine ? t("Your locations") : t("Your other locations")}</span>}
                            {others.map((b) => (
                                <button key={b.id} className="nav-item" onClick={() => void go(() => switchPlace(b.id))}>
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10l8-6 8 6v10H4z M10 20v-5h4v5" /></svg>
                                    <span>{b.name}</span>
                                </button>
                            ))}
                            {inMine && others.length === 0 && (
                                <Link to="/places/new" className="nav-item nav-add-place" onClick={onClose}>
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14 M5 12h14" /></svg>
                                    <span>{t("Join a team or open a location")}</span>
                                </Link>
                            )}
                            {!inMine && (
                                <>
                                    <span className="nav-group-label">{t("Your recipes")}</span>
                                    <button className="nav-item nav-mine" onClick={() => void go(openMyRecipes)}>
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z M9 3v18 M12 8h3" /></svg>
                                        <span className="handwritten">{t("My recipes")}</span>
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
                <div className="nav-foot">
                    {item("/account", "Settings", GEAR)}
                </div>
            </nav>
        </>
    );
}

// ===== Phone tabs =====
// Four per role (the round search button is the fifth thing down there)
interface Tab { id: string; label: string; to: string; icon: BoldName; match: string[] }

function phoneTabs(sections: Section[], runs: boolean, staff: boolean, bookOnly: boolean): Tab[] {
    const home: Tab = { id: "home", label: "Home", to: "/", icon: "home", match: [] };
    // Staff: what they use on a shift, each one tap
    if (staff) {
        return [
            home,
            { id: "tonight", label: "Tonight", to: "/tonight", icon: "tonight", match: ["/tonight"] },
            { id: "recipes", label: "Recipes", to: "/hub/recipes", icon: "recipes", match: ["/hub/recipes", "/recipes", "/menus", "/prep"] },
            { id: "training", label: "Training", to: "/training", icon: "training", match: ["/training"] }
        ];
    }
    // A recipe book: Home and its recipes
    if (bookOnly) return sections.map((s) => ({ id: s.id, label: s.label, to: s.to, icon: s.id === "home" ? "home" : "recipes", match: s.match }));
    // Managers and owners: each section tab opens its hub
    const hub = (id: SectionId, icon: BoldName): Tab | null => {
        const s = sections.find((x) => x.id === id);
        return s ? { id, label: s.label, to: "/hub/" + id, icon, match: s.match } : null;
    };
    // A manager's fourth tab is Team; the owner's and GM's is Numbers (Team is in the logo's menu)
    const fourth = !runs
        ? { id: "team", label: "Team", to: "/team", icon: "team" as BoldName, match: ["/team"] }
        : hub("numbers", "numbers");
    return [home, hub("recipes", "recipes"), hub("stock", "stock"), fourth].filter((t): t is Tab => t !== null);
}

function tabOf(path: string, tabs: Tab[]): Tab | null {
    if (path === "/") return tabs[0] ?? null;
    return tabs.find((t) => t.match.some((m) => path === m || path.startsWith(m + "/"))) ?? null;
}

function sectionOf(path: string, sections: Section[]): Section | null {
    if (path === "/") return sections.find((s) => s.id === "home") ?? null;
    return sections.find((s) => s.match.some((m) => path === m || path.startsWith(m + "/"))) ?? null;
}

function Icon({ d, size = 24 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {d.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
        </svg>
    );
}

export default function Layout() {
    const location = useLocation();
    const session = useSession();
    const data = useDb();
    const role = session.place?.role ?? null;
    const placeId = session.place?.id ?? "local";
    const prefs = useSetupPrefs(placeId);
    const recipesOnly = useRecipesOnly();
    const personal = usePersonalBook();
    const [sheet, setSheet] = useState<"actions" | "invite" | null>(null);
    useScrollMemory();
    const [navOpen, setNavOpen] = useState(false);      // the logo's menu of every page
    const askingAi = useAsking();                       // a first scan is waiting for an OK (cloud/aiConsent.ts)
    const [calling, setCalling] = useState(false);      // the round button opened Call it

    // WHEN the page changes, close any open sheet
    useEffect(() => setSheet(null), [location.pathname]);

    // The place's own color and logo (data/brand.ts): on while it's open, off when it isn't
    const brand = placeBrand(data, usePlan().isPro);
    useEffect(() => {
        applyBrand(brand.color);
        return () => applyBrand("agave");
    }, [brand.color]);

    // Phones only play sound after a tap: unlock it on the first one
    useEffect(() => {
        const unlock = () => unlockSound();
        window.addEventListener("pointerdown", unlock, { passive: true });
        return () => window.removeEventListener("pointerdown", unlock);
    }, []);

    // A one-time message from signing in (like "You joined Shady's Corner")
    useEffect(() => {
        if (session.notice) {
            toast(session.notice, { tone: /doesn't work|can't|ya no funciona/.test(session.notice) ? "warn" : "good", sound: "success" });
            clearNotice();
        }
    }, [session.notice]);

    const staff = role === "staff";
    // Staff: no copying house recipes (typing in boxes still works)
    useEffect(() => {
        if (!staff) return;
        const block = (e: Event) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("input, textarea, [contenteditable=true]")) return;
            e.preventDefault();
        };
        document.addEventListener("copy", block);
        document.addEventListener("cut", block);
        document.addEventListener("dragstart", block);
        return () => {
            document.removeEventListener("copy", block);
            document.removeEventListener("cut", block);
            document.removeEventListener("dragstart", block);
        };
    }, [staff]);

    const unlocked = unlockedTabs(data, prefs.showAll);
    const all = staff ? STAFF_SECTIONS : personal ? MINE_SECTIONS : recipesOnly ? FAMILY_SECTIONS : MANAGER_SECTIONS;
    const current = sectionOf(location.pathname, all);
    // A locked section still shows while you're on one of its pages
    const unlockedSections = all.filter((s) =>
        (s.id !== "stock" || unlocked.stock || current?.id === "stock") &&
        (s.id !== "numbers" || unlocked.numbers || current?.id === "numbers"));
    // "All locations" only once you run more than one
    const multi = placesIManage(session.places).length > 1;
    const sections = multi ? unlockedSections : unlockedSections.map((s) => s.id === "numbers" ? { ...s, pages: s.pages.filter((p) => p.to !== "/all-places") } : s);
    // Family places: the owner invites (everyone joins able to add recipes)
    const canInvite = session.mode === "ready" && !staff && !personal && (!recipesOnly || role === "owner");
    const teamSize = useTeamSize(session.place?.id ?? null, canInvite, location.pathname);
    // While the team is small, the Invite button says so (an icon alone is easy to miss)
    const inviteLoud = teamSize !== null && teamSize < SMALL_TEAM;
    const tabs = phoneTabs(sections, canRun(session.place), staff, personal || recipesOnly);
    const currentTab = tabOf(location.pathname, tabs);
    // Scan: managers and owners; a recipe book only scans recipes, so it goes straight there
    const scanTo = staff ? null : personal || recipesOnly ? "/recipes/scan" : "/scan";
    const onHome = location.pathname === "/";
    // Everyone at a location gets Team, staff too (they only see names and roles there). Recipe books don't
    const showTeam = !personal && !recipesOnly;
    // The logo's menu also has Tonight, and Team (no longer a tab for owners)
    const menuExtras = personal || recipesOnly ? [] : [
        { to: "/tonight", label: "Tonight", icon: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5" },
        ...(showTeam ? [{ to: "/team", label: "Team", icon: MENU_ICONS.people }] : [])
    ];


    return (
        <div className={"app" + (staff ? " house-locked" : "") + (personal ? " personal-book" : "") + (location.pathname === "/scan" ? " task-page" : "")}>
            {staff && <p className="print-blocked">{t("House recipes stay with the bar, so they can't be printed from a staff account.")}</p>}
            <header className="topbar no-print">
                {/* The logo opens a menu of every page */}
                <button className="brand brand-button" aria-expanded={navOpen} aria-label={t("All pages")} onClick={() => setNavOpen(!navOpen)}>
                    {brand.logo
                        ? <img className="brand-logo" src={brand.logo} alt={session.place?.name ?? "Your location"} />
                        : <><BrandMark />Agave</>}
                    <span className="brand-caret" aria-hidden="true">⌄</span>
                </button>
                <Presence>{navOpen && <NavMenu sections={sections} home="/" extras={menuExtras} onClose={() => setNavOpen(false)} />}</Presence>
                {session.mode === "ready" && <PlaceName session={session} />}
                <div className="topbar-right">
                    {session.mode === "ready" && <SyncBadge session={session} />}
                    {/* Scan first, filled green: the main thing to do from here */}
                    {onHome && scanTo && (
                        <Link to={scanTo} className="icon-circle scan-button" aria-label={t("Scan something in")} title={t("Scan something in")}>
                            <BoldIcon name="scan" size={22} />
                        </Link>
                    )}
                    {onHome && canInvite && (
                        inviteLoud ? (
                            <button className="invite-pill" aria-label={t("Invite")} onClick={() => setSheet("invite")}>
                                <BoldIcon name="invite" size={18} /><span className="invite-word">{t("Invite")}</span>
                            </button>
                        ) : (
                            <button className="icon-circle" aria-label={recipesOnly ? t("Invite people") : t("Invite your team")} title={recipesOnly ? t("Invite people") : t("Invite your team")} onClick={() => setSheet("invite")}>
                                <BoldIcon name="invite" size={20} />
                            </button>
                        )
                    )}
                    <ProfileMenu session={session} recipesOnly={recipesOnly} />
                </div>
            </header>

            <nav className="sidebar no-print" aria-label={t("Sections")}>
                <button className="sidebar-add" onClick={() => setSheet("actions")}>
                    <Icon d={ICONS.plus} size={18} /> {t("Add or scan")}
                </button>
                {sections.map((section) => (
                    <div className="nav-section" key={section.id}>
                        <NavLink to={section.to} end={section.id === "home"} className={"nav-link nav-head" + (current?.id === section.id ? " in-section" : "")}>
                            <Icon d={section.icon} size={20} />{t(section.label)}
                        </NavLink>
                        {section.pages.length > 1 && section.pages.map((p) => (
                            <NavLink key={p.to} to={p.to} className="nav-link nav-sub">{t(p.label)}</NavLink>
                        ))}
                        {/* Team goes right under Home, the same as in the logo's menu, so it shows without scrolling */}
                        {section.id === "home" && showTeam && (
                            <NavLink to="/team" className={({ isActive }) => "nav-link nav-head" + (isActive ? " in-section" : "")}>
                                <Icon d={MENU_ICONS.people} size={20} />{t("Team")}
                            </NavLink>
                        )}
                    </div>
                ))}
            </nav>

            <main className="content">
                {session.demo && cloudEnabled && (
                    <div className="demo-banner no-print">
                        <span>{t("You're trying Agave without an account. Everything stays in this browser.")}</span>
                        <button className="secondary" onClick={leaveDemo}>{t("Sign in to save and share")}</button>
                    </div>
                )}
                {session.mode === "ready" && session.sync.state === "error" && (
                    <p className="sync-message error no-print" role="alert">{session.sync.message}</p>
                )}
                {/* The device is full. Not while sending: a moment later it's on the server and there's nothing to warn about */}
                {session.mode === "ready" && session.sync.warning && session.sync.state !== "saving" && session.sync.state !== "loading" && (
                    <p className="sync-message error no-print" role="alert">{session.sync.warning}</p>
                )}
                {session.mode === "local" && couldNotSave() && (
                    <p className="sync-message error no-print" role="alert">{t("This device is out of space, so your latest changes aren't saved. They'll be gone if you close Agave.")}</p>
                )}
                {canOpen(location.pathname, role) ? <Outlet /> : <NotAllowed />}
            </main>

            {/* Phones: what's new above the tabs, the tabs floating, and the round button that opens Call it (CallIt.tsx) */}
            <CallIt staff={staff} onAdd={() => setSheet("actions")} onInvite={canInvite ? () => setSheet("invite") : undefined}
                opened={calling} onClosed={() => setCalling(false)} />
            <nav className="tabbar floating no-print" aria-label={t("Main menu")}>
                <div className="tab-capsule">
                    {tabs.map((tab) => (
                        <NavLink key={tab.id} to={tab.to} end={tab.id === "home"} className={"tab-link" + (currentTab?.id === tab.id ? " active" : "")}>
                            <BoldIcon name={tab.icon} />{t(tab.label)}
                        </NavLink>
                    ))}
                </div>
                <button className="tab-add" aria-label={t("Call it: find a recipe, 86 something, add or scan")} onClick={() => setCalling(true)}>
                    <BoldIcon name="search" size={25} />
                </button>
            </nav>

            <Toasts />
            <Presence>{askingAi !== null && <AiConsentSheet userId={askingAi} />}</Presence>
            <SpecStamper />
            <Presence>{sheet === "actions" && <ActionSheet staff={staff} recipesOnly={recipesOnly} canInvite={canInvite} onInvite={() => setSheet("invite")} onClose={() => setSheet(null)} />}</Presence>
            <Presence>
                {sheet === "invite" && (
                    <Sheet title={t("Share recipes")} onClose={() => setSheet(null)}>
                        <InviteCard compact />
                    </Sheet>
                )}
            </Presence>
        </div>
    );
}



function ActionSheet({ staff, recipesOnly, canInvite, onInvite, onClose }: { staff: boolean; recipesOnly: boolean; canInvite: boolean; onInvite: () => void; onClose: () => void }) {
    const navigate = useNavigate();
    const location = useLocation();
    const go = (to: string) => { onClose(); navigate(to); };
    const scanTile = { title: t("Scan recipes"), sub: t("Pages from a book or a card"), icon: "M5 4h10l4 4v12H5z M9 12h6 M9 16h6", run: () => go("/recipes/scan") };
    const newTile = { title: t("New recipe"), sub: recipesOnly ? t("Type one in") : t("Blank, or from a classic"), icon: ICONS.plus, run: () => go(startNewRecipe()) };
    // Inviting someone, said as what it's for: sharing the recipes
    const shareTile = { title: t("Share recipes"), sub: recipesOnly ? t("Invite a friend") : t("Invite a team member"), icon: ICONS.invite, run: onInvite };
    const spillTile = { title: t("Something spilled"), sub: t("Log waste or a spill"), icon: ICONS.waste, run: () => go("/waste") };
    // Feedback, remembering which page it came from (fills out the grid, too)
    const feedbackTile = { title: t("Send feedback"), sub: t("Ideas, bugs, anything"), icon: "M4 5h16v11H9l-5 4z M8 9.5h8 M8 12.5h5", run: () => { onClose(); navigate("/feedback", { state: { from: location.pathname } }); } };
    const wasteScanTile = { title: t("Scan the waste log"), sub: t("The paper sheet by the well"), icon: "M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5", pro: true, run: () => go("/waste/scan") };
    const tiles: { title: string; sub: string; icon: string; pro?: boolean; run: () => void }[] = recipesOnly && !staff
        ? [
            scanTile,
            newTile,
            ...(canInvite ? [shareTile] : []),
            feedbackTile
        ]
        : staff
        ? [
            { title: t("86 something"), sub: t("It ran out"), icon: "M5 5l14 14 M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", run: () => go("/tonight?eightySix=1") },
            spillTile,
            { title: t("Practice specs"), sub: t("A quick quiz"), icon: ICONS.training, run: () => go("/training") },
            feedbackTile
        ]
        : [
            { title: t("Count"), sub: t("Pick up where you left off"), icon: ICONS.stock, run: () => go("/inventory") },
            canInvite ? shareTile : spillTile,
            scanTile,
            newTile,
            { title: t("Order"), sub: t("Agave suggests what"), icon: "M3 7h11v9H3z M14 10h4l3 3v3h-7", run: () => go("/orders") },
            wasteScanTile,
            ...(canInvite ? [spillTile] : []),
            feedbackTile
        ];
    return (
        <Sheet title={recipesOnly ? t("Add a recipe") : t("What's happening?")} onClose={onClose}>
            {!staff && !recipesOnly && (
                <button className="action-hero" onClick={() => go("/invoices/scan")}>
                    <span className="action-hero-icon"><Icon d={SCAN_ICON} size={26} /></span>
                    <span><strong>{t("A delivery came in")} <ProMark /></strong><span>{t("Scan the invoice")}</span></span>
                </button>
            )}
            <div className="action-grid">
                {tiles.map((tile) => (
                    <button key={tile.title} className="action-tile" onClick={tile.run}>
                        <span className="action-icon"><Icon d={tile.icon} size={22} /></span>
                        <strong>{tile.title}{tile.pro && <> <ProMark /></>}</strong>
                        <span>{tile.sub}</span>
                    </button>
                ))}
            </div>
        </Sheet>
    );
}


// ===== Top bar pieces =====

// The open location's name (computers). Switching places is on the Account page.
function PlaceName({ session }: { session: Session }) {
    if (session.place?.personal) return <span className="bar-name handwritten">{t("My recipes")}</span>;
    return <span className="bar-name">{session.place?.name}</span>;
}

// A dot and a word: is everything on the server?
function SyncBadge({ session }: { session: Session }) {
    const { state, pending, message } = session.sync;
    const labels = {
        loading: t("Loading…"),
        saved: t("Saved"),
        saving: t("Saving…"),
        offline: pending > 0 ? t("Offline · {n} waiting", { n: pending }) : t("Offline"),
        error: t("Saved")
    };
    return (
        <span className={"sync-badge " + state} title={message || t("Changes are saved to your account")} role="status">
            <span className="sync-dot" aria-hidden="true" />{labels[state]}
        </span>
    );
}

// Who's signed in (tap for Account), the team, feedback, Settings (the Account page), sign out
const MENU_ICONS = {
    people: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5 M16 5a3 3 0 0 1 0 6 M18 14c2 .7 3.5 3 3.5 6",
    feedback: "M4 5h16v11H9l-5 4z M8 9.5h8 M8 12.5h5",
    settings: GEAR,
    place: "M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11z M12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5",
    signOut: "M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10"
};

function ProfileMenu({ session, recipesOnly }: { session: Session; recipesOnly: boolean }) {
    const [open, setOpen] = useState(false);
    const location = useLocation();
    useEffect(() => setOpen(false), [location.pathname]);
    const ready = session.mode === "ready";

    // Signing out wipes this device's copy, so warn if changes haven't reached the server
    async function out() {
        if (!(await okToLeave())) return;       // a recipe with unsaved changes
        await sendNow();
        const waiting = currentSession().sync.pending;
        if (waiting > 0 && !confirm(t("{n} changes haven't been sent yet (no connection). Sign out and lose them?", { n: waiting }))) return;
        await signOut();
    }

    return (
        <div className="account">
            <button className="account-button" aria-label={t("Profile and settings")} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
                {ready ? <Avatar url={session.profile.avatar} name={session.name} email={session.email} size={34} /> : <Icon d="M12 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" size={20} />}
            </button>
            <Presence>
                {open && (
                    <div className="account-menu" role="menu">
                        {ready && (
                            <>
                                {/* Who and where: tap it for the Account page */}
                                <Link to="/account" role="menuitem" className="menu-who" onClick={() => setOpen(false)}>
                                    <span className="account-email">{session.email}</span>
                                    {/* The pin says: this is the location you're in right now */}
                                    {session.place && <span className="muted small menu-where"><Icon d={MENU_ICONS.place} size={14} /><span>{session.place.name}</span></span>}
                                </Link>
                                <div className="menu-rule" />
                                <Link to="/team" role="menuitem" className="menu-item" onClick={() => setOpen(false)}><Icon d={MENU_ICONS.people} size={18} />{recipesOnly ? t("People") : t("Team")}</Link>
                            </>
                        )}
                        <Link to="/feedback" state={{ from: location.pathname }} role="menuitem" className="menu-item" onClick={() => setOpen(false)}>
                            <Icon d={MENU_ICONS.feedback} size={18} />{t("Send feedback")}
                        </Link>
                        <Link to="/account" role="menuitem" className="menu-item" onClick={() => setOpen(false)}><Icon d={MENU_ICONS.settings} size={18} />{t("Settings")}</Link>
                        {ready && (
                            <button className="link-button menu-item" role="menuitem" onClick={() => void out()}>
                                <Icon d={MENU_ICONS.signOut} size={18} />{t("Sign out")}
                            </button>
                        )}
                        {session.demo && cloudEnabled && <button className="link-button" role="menuitem" onClick={leaveDemo}>{t("Sign in")}</button>}
                    </div>
                )}
            </Presence>
        </div>
    );
}

function NotAllowed() {
    return (
        <div className="page">
            <h1>{t("Managers only")}</h1>
            <p className="muted">{t("Your account can see the recipes and menus shared with staff, train, do the prep list and log waste. Ask a manager if you need more.")}</p>
            <p><Link to="/recipes">{t("Go to recipes")}</Link></p>
        </div>
    );
}
