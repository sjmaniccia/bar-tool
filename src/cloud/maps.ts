// ===== maps.ts =====
// Google Maps, for the location's address:
//     SUGGEST   as the owner types, addresses Google knows ("1120 Mar…" -> "1120 Market St, Chattanooga…")
//     FIND      the picked (or typed) address -> a spot on the map
//     DRAW      one small cream-colored picture of the streets around it, for Home
// The key is a BROWSER key: it's meant to be in web pages, like the Supabase publishable
// key. Lock it to these three APIs in Google Cloud (SETUP-SUPABASE.md).
// The iPhone app calls itself capacitor://localhost, so that has to be on the key's list too.
// No key: the address is a plain text box, and Home shows it without the map.

const KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) ?? "";
export const mapsEnabled = KEY.startsWith("AIza");

export interface Spot { lat: number; lng: number }
export interface Suggestion { text: string; pick: () => Promise<{ address: string; spot: Spot } | null> }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Google = any;

// Load Google's map code once, the first time it's needed
let loading: Promise<Google> | null = null;
let refused = false;
function google(): Promise<Google> {
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
        const w = window as unknown as Record<string, unknown>;
        // Google says no to this key (wrong web address, API off), or never answers: give up, don't hang
        const failed = (why: string) => { loading = null; reject(new Error(why)); };
        w.gm_authFailure = () => { refused = true; failed("Google refused the maps key"); };
        const tooLong = setTimeout(() => failed("Google Maps took too long"), 10000);
        w.__agaveMapsReady = () => { clearTimeout(tooLong); resolve(w.google); };
        const script = document.createElement("script");
        script.src = "https://maps.googleapis.com/maps/api/js?key=" + KEY + "&v=weekly&loading=async&callback=__agaveMapsReady";
        script.async = true;
        script.onerror = () => failed("Google Maps didn't load");
        document.head.appendChild(script);
    });
    return loading;
}

// Get it ready while they're reading the question, so the first letters already bring suggestions
export function warmUpMaps() {
    if (mapsEnabled) void google().then((g) => g.maps.importLibrary("places")).catch(() => {});
}

// One typing session = one Google "session" (cheaper than charging each letter)
let session: unknown = null;

// What Google suggests for what's typed so far (empty: no key or no match; null: Google isn't answering)
export async function suggestAddresses(typed: string): Promise<Suggestion[] | null> {
    if (!mapsEnabled || typed.trim().length < 3) return [];
    if (refused) return null;
    try {
        const g = await google();
        const places = await g.maps.importLibrary("places");
        session ??= new places.AutocompleteSessionToken();
        const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: typed, sessionToken: session });
        return (suggestions as Google[]).filter((s) => s.placePrediction).slice(0, 5).map((s) => ({
            text: s.placePrediction.text.toString() as string,
            // Picking one: its full address and where it is (ends the typing session)
            pick: async () => {
                const place = s.placePrediction.toPlace();
                await place.fetchFields({ fields: ["formattedAddress", "location"] });
                session = null;
                if (!place.location) return null;
                return { address: place.formattedAddress as string, spot: { lat: place.location.lat(), lng: place.location.lng() } };
            }
        }));
    } catch (error) {
        console.log("No address suggestions:", error);
        return null;
    }
}

// An address typed without picking a suggestion -> a spot, or null
export async function findOnMap(address: string): Promise<Spot | null> {
    if (!mapsEnabled || address.trim() === "") return null;
    try {
        const g = await google();
        const { Geocoder } = await g.maps.importLibrary("geocoding");
        const { results } = await new Geocoder().geocode({ address });
        const spot = results?.[0]?.geometry?.location;
        return spot ? { lat: spot.lat(), lng: spot.lng() } : null;
    } catch {
        return null;
    }
}

// The streets around a spot, from above, already cream-colored: no labels, no pin, soft roads
//     Google's biggest is 640 wide; scale=2 makes it sharp on phones
const CREAM_STYLE = [
    "feature:all|element:labels|visibility:off",
    "feature:all|element:geometry|color:0xf3ede2",
    "feature:landscape.man_made|element:geometry|color:0xece4d6",
    "feature:road|element:geometry|color:0xfdfaf4",
    "feature:road.arterial|element:geometry|color:0xfffdf8",
    "feature:road.highway|element:geometry|color:0xfffdf8",
    "feature:poi.park|element:geometry|color:0xe3e8d6",
    "feature:water|element:geometry|color:0xdfe5e2",
    "feature:transit|visibility:off",
    "feature:poi|element:labels|visibility:off"
];

export function mapPicture(lat: number, lng: number, width = 640, height = 260): string {
    return "https://maps.googleapis.com/maps/api/staticmap?center=" + lat.toFixed(5) + "," + lng.toFixed(5)
        + "&zoom=15&size=" + Math.min(width, 640) + "x" + Math.min(height, 640) + "&scale=2&format=png"
        + CREAM_STYLE.map((s) => "&style=" + encodeURIComponent(s)).join("")
        + "&key=" + KEY;
}
