// ===== languages/index.ts =====
// The languages Agave has besides English.
//
// TO ADD ONE (say Portuguese, "pt"):
//     1. COPY spanish.ts to portuguese.ts and translate the right-hand side
//     2. ADD it to PACKS below. The pickers, dates, units and recipes follow by themselves
//     3. ADD a line to TYPED_IN in supabase/functions/_shared/recipe-scan.ts (how to read a recipe
//        typed in it), then deploy scan-recipes
//     4. ADD its words for minutes and hours to timerOf in data/cook.ts, and for degrees, litres
//        and "to" to data/measure.ts. A word that's missing only means no timer, or metric stays metric
//     5. RUN npm test: it lists every phrase, unit and {blank} that's missing
//     6. ASK someone who speaks it, and has worked in a kitchen, to read it. Allergens first
//
// FIXME: a language read right to left (Arabic) also needs the screens flipped.

import type { LanguagePack } from "./pack";
import { SPANISH } from "./spanish";

export const PACKS = { es: SPANISH } satisfies Record<string, LanguagePack>;

export type Language = "en" | keyof typeof PACKS;
