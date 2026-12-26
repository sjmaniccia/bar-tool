// ===== main.tsx =====
// Starts the app: sets up the pages (routes) and draws the app into <div id="root">.
//
// Each page has its own address after the #, so Back, bookmarks and refresh all work:
//     #/                 Dashboard
//     #/recipes          Recipe list
//     #/recipes/<id>     One recipe
//     ...and the same pattern for products, ingredients, vendors, counts, orders, invoices, menus, sales
//     #/reports          Variance report (what was sold vs what was used)
//     #/waste            Waste log
//     #/data             Backup, exports, products import
//     #/training         Flashcards and quizzes from your recipes
//     #/menus/classics   Classics: a menu of drinks to start from
//     #/catalog          Bottle catalog: tick what you carry, add it all
//     #/recipes/print    Picked recipes as spec cards, to print
//     #/team             Team members and invites (signed in)
//     #/team/<id>        One person: contact info, role, remove
// The # keeps everything on one real page, which GitHub Pages needs.

import { isNative, startNative } from "./native";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CookView from "./pages/CookView";
import PrepList from "./pages/PrepList";
import MenuEngineering from "./pages/MenuEngineering";
import Places from "./pages/Places";
import Pitch from "./pages/Pitch";
import { createHashRouter, Navigate, useLocation, useParams } from "react-router";
import { RouterProvider } from "react-router/dom";
import Gate from "./components/Gate";
import { FreshForPlace, NeedsPlace } from "./components/NeedsPlace";
import Dashboard from "./pages/Dashboard";
import RecipesList from "./pages/RecipesList";
import RecipeDetail from "./pages/RecipeDetail";
import BringRecipes from "./pages/BringRecipes";
import Catalog from "./pages/Catalog";
import ProductsList from "./pages/ProductsList";
import ProductDetail from "./pages/ProductDetail";
import IngredientsList from "./pages/IngredientsList";
import IngredientDetail from "./pages/IngredientDetail";
import AllergenCheck from "./pages/AllergenCheck";
import VendorsList from "./pages/VendorsList";
import VendorDetail from "./pages/VendorDetail";
import CountsList from "./pages/CountsList";
import CountDetail from "./pages/CountDetail";
import OrdersList from "./pages/OrdersList";
import OrderDetail from "./pages/OrderDetail";
import ScanInvoice from "./pages/ScanInvoice";
import Home from "./pages/Home";
import Scan from "./pages/Scan";
import Hub from "./pages/Hub";
import Tonight from "./pages/Tonight";
import ScanRecipes from "./pages/ScanRecipes";
import TypeRecipe from "./pages/TypeRecipe";
import InvoicesList from "./pages/InvoicesList";
import InvoiceDetail from "./pages/InvoiceDetail";
import MenusList from "./pages/MenusList";
import { EventDetail, EventsList } from "./pages/Events";
import Week from "./pages/Week";
import MenuDetail from "./pages/MenuDetail";
import SpecBook from "./pages/SpecBook";
import SalesList from "./pages/SalesList";
import SalesDetail from "./pages/SalesDetail";
import VarianceReport from "./pages/VarianceReport";
import WasteLog from "./pages/WasteLog";
import DataPage from "./pages/DataPage";
import Training from "./pages/Training";
import Classics from "./pages/Classics";
import Setup from "./pages/Setup";
import PrintRecipes from "./pages/PrintRecipes";
import Team from "./pages/Team";
import TeamMember from "./pages/TeamMember";
import Account, { AccountSection } from "./pages/Account";
import Upgrade from "./pages/Upgrade";
import { ProPage } from "./components/Pro";
import PlaceSettings from "./pages/PlaceSettings";
import RestorePlace from "./pages/RestorePlace";
import Feedback from "./pages/Feedback";
import NewPlace from "./pages/NewPlace";
import ScanWaste from "./pages/ScanWaste";
import { openAt, startSession } from "./cloud/session";
import NotFound from "./pages/NotFound";
// The fonts are bundled with the app (no outside requests): DM Sans for everything,
// IM Fell English for the recipe names set big behind the Recipes title
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/im-fell-english/400-italic.css";   // the old menu-board type (Recipes header box)
import "@fontsource/roboto/500.css";      // the Google button's font (its branding rules)
import "@fontsource/caveat/600.css";      // handwriting, for "My recipes"
import "@fontsource/caveat/700.css";
import "./styles.css";
import { applySavedTheme, currentTheme } from "./theme";
import { applyTextSize } from "./textSize";
import { applyLanguage } from "./language";
import { keepTaps, smoothPages } from "./smooth";
import { onPushTapped } from "./cloud/push";
import { catchSquareReturn } from "./cloud/squareReturn";

