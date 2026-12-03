// ===== types.ts =====
// The shape of every table, matching the ERD.
// TypeScript checks every use of these against this file, so a typo like
// recipe.yeildAmount is caught in the editor before the app ever runs.
// `string | null` means "a string, or null when there isn't one".

export interface Vendor {
    id: string;
    companyName: string;
    companyPhone: string;
    street: string;
    city: string;
    state: string;
    zip: string;
    repName: string;
    repPhone: string;
    repEmail: string;
    orderDays: string;     // "Tue & Fri", when they deliver
    notes: string;
}

// What a recipe asks for ("Vodka", "Lime juice")
export interface Ingredient {
    id: string;
    name: string;
    housePurchaseUnitId: string | null;   // the bar's chosen way to buy it...
    houseRecipeId: string | null;         // ...or the in-house recipe that makes it
    allergens?: string[];                 // confirmed by a manager; missing = guessed from the name (data/allergens.ts)
}

// e.g. Lemon: 1 each = 0.25 lb
export interface IngredientConversion {
    id: string;
    ingredientId: string;
    fromAmount: number;
    fromUnit: string;
    toAmount: number;
    toUnit: string;
}

// WHAT it is: "Tito's Handmade Vodka"
export interface Product {
    id: string;
    ingredientId: string | null;
    name: string;
    family: string;
    category: string;
    subcategory: string;
    producer: string;
    abv: number | null;
    notes: string;          // tasting notes and talking points for staff
}

// HOW it's packed: a 1.75 L bottle (inventory is counted in these)
export interface Format {
    id: string;
    productId: string;
    unitSize: number;
    sizeUnit: string;
    packaging: string;
    yieldPercent: number;
    par: number | null;    // how many of these (bottles, bags...) to keep on hand
    barcode: string;       // UPC on the bottle, for scanning during counts
}

// HOW you buy it: a case of 6 from RNDC (orders and prices use these)
export interface PurchaseUnit {
    id: string;
    formatId: string;
    vendorId: string | null;
    name: string;
    unitAmount: number;
    sku: string;
}

export interface PriceEntry {
    id: string;
    purchaseUnitId: string;
    amount: number;
    recordedAt: string;   // "2026-11-18T20:27:03.123Z" or "2026-11-10"
}

export type RecipeType = "Cocktail" | "Dish" | "Beer" | "Prep";

export interface Recipe {
    id: string;
    name: string;
    type: RecipeType;
    yieldAmount: number;
    yieldUnit: string;
    menuPrice: number | null;             // per serving; null = not sold
    producesIngredientId: string | null;  // the ingredient this prep recipe makes
    laborWage: number | null;             // $ per hour
    laborMinutes: number | null;          // minutes to make one batch
    glass: string;
    garnish: string;
    description: string;                  // the story behind it, for staff
    directions: string;                   // how to make it
    photo: string;                        // a picture of it: a web address, or "" for none
    createdBy: string;                    // who put it in (an account id), "" = before accounts or unknown
    staffCanSee?: boolean;                // false = managers only (missing = staff can see it)
    archived?: boolean;                   // retired: off the list, and staff can't see it
    specStamp?: SpecStamp;                // the spec staff learn, and when it last changed (data/practice.ts)
    prepPar?: number;                     // how much should be ready for service, in the yield unit (data/prep.ts); missing = no par
    sellLine?: string;                    // how a server describes it to a guest, in one or two sentences (data/selling.ts)
    pairsWith?: string[];                 // recipe ids to suggest with it ("try it with the fish tacos")
    copiedFrom?: { placeId: string; recipeId: string };   // sent from another location; sending again updates it (data/placeCopy.ts)
}

// What staff learn from a recipe, so a change can be shown: "Lime ¾ → 1 oz"
//     key = the build, glass and garnish as text (practice.ts specKey)
export interface SpecStamp {
    key: string;
    previous: string;       // the key before the last change ("" = never changed)
    changedAt: string;      // ISO time of that change ("" = never changed)
}

