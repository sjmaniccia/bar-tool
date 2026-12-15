// ===== pack.ts =====
// Everything Agave needs to know about a language, in one shape. Each language is one file that
// fills this in (spanish.ts), and index.ts lists them.

import type { VoiceWords } from "../data/voiceCount";

export interface LanguagePack {
    label: string;                   // its own name, the way its speakers write it: "Español"
    wordForLanguage: string;         // "Idioma": shown as "Language / Idioma", so people can find it whatever it's set to
    dates: string;                   // how dates are written: "es-MX" -> "14 dic"
    finished: boolean;               // false = Settings says some screens are still in English

    phrases: Record<string, string>;             // English -> this language
    units: Record<string, [string, string]>;     // [one or less, more than one]; no plurals? the same word twice
    counts: Record<string, [string, string]>;    // "clove" -> ["diente", "dientes"]
    countUnit: string;                           // "each" in a unit picker: "pieza"
    // "Call it" (data/callIt.ts): what people type. No accents, all lowercase; what they mean is the last ( )
    callIt: {
        out: RegExp;                         // "ya no hay limones" -> 86 limones
        waste: RegExp;                       // "tire 2 tito's" -> log waste, tito's
        spilled: string;                     // what the "Something spilled" button types for them
        pages: Record<string, string[]>;     // words for each page, by its address
    };
    // Counting out loud (data/voiceCount.ts). No accents, all lowercase
    voice: VoiceWords;
    // More than one of an ingredient ("2 limones"), or null to use the English rule
    plural: (name: string) => string | null;

    // The headings a cook would write, put before a small edit so the server knows what it's reading
    headings: { directions: string; description: string; ingredients: string };
}
