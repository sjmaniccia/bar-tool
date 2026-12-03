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
//     #/classics         Classic cocktail library
//     #/recipes/print    Picked recipes as spec cards, to print
//     #/team             Team members, roles and invites (signed in)
// The # keeps everything on one real page, which GitHub Pages needs.

import { isNative, startNative } from "./native";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CookView from "./pages/CookView";
import PrepList from "./pages/PrepList";
import MenuEngineering from "./pages/MenuEngineering";
import Places from "./pages/Places";
import Pitch from "./pages/Pitch";
import { createHashRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import Gate from "./components/Gate";
import Dashboard from "./pages/Dashboard";
import RecipesList from "./pages/RecipesList";
import RecipeDetail from "./pages/RecipeDetail";
import ProductsList from "./pages/ProductsList";
import ProductDetail from "./pages/ProductDetail";
import IngredientsList from "./pages/IngredientsList";
import IngredientDetail from "./pages/IngredientDetail";
import VendorsList from "./pages/VendorsList";
import VendorDetail from "./pages/VendorDetail";
import CountsList from "./pages/CountsList";
import CountDetail from "./pages/CountDetail";
import OrdersList from "./pages/OrdersList";
import OrderDetail from "./pages/OrderDetail";
import ScanInvoice from "./pages/ScanInvoice";
import Home from "./pages/Home";
import Tonight from "./pages/Tonight";
import ScanRecipes from "./pages/ScanRecipes";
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
import PrintRecipes from "./pages/PrintRecipes";
import Team from "./pages/Team";
import Account, { AccountSection } from "./pages/Account";
import Upgrade from "./pages/Upgrade";
import { ProPage } from "./components/Pro";
import PlaceSettings from "./pages/PlaceSettings";
import RestorePlace from "./pages/RestorePlace";
import Feedback from "./pages/Feedback";
import NewPlace from "./pages/NewPlace";
import ScanWaste from "./pages/ScanWaste";
import { GroceryListPage, GroceryLists, NewGroceryList } from "./pages/Groceries";
import { startSession } from "./cloud/session";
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

// Show a saved light/dark choice and text size before the first draw (no flash)
applySavedTheme();
applyTextSize();

// Check who's signed in (does nothing if no Supabase project is set up)
startSession();
startNative(currentTheme() === "dark");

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

const router = createHashRouter([
    {
        path: "/",
        element: <Gate />,                   // sign-in screens, or the sidebar + header around every page
        children: [
            { index: true, element: <Home /> },   // the next setup step, or what needs you today
            { path: "tonight", element: <Tonight /> },          // pre-shift notes, the 86 list, who's on
            { path: "dashboard", element: <Dashboard /> },
            { path: "recipes", element: <RecipesList /> },
            { path: "recipes/scan", element: <ScanRecipes /> },
            { path: "recipes/print", element: <PrintRecipes /> },
            { path: "recipes/:recipeId", element: <RecipeDetail /> },
            { path: "recipes/:recipeId/cook", element: <CookView /> },      // full screen, for making it
            { path: "prep", element: <PrepList /> },
            { path: "menu-engineering", element: <ProPage feature="menu"><MenuEngineering /></ProPage> },
            { path: "all-places", element: <ProPage feature="places"><Places /></ProPage> },
            { path: "pitch", element: <Pitch /> },              // "Bring Agave to work": an invite for your manager            // all your locations side by side   // :recipeId is filled from the address
            { path: "products", element: <ProductsList /> },
            { path: "products/:productId", element: <ProductDetail /> },
            { path: "ingredients", element: <IngredientsList /> },
            { path: "ingredients/:ingredientId", element: <IngredientDetail /> },
            { path: "vendors", element: <VendorsList /> },
            { path: "vendors/:vendorId", element: <VendorDetail /> },
            { path: "counts", element: <CountsList /> },
            { path: "counts/:countId", element: <CountDetail /> },
            { path: "orders", element: <OrdersList /> },
            { path: "orders/:orderId", element: <OrderDetail /> },
            { path: "invoices", element: <InvoicesList /> },
            { path: "invoices/scan", element: <ProPage feature="invoices"><ScanInvoice /></ProPage> },
            { path: "invoices/:invoiceId", element: <InvoiceDetail /> },
            { path: "menus", element: <MenusList /> },
            { path: "menus/:menuId", element: <MenuDetail /> },
            { path: "menus/:menuId/specs", element: <SpecBook /> },
            { path: "sales", element: <ProPage feature="sales"><SalesList /></ProPage> },
            { path: "events", element: <EventsList /> },
            { path: "events/:eventId", element: <EventDetail /> },
            { path: "week", element: <ProPage feature="weekly"><Week /></ProPage> },
            { path: "sales/:importId", element: <ProPage feature="sales"><SalesDetail /></ProPage> },
            { path: "reports", element: <ProPage feature="missing"><VarianceReport /></ProPage> },
            { path: "waste", element: <WasteLog /> },
            { path: "waste/scan", element: <ProPage feature="waste"><ScanWaste /></ProPage> },
            { path: "data", element: <DataPage /> },
            { path: "training", element: <Training /> },
            { path: "classics", element: <Classics /> },
            { path: "specs", element: <Navigate to="/menus" replace /> },     // old address: spec sheets are now on each menu and recipe
            { path: "team", element: <Team /> },
            { path: "upgrade", element: <Upgrade /> },                  // Agave Pro: the tab, trial, billing
            { path: "account", element: <Account /> },
            { path: "account/place/:barId", element: <PlaceSettings /> },    // one location: details, team, leave, delete
            { path: "account/:section", element: <AccountSection /> },       // profile, emails, sounds, appearance, help, delete
            { path: "restore/:code", element: <RestorePlace /> },            // the link in the "sorry to see you go" email
            { path: "feedback", element: <Feedback /> },
            { path: "places/new", element: <NewPlace /> },
            { path: "groceries", element: <GroceryLists /> },
            { path: "groceries/new", element: <NewGroceryList /> },
            { path: "groceries/:id", element: <GroceryListPage /> },
            { path: "*", element: <NotFound /> }
        ]
    }
]);

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <RouterProvider router={router} />
    </StrictMode>
);