// One ingredient line: uses an ingredient OR a sub-recipe
export interface RecipeLine {
    id: string;
    recipeId: string;
    ingredientId: string | null;
    subRecipeId: string | null;
    choicePurchaseUnitId: string | null;  // overrides the house choice...
    choiceRecipeId: string | null;        // ...with a purchase unit or an in-house recipe
    amount: number;
    unit: string;               // "each" = a count: shown as "2 onions", never "2 each onions"
    countWord: string;          // what's counted, as written: "clove" (3 cloves garlic), "can"; "" = the thing itself
    note: string;               // as written after it: "chopped", "to taste"; "" = none
}

// ===== Stock counts =====

// How a location uses Agave (one row, id "place"; no row = the defaults)
//     recipesOnly: a family's or home cook's recipes, with every costing, stock
//     and sales part hidden. Turning it off later loses nothing.
// ===== Grocery lists (recipe books) =====
// A list made from recipes (or a menu), checked off in the store. Each list is either
// shared with the whole recipe book or private to whoever made it (data/groceries.ts).

export interface GroceryList {
    id: string;
    name: string;               // "Thanksgiving", "This week"
    createdBy: string;          // who made it (an account id)
    shared: boolean;            // everyone in the recipe book sees it, or only its maker
}

export interface GroceryItem {
    id: string;
    listId: string;
    name: string;               // "Onion"
    amount: number | null;      // null = no amount ("Salt and pepper")
    unit: string;               // "cup", "each" (a count), "" with no amount
    countWord: string;          // "clove" for "3 cloves garlic"
    section: string;            // one of SECTIONS (data/groceries.ts)
    checked: boolean;           // in the cart
    forRecipes: string;         // "Stuffing, Green beans" (why it's on the list)
    createdBy: string;
    shared: boolean;            // a copy of its list's, so the server can keep private lists private
}

// ===== Tonight: pre-shift notes, the 86 list, "Heard!" (data/tonight.ts) =====
// Each belongs to one business day (it turns over at 5am, like counts) and is
// gone from the screen the next day; nothing is deleted, so there's a history.

export interface PreshiftNote {
    id: string;
    day: string;                // business day it's for: "2026-11-29"
    text: string;               // "Private party of 30 at 8. Batch two jugs of Palomas."
    createdBy: string;          // the manager who posted it (an account id)
    createdAt: string;          // ISO time
}

export interface EightySix {
    id: string;
    name: string;               // "Aperol", "Fish tacos"
    day: string;                // business day it ran out
    createdBy: string;          // who 86'd it (staff can)
    createdAt: string;
    pinned: boolean;            // a manager keeps it on past today (staff can't pin)
    backAt: string;             // when it came back in ("" = still out)
    backBy: string;             // who brought it back (a manager, or whoever 86'd it)
}

// Someone tapped "Heard!" on a note (later: on a spec change too)
//     id = about + "|" + userId, so each person hears each thing once
export interface Heard {
    id: string;
    about: string;              // "note:<id>" (later "recipe:<id>@<version>")
    userId: string;
    at: string;
}

// ===== Events (data/events.ts) =====
// A party, a holiday night, a catering job: how many people, for how long, which drinks.
// Agave works out how many drinks, what to order, the batches and what to charge.
export interface EventPlan {
    id: string;
    name: string;               // "St. Patrick's Day", "Smith wedding"
    date: string;               // "2027-03-17"
    guests: number;
    hours: number;
    perGuest: number | null;    // drinks per guest; null = rule of thumb (2 the first hour, 1 each hour after)
    drinks: { recipeId: string; share: number }[];   // share = how much of the total it gets (1 = an even part)
    holiday: string;            // "stpatricks@2027" when planned from a holiday reminder ("" = none)
    notes: string;              // management's planning notes (staff never see these)
    shared?: boolean;           // shown to staff; until then it's management only (also enforced by the database)
    staffNote?: string;         // what staff should know: shown in the pre-shift notes on the day
    createdBy: string;
    createdAt: string;
}

