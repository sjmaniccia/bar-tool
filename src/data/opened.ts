// ===== opened.ts =====
// Which recipes this person opens most, on this device, at this location: Home's "Opened most"
// chips. Counted when a recipe page opens (pages/RecipeDetail.tsx). Kept in localStorage, never
// synced: it's a shortcut, not data anyone else needs.
//
//     agave.opened.<place>  ->  { "<recipe id>": 12, ... }

const key = (placeId: string) => "agave.opened." + placeId;

function read(placeId: string): Record<string, number> {
    try {
        return JSON.parse(localStorage.getItem(key(placeId)) ?? "{}") as Record<string, number>;
    } catch {
        return {};
    }
}

export function noteOpened(placeId: string, recipeId: string) {
    const counts = read(placeId);
    counts[recipeId] = (counts[recipeId] ?? 0) + 1;
    try { localStorage.setItem(key(placeId), JSON.stringify(counts)); } catch { /* private mode: no shortcuts */ }
}

// Recipe ids, most opened first (ties: the order they're in)
export function mostOpened(placeId: string, limit = 4): string[] {
    return Object.entries(read(placeId)).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}
