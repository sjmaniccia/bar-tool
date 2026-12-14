// ===== typed.ts =====
// The recipe someone is in the middle of typing (pages/TypeRecipe.tsx), kept on this device so it
// isn't lost if the phone locks, the app closes, or there's no signal in the walk-in.
//     one per location, gone once it's saved or they sign out

const KEY = "agave.typing.";

export function savedTyping(placeId: string): string {
    try {
        return localStorage.getItem(KEY + placeId) ?? "";
    } catch {
        return "";
    }
}

export function keepTyping(placeId: string, text: string) {
    try {
        if (text.trim() === "") localStorage.removeItem(KEY + placeId);
        else localStorage.setItem(KEY + placeId, text);
    } catch {
        // storage full or blocked: it's still on the screen
    }
}

// Every location's, for signing out on a shared tablet
export function forgetTyped() {
    try {
        for (const key of Object.keys(localStorage)) if (key.startsWith(KEY)) localStorage.removeItem(key);
    } catch {
        // storage blocked: nothing was kept
    }
}