// ===== Training (data/practice.ts) =====

// Where one person stands on one recipe. Missed recipes come back soon; known ones
// further apart (a box from 0 to 5, like flashcard boxes).
//     id = userId + "|" + recipeId: everyone has their own, and only they change it
export interface TrainingCard {
    id: string;
    userId: string;
    recipeId: string;
    box: number;            // 0 = still learning ... 5 = solid
    due: string;            // business day it comes back: "2026-12-02"
    right: number;
    wrong: number;
    lastAt: string;         // ISO time last practiced
    missed: string;         // what was wrong last time: "Lime juice amount", "glass" ("" = nothing)
    learnedSpec: string;    // the spec key they learned; differs from the recipe's after a change
}

// A manager watched someone make the drinks and signed them off on a menu
//     id = userId + "|" + menuId
export interface SignOff {
    id: string;
    userId: string;
    menuId: string;
    by: string;             // the manager
    at: string;             // ISO time
}

export interface PlaceSettings {
    id: string;
    recipesOnly: boolean;
    personal?: boolean;         // someone's own "My recipes" book: only them, and it stays theirs
    ownerName?: string;         // who owns the business (may not be whoever set up the app)
    ownerEmail?: string;
    address?: string;           // where it is: "123 Main St, Chattanooga, TN 37402, USA"
    lat?: number | null;        // found from the address, for the little map on Home
    lng?: number | null;
    brandColor?: string;        // the location's color (data/brand.ts BRAND_COLORS id); missing = Agave green
    logo?: string;              // the location's logo: a web address, or a small picture in the demo
    managerTitle?: "Manager" | "Shift lead";    // what this location calls its managers (cloud/roles.ts)
}

// Where things are kept: "Back bar", "Walk-in"
export interface Area {
    id: string;
    name: string;
}

export type CountStatus = "open" | "closed";

// One stock count (usually weekly or monthly)
export interface StockCount {
    id: string;
    name: string;
    countedAt: string;          // the business day it was counted
    when?: CountTime;           // before opening or after closing that day (old counts: after closing)
    status: CountStatus;
}

// When a count happened in the business day, so same-day sales and deliveries land on the right side of it
export type CountTime = "open" | "close";

// How much of one format is in one area: whole cases + loose units (bottles can be 0.3)
export interface CountLine {
    id: string;
    countId: string;
    areaId: string | null;
    formatId: string;
    cases: number;
    units: number;
}


// ===== Purchasing =====

export type OrderStatus = "draft" | "sent" | "received";

export interface Order {
    id: string;
    vendorId: string;
    status: OrderStatus;
    createdAt: string;
    note: string;
}

export interface OrderLine {
    id: string;
    orderId: string;
    purchaseUnitId: string;
    quantity: number;
}

// unreconciled = just entered, reconciled = checked against the delivery, approved = prices recorded
export type InvoiceStatus = "unreconciled" | "reconciled" | "approved";

export interface Invoice {
    id: string;
    vendorId: string;
    orderId: string | null;
    number: string;
    invoiceDate: string;
    status: InvoiceStatus;
    note: string;
    exportedAt?: string;   // when it last went out in an accounting export (data/accounting.ts), so it isn't sent twice
}

export interface InvoiceLine {
    id: string;
    invoiceId: string;
    purchaseUnitId: string;
    quantity: number;
    unitPrice: number;     // price per purchase unit on the paper invoice
}

// Money on an invoice that isn't a product: delivery, fuel, deposits, a subscription,
// a split-case fee. A credit (a return, a refund) is a negative amount.
export interface InvoiceCharge {
    id: string;
    invoiceId: string;
    description: string;
    amount: number;
}


// ===== Sales (from the POS) =====

