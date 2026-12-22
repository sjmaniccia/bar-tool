// ===== push-words.ts =====
// What a notification says (push-alerts/index.ts sends them). No network here, so it's tested.
//
//     a note    "Dana posted a note for tonight", in each phone's own language.
//               Never the note itself: a lock screen is for anyone to read
//     joining   "Jess wants to join. Open Team in Agave to approve them."
//     a price   "Jess changed Gimlet: $12.00 → $13.00"

export interface Person {
    nickname?: string | null;
    display_name?: string | null;
    email?: string | null;
}

// What the team calls them: nickname, then name, then the start of their email. "" = we don't know
export function calledBy(person: Person | undefined): string {
    if (!person) return "";
    return person.nickname?.trim() || person.display_name?.trim() || (person.email ?? "").split("@")[0];
}

export function noteWords(poster: string, language: string): string {
    if (language === "es") return (poster || "Tu manager") + " dejó una nota para esta noche";
    return (poster || "Your manager") + " posted a note for tonight";
}

export function joinWords(who: string, language: string): string {
    if (language === "es") return (who || "Alguien") + " quiere entrar. Abre Equipo en Agave para aprobar.";
    return (who || "Someone") + " wants to join. Open Team in Agave to approve them.";
}

function money(n: number | null): string {
    return n === null ? "no price" : "$" + Number(n).toFixed(2);
}

export function priceWords(alert: { by_name: string; recipe_name: string; old_price: number | null; new_price: number | null }): string {
    return alert.by_name + " changed " + alert.recipe_name + ": " + money(alert.old_price) + " → " + money(alert.new_price);
}
