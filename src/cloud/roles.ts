// ===== roles.ts =====
// The four levels, as people see them (supabase/gm.sql has the rules):
//     Owner     everything, including billing and deleting the location
//     GM        what an owner sees and does, minus billing, deleting, handing over and making owners/GMs
//     Manager   runs the shift; each location calls this level "Manager" or "Shift lead"
//     Staff     recipes, training, the prep list, logging waste
// In the database a GM is a manager with gm = true, so "not staff" still means "manager or up".

import { commit, db, useDb } from "../data/storage";
import type { Database } from "../data/types";
import type { Role } from "./sync";
import { useSession } from "./session";
import { nudgeAlerts } from "./push";
import { toast } from "../feedback";
import { t } from "../language";

export type Level = "owner" | "gm" | "manager" | "staff";
export type ManagerTitle = "Manager" | "Shift lead";
export const MANAGER_TITLES: ManagerTitle[] = ["Manager", "Shift lead"];

export function levelOf(role: Role, gm = false): Level {
    return role === "manager" && gm ? "gm" : role;
}

// Owner or GM: sends orders, sets menu prices, hires managers, connects Toast / Square / 7shifts
export function canRun(who: { role: Role; gm?: boolean } | null | undefined): boolean {
    return who?.role === "owner" || (who?.role === "manager" && who.gm === true);
}

// May I open someone's page (contact info, role, remove)? Owners and the GM open anyone's, everyone else just their own
export function mayOpenPerson(mine: Level, me: boolean): boolean {
    return me || mine === "owner" || mine === "gm";
}

// What I may change someone's level to, highest first ([] = I can only look). The database checks too (gm.sql)
//     IF it's a recipe book -> the owner picks owner or manager ("Can add recipes")
//     IF I'm an owner       -> anything
//     IF I'm the GM         -> manager or staff, for managers and staff, never myself
export function levelChoices(mine: Level, theirs: Level, { me, book }: { me: boolean; book: boolean }): Level[] {
    if (book) return mine === "owner" ? ["owner", "manager"] : [];
    if (mine === "owner") return ["owner", "gm", "manager", "staff"];
    if (mine === "gm" && !me && (theirs === "manager" || theirs === "staff")) return ["manager", "staff"];
    return [];
}

// May I remove someone at this level? Owners remove anyone, the GM managers and staff, managers staff.
//     In a recipe book, only the owner. (Taking myself out is "Leave", and anyone may.)
export function mayRemove(mine: Level, theirs: Level, book: boolean): boolean {
    if (mine === "owner") return true;
    if (book) return false;
    if (mine === "gm") return theirs === "manager" || theirs === "staff";
    return mine === "manager" && theirs === "staff";
}

// "Owner", "GM", "Shift lead", "Staff"
export function levelLabel(level: Level, title: ManagerTitle = "Manager"): string {
    return t(level === "owner" ? "Owner" : level === "gm" ? "GM" : level === "manager" ? title : "Staff");
}

// "a manager", "a shift lead", "a GM", "an owner": for sentences like "joins as a manager"
export function aLevel(level: "owner" | "gm" | "manager", title: ManagerTitle = "Manager"): string {
    if (level === "owner") return t("an owner");
    if (level === "gm") return t("a GM");
    return title === "Shift lead" ? t("a shift lead") : t("a manager");
}

// What this location calls its managers (the owner picks it in the location's settings)
export function managerTitle(data: Database = db): ManagerTitle {
    const saved = data.placeSettings.find((s) => s.id === "place")?.managerTitle;
    return saved === "Shift lead" ? "Shift lead" : "Manager";
}

export function useManagerTitle(): ManagerTitle {
    return managerTitle(useDb());
}

export function setManagerTitle(title: ManagerTitle) {
    const row = db.placeSettings.find((s) => s.id === "place");
    if (row) row.managerTitle = title;
    else db.placeSettings.push({ id: "place", recipesOnly: false, managerTitle: title });
    commit();
}

// What each level can do, in a line (Team page, invite card)
export function levelNote(level: Level, title: ManagerTitle = "Manager"): string {
    return {
        owner: t("Everything, including billing and who's on the team"),
        gm: t(title === "Shift lead"
            ? "Everything but billing and deleting the location. Sends orders, sets menu prices, hires shift leads"
            : "Everything but billing and deleting the location. Sends orders, sets menu prices, hires managers"),
        manager: t("Runs the shift: costs, counts, invoices, waste and recipes. Drafts orders for the GM"),
        staff: t("Shared recipes and menus, training, the prep list and logging waste")
    }[level];
}

// After I change a menu price: as a manager (not the GM), tell the owners and GM (price-alerts.sql).
// -> a function to call with the old and new price, which nudges push-alerts and says so
export function usePriceChanged(): (before: number | null, after: number | null) => void {
    const session = useSession();
    const place = session.place;
    return (before, after) => {
        if (before === after || session.mode !== "ready" || !place || place.role !== "manager" || place.gm || place.recipeBook) return;
        nudgeAlerts(place.id);
        toast(t("Price saved"), { sub: t("Your GM and owner get a heads-up.") });
    };
}