// One uploaded sales report covering a stretch of days
export interface SalesImport {
    id: string;
    name: string;          // the file name
    startDate: string;     // first day the report covers
    endDate: string;       // last day it covers
    importedAt: string;
}

// One item from the report: "Daiquiri, 214 sold, $2,354"
export interface SalesLine {
    id: string;
    importId: string;
    itemName: string;      // as the POS spells it
    quantity: number;
    revenue: number;
    recipeId: string | null;   // matched recipe, null = not matched (or ignored)
}

// Remembers how a POS item name matches a recipe, so the next import matches itself
//     recipeId null + ignored = "not a drink we track" (gift cards, merch...)
export interface PosLink {
    id: string;
    posName: string;       // lowercase, trimmed
    recipeId: string | null;
    ignored: boolean;
}


// Remembers which product a supplier's invoice line is, so the next scan matches itself
//     key = "sku:10432" when the invoice prints an item code, else "desc:island white rum 12 1l"
//     asCharge = this line is a charge, not a product (a subscription, a service fee)
export interface InvoiceItemLink {
    id: string;
    vendorId: string;
    key: string;
    purchaseUnitId: string;    // "" when asCharge
    asCharge?: boolean;
}


// ===== Waste =====

export type WasteReason = "spill" | "comp" | "breakage" | "expired" | "returned" | "other";

// Something used up without being sold: a broken bottle, a comped drink
//     product: units of a format (0.5 bottle)
//     recipe:  servings of a recipe (2 Daiquiris comped)
export interface WasteEntry {
    id: string;
    date: string;
    kind: "product" | "recipe";
    formatId: string | null;
    recipeId: string | null;
    quantity: number;
    reason: WasteReason;
    note: string;
}


// ===== Menus =====

export interface Menu {
    id: string;
    name: string;
    description: string;
    createdBy: string;      // who made it (an account id), "" = unknown; in a recipe book they run it
    archived?: boolean;     // retired: off the list, and staff can't see it
}

export interface MenuItem {
    id: string;
    menuId: string;
    recipeId: string;
    sortOrder: number;
    createdBy: string;      // who put this dish on the menu (they can take it off again)
}


// Today's prep, shared by every device at the location (data/prep.ts): one row per prep recipe per business day
//     id = day + "|" + recipe id, so two devices checking the same thing write the same row
export interface PrepCount {
    id: string;
    day: string;                // business day, "2026-11-29"
    recipeId: string;
    onHand: number | null;      // in the recipe's yield unit; null = not checked yet
    done: boolean;              // made today
    by: string;                 // who last changed it (account id)
    at: string;                 // when
}

// Every table together
export interface Database {
    vendors: Vendor[];
    ingredients: Ingredient[];
    ingredientConversions: IngredientConversion[];
    products: Product[];
    formats: Format[];
    purchaseUnits: PurchaseUnit[];
    priceEntries: PriceEntry[];
    recipes: Recipe[];
    recipeLines: RecipeLine[];
    areas: Area[];
    stockCounts: StockCount[];
    countLines: CountLine[];
    orders: Order[];
    orderLines: OrderLine[];
    invoices: Invoice[];
    invoiceLines: InvoiceLine[];
    invoiceCharges: InvoiceCharge[];
    menus: Menu[];
    menuItems: MenuItem[];
    salesImports: SalesImport[];
    salesLines: SalesLine[];
    posLinks: PosLink[];
    invoiceItemLinks: InvoiceItemLink[];
    wasteEntries: WasteEntry[];
    placeSettings: PlaceSettings[];
    groceryLists: GroceryList[];
    groceryItems: GroceryItem[];
    preshiftNotes: PreshiftNote[];
    eightySix: EightySix[];
    heard: Heard[];
    trainingCards: TrainingCard[];
    signOffs: SignOff[];
    events: EventPlan[];
    prepCounts: PrepCount[];
}
