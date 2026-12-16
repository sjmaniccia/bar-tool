// ===== place.ts =====
// How a location uses Agave. Kept with the location's data, so everyone in it sees the same.
//     recipesOnly  a family's or home cook's recipes: costing, stock, sales and
//                  invoices are hidden everywhere. Nothing is deleted when it's on,
//                  so turning costing back on later picks up where it left off.

import { commit, db, useDb } from "./storage";
import type { Database } from "./types";

const ROW_ID = "place";

export function isRecipesOnly(data: Database = db): boolean {
    return data.placeSettings.find((s) => s.id === ROW_ID)?.recipesOnly === true;
}

export function setRecipesOnly(on: boolean) {
    const row = db.placeSettings.find((s) => s.id === ROW_ID);
    if (row) row.recipesOnly = on;
    else db.placeSettings.push({ id: ROW_ID, recipesOnly: on });
    commit();
}

// Someone's own "My recipes" book (notebook look, nobody else can join it)
export function isPersonalBook(data: Database = db): boolean {
    return data.placeSettings.find((s) => s.id === ROW_ID)?.personal === true;
}

export function usePersonalBook(): boolean {
    return isPersonalBook(useDb());
}

// The business: who owns it and where it is (the owner sets these on the account page)
export interface PlaceDetails { ownerName: string; ownerEmail: string; address: string; lat: number | null; lng: number | null }

export function placeDetails(data: Database = db): PlaceDetails {
    const row = data.placeSettings.find((s) => s.id === ROW_ID);
    return {
        ownerName: row?.ownerName ?? "", ownerEmail: row?.ownerEmail ?? "",
        address: row?.address ?? "", lat: row?.lat ?? null, lng: row?.lng ?? null
    };
}

// Older name, used by Home
export const placeAddress = placeDetails;

export function setPlaceDetails(details: PlaceDetails) {
    let row = db.placeSettings.find((s) => s.id === ROW_ID);
    if (!row) {
        row = { id: ROW_ID, recipesOnly: false };
        db.placeSettings.push(row);
    }
    row.ownerName = details.ownerName.trim();
    row.ownerEmail = details.ownerEmail.trim();
    row.address = details.address.trim();
    row.lat = details.lat;
    row.lng = details.lng;
    commit();
}

// Can staff see the Classics menu? Not until a manager switches it on
export function classicsForStaff(data: Database = db): boolean {
    return data.placeSettings.find((s) => s.id === ROW_ID)?.classicsForStaff === true;
}

export function setClassicsForStaff(on: boolean) {
    const row = db.placeSettings.find((s) => s.id === ROW_ID);
    if (row) row.classicsForStaff = on;
    else db.placeSettings.push({ id: ROW_ID, recipesOnly: false, classicsForStaff: on });
    commit();
}

// For screens: re-renders when the setting changes
export function useRecipesOnly(): boolean {
    return isRecipesOnly(useDb());
}