// Show a saved light/dark choice, language and text size before the first draw (no flash)
applySavedTheme();
applyLanguage();
applyTextSize();

// Check who's signed in (does nothing if no Supabase project is set up)
catchSquareReturn();
startSession();
startNative(currentTheme() === "dark");
onPushTapped((placeId, path) => void openAt(placeId, path));

// Register the service worker so the app opens offline and can be installed
//     Only in the built app: during `npm run dev` it would cache files you're still editing
//     Not in the iPhone app: its files are already on the phone
if (import.meta.env.PROD && !isNative && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch((error) => console.log("Offline mode unavailable:", error));
    });
}

// Brought here by someone's invite (pages/Pitch.tsx): remember who, so they can be thanked
// FIXME: send it to the server with the first location this person makes (needs a referrals table)
try {
    const ref = new URLSearchParams(location.search).get("ref");
    if (ref) localStorage.setItem("agave.ref", ref);
} catch {
    // storage blocked: no thank-you, nothing else breaks
}

// An old /counts/:countId link: the same count at its new address, keeping ?scan=1 and the like
function OldCount() {
    const { countId } = useParams();
    const { search } = useLocation();
    return <Navigate to={"/inventory/" + countId + search} replace />;
}

const router = createHashRouter([
    {
        path: "/",
        element: <Gate />,                   // sign-in screens, or the sidebar + header around every page
        children: [
            { index: true, element: <Home /> },   // four big tiles, and one line for what's next
            { path: "setup", element: <NeedsPlace><Setup /></NeedsPlace> },         // getting a location set up, a step at a time
            // Pages that belong to a location: a recipe book gets "join a location" instead (NeedsPlace)
            { path: "tonight", element: <NeedsPlace><Tonight /></NeedsPlace> },     // pre-shift notes, the 86 list, who's on
            { path: "scan", element: <Scan /> },                // "What are you scanning?" (the top bar's Scan button)
            { path: "hub/:section", element: <Hub /> },         // Recipes, Stock, Numbers: every page as a card (Stock and Numbers need a location)
            { path: "dashboard", element: <NeedsPlace><Dashboard /></NeedsPlace> },
            { path: "recipes", element: <RecipesList /> },
            { path: "recipes/scan", element: <FreshForPlace><ScanRecipes /></FreshForPlace> },
            { path: "recipes/bring", element: <NeedsPlace><FreshForPlace><BringRecipes /></FreshForPlace></NeedsPlace> },     // from My recipes into this location
            { path: "recipes/type", element: <FreshForPlace><TypeRecipe /></FreshForPlace> },     // "Type one in", in Spanish
            { path: "recipes/print", element: <PrintRecipes /> },
            { path: "recipes/:recipeId", element: <RecipeDetail /> },
            { path: "recipes/:recipeId/cook", element: <CookView /> },      // full screen, for making it
            { path: "prep", element: <NeedsPlace><PrepList /></NeedsPlace> },
            { path: "menu-engineering", element: <NeedsPlace><ProPage feature="menu"><MenuEngineering /></ProPage></NeedsPlace> },
            { path: "all-places", element: <NeedsPlace><ProPage feature="places"><Places /></ProPage></NeedsPlace> },
            { path: "pitch", element: <Pitch /> },              // "Bring Agave to work": an invite for your manager            // all your locations side by side   // :recipeId is filled from the address
            { path: "products", element: <NeedsPlace><ProductsList /></NeedsPlace> },
            { path: "catalog", element: <NeedsPlace><Catalog /></NeedsPlace> },     // common bottles, to tick and add
            { path: "products/:productId", element: <NeedsPlace><ProductDetail /></NeedsPlace> },
            { path: "ingredients", element: <IngredientsList /> },
            { path: "ingredients/allergens", element: <AllergenCheck /> },      // every ingredient nobody has checked yet
            { path: "ingredients/:ingredientId", element: <IngredientDetail /> },
            { path: "vendors", element: <NeedsPlace><VendorsList /></NeedsPlace> },
            { path: "vendors/:vendorId", element: <NeedsPlace><VendorDetail /></NeedsPlace> },
            { path: "inventory", element: <NeedsPlace><CountsList /></NeedsPlace> },
            { path: "inventory/:countId", element: <NeedsPlace><CountDetail /></NeedsPlace> },
            // The old addresses, for saved links and older notifications
            { path: "counts", element: <Navigate to="/inventory" replace /> },
            { path: "counts/:countId", element: <OldCount /> },
            { path: "orders", element: <NeedsPlace><OrdersList /></NeedsPlace> },
            { path: "orders/:orderId", element: <NeedsPlace><OrderDetail /></NeedsPlace> },
            { path: "invoices", element: <NeedsPlace><InvoicesList /></NeedsPlace> },
            { path: "invoices/scan", element: <NeedsPlace><ProPage feature="invoices"><FreshForPlace><ScanInvoice /></FreshForPlace></ProPage></NeedsPlace> },
            { path: "invoices/:invoiceId", element: <NeedsPlace><InvoiceDetail /></NeedsPlace> },
            { path: "menus", element: <MenusList /> },
            { path: "menus/classics", element: <Classics /> },
            { path: "menus/:menuId", element: <MenuDetail /> },
            { path: "menus/:menuId/specs", element: <SpecBook /> },
            { path: "sales", element: <NeedsPlace><ProPage feature="sales"><SalesList /></ProPage></NeedsPlace> },
            { path: "events", element: <NeedsPlace><EventsList /></NeedsPlace> },
            { path: "events/:eventId", element: <NeedsPlace><EventDetail /></NeedsPlace> },
            { path: "week", element: <NeedsPlace><ProPage feature="weekly"><Week /></ProPage></NeedsPlace> },
            { path: "sales/:importId", element: <NeedsPlace><ProPage feature="sales"><SalesDetail /></ProPage></NeedsPlace> },
            { path: "reports", element: <NeedsPlace><ProPage feature="missing"><VarianceReport /></ProPage></NeedsPlace> },
            { path: "waste", element: <NeedsPlace><WasteLog /></NeedsPlace> },
            { path: "waste/scan", element: <NeedsPlace><ProPage feature="waste"><FreshForPlace><ScanWaste /></FreshForPlace></ProPage></NeedsPlace> },
            { path: "data", element: <DataPage /> },
            { path: "training", element: <NeedsPlace><Training /></NeedsPlace> },
            { path: "classics", element: <Navigate to="/menus/classics" replace /> },     // old address: it's a menu now
            { path: "specs", element: <Navigate to="/menus" replace /> },     // old address: spec sheets are now on each menu and recipe
            { path: "team", element: <NeedsPlace><Team /></NeedsPlace> },
            { path: "team/:userId", element: <NeedsPlace><TeamMember /></NeedsPlace> },
            { path: "upgrade", element: <Upgrade /> },                  // Agave Pro: the tab, trial, billing
            { path: "account", element: <Account /> },
            { path: "account/place/:placeId", element: <PlaceSettings /> },    // one location: details, team, leave, delete
            { path: "account/:section", element: <AccountSection /> },       // profile, emails, sounds, appearance, help, delete
            { path: "restore/:code", element: <RestorePlace /> },            // the link in the "sorry to see you go" email
            { path: "feedback", element: <Feedback /> },
            { path: "places/new", element: <NewPlace /> },
            { path: "*", element: <NotFound /> }
        ]
    }
]);

smoothPages(router);      // pages glide instead of jump
keepTaps();               // and a quick tap meanwhile still counts

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <RouterProvider router={router} />
    </StrictMode>
);
