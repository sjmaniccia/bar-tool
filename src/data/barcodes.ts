// ===== barcodes.ts =====
// Matching a scanned barcode to a bottle.
//
// The same bottle can scan two ways: 12 digits on one phone (UPC), or 13 digits with a 0 in
// front on another (EAN). They're the same number, so zeros in front are ignored when comparing.
//
//     bottleWithBarcode(db, "0850001234561")   -> the format with that barcode, or null
//     linkBarcode(formatId, "850001234561")    -> from now on, that barcode means this bottle

import { commit, db } from "./storage";
import { findById } from "./utils";
import type { Database, Format } from "./types";

// Just the digits that matter: no spaces or dashes, no zeros in front
//     IF it has letters in it (a label someone printed), keep it as it is
export function plainBarcode(code: string): string {
    const tidy = code.replace(/[\s-]/g, "");
    return /^\d+$/.test(tidy) ? tidy.replace(/^0+/, "") : tidy;
}

export function bottleWithBarcode(data: Database, code: string): Format | null {
    const wanted = plainBarcode(code);
    if (wanted === "") return null;
    return data.formats.find((f) => plainBarcode(f.barcode) === wanted) ?? null;
}

// IF another bottle has this barcode already, leave everything alone and say so (false)
export function linkBarcode(formatId: string, code: string): boolean {
    const format = findById(db.formats, formatId);
    const taken = bottleWithBarcode(db, code);
    if (format === null || plainBarcode(code) === "" || (taken !== null && taken.id !== formatId)) return false;
    format.barcode = code.trim();
    commit();
    return true;
}
