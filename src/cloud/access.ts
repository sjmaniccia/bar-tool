// ===== access.ts =====
// Which pages each role can open. Staff get what they need on shift:
// Home (tonight's notes and 86 list), training, the prep list and full-screen recipes, and the recipes and menus shared with them
// (no costs or ordering). Staff can ADD to the waste log; changing it is managers' (staff-waste.sql).
// House recipes are the bar's: staff read them at work, but can't print, copy or export them
// (no print page here; Layout blocks copying and printing for staff).
// The database enforces what they can CHANGE (schema.sql) and what they can READ (security.sql:
// no prices, sales, invoices, orders or vendors); this keeps the screens they can't use out of their way.
// FIXME: a recipe's labor wage is part of the recipe, so staff's phones still get it (no screen shows it).

import type { Role } from "./sync";

// Page addresses staff can open (":" parts match anything)
//     plus their own account things: feedback, account, starting a location of their own
const STAFF_PAGES = ["/", "/tonight", "/hub/recipes", "/waste", "/training", "/classics",
    "/recipes", "/recipes/:id", "/recipes/:id/cook", "/prep", "/menus", "/menus/classics", "/menus/:id/specs",
    "/feedback", "/account", "/account/:section", "/account/place/:id", "/restore/:code", "/places/new", "/pitch"];

export function canOpen(path: string, role: Role | null): boolean {
    if (role !== "staff") return true;
    const parts = path.split("/").filter(Boolean);
    return STAFF_PAGES.some((page) => {
        const want = page.split("/").filter(Boolean);
        return want.length === parts.length && want.every((w, i) => w.startsWith(":") || w === parts[i]);
    });
}

// Can this role change recipes, products, prices...?
export function canEdit(role: Role | null): boolean {
    return role !== "staff";
}
