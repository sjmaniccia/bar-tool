// ===== session.ts =====
// Who's signed in, which place is open, and how syncing is going.
// Screens read it with useSession(); it redraws them when anything changes.
//
//     MODE           what the app shows
//     local          no server set up, or "try the demo": data stays in this browser
//     loading        checking the sign-in
//     signed-out     the sign-in page
//     recovery       came from a "reset password" email: set a new password
//     waiting        asked to join a place, and a manager hasn't answered yet
//     no-place       signed in but not in a place yet: create one or wait for an invite
//     ready          signed in with a place open and syncing

import { forgetTyped } from "../data/typed";
import { forgetAiConsent } from "./aiConsent";
import { allSent, forgetPush, refreshPush, sendAlerts } from "./push";
import { setMe } from "../data/me";
import { APP_LINK, closeSafari, isNative, onAppLink, openInSafari } from "../native";
import { useSyncExternalStore } from "react";
import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { cloudEnabled, supabase, supabaseTransport } from "./client";
import { bringBackUnsent, copiedPlaces, forgetAllCopies, forgetCopy, hasCopy, loadCopy, moveOldCopies, saveBase, saveUnsent, setAsideUnsent } from "./deviceCopy";
import { SyncEngine, type DataPort, type Role, type SyncStatus } from "./sync";
import { deviceData, emptyData, commit, savedData, setSaveHook, showData, swapData } from "../data/storage";
import { forgetDrafts } from "../data/draft";
import { forgetLearnedHere } from "../data/voiceCount";
import { exampleData } from "../data/examples";
import { myLastRequest, peekInviteLink } from "./team";
import { linkError, plainError } from "./plainErrors";
import { t } from "../language";
import { needsProfile, profileOf, type Profile } from "./profile";
import type { Database } from "../data/types";

export type Mode = "local" | "loading" | "signed-out" | "recovery" | "join-ask" | "profile" | "pick" | "waiting" | "no-place" | "ready";

export interface PlaceInfo {
    id: string;
    name: string;
    role: Role;
    gm: boolean;            // a manager who's the GM here (gm.sql; cloud/roles.ts)
    recipeBook: boolean;    // a "Just recipes" place: called a recipe book (recipes-only.sql)
    personal: boolean;      // my own "My recipes" book: only me, and it stays mine (my-recipes.sql)
}

export interface Session {
    mode: Mode;
    demo: boolean;              // chose "try without an account"
    email: string;
    userId: string;
    name: string;               // what I call myself ("Mom"); "" = not given yet
    places: PlaceInfo[];
    place: PlaceInfo | null;
    sync: SyncStatus;
    opening: boolean;           // the app just started and this device's copy isn't on screen yet (a moment)
    notice: string;             // a one-time message, like "You joined Shady's Corner"
    invite: PendingInvite | null;   // an invite link waiting for "Join?" (mode "join-ask")
    waitingFor: string;             // the location I asked to join (mode "waiting"); "" = its name isn't known
    profile: Profile;               // about me: name (also above), phone, what I do
}

export interface PendingInvite {
    code: string;
    placeName: string;
    role: Role;
    recipeBook: boolean;
    sameName: boolean;      // I'm in another location with this name, so say this one is different
}

const DEMO_KEY = "agave.demo";
const PLACE_KEY = "agave.bar";      // the old name stays: phones already have it saved
const ACCOUNT_KEY = "agave.account";  // who's signed in and their locations, to open with no signal
const JOIN_KEY = "agave.join";        // an invite link's code, kept until the person is signed in
const TYPED_KEY = "agave.typedCode";  // the same for a short code (KM7Q-2PXR) typed before signing in
const ASKED_KEY = "agave.asked";      // the location I asked to join: {placeId, placeName}

let session: Session = {
    mode: cloudEnabled ? "loading" : "local",
    demo: false,
    email: "",
    userId: "",
    name: "",
    places: [],
    place: null,
    sync: { state: "saved", pending: 0, message: "", warning: "" },
    opening: false,
    notice: "",
    invite: null,
    waitingFor: "",
    profile: { name: "", nickname: "", phone: "", job: "", avatar: "" }
};
let engine: SyncEngine | null = null;
const listeners = new Set<() => void>();

function set(changes: Partial<Session>) {
    session = { ...session, ...changes };
    for (const listener of listeners) listener();
}

export function useSession(): Session {
    return useSyncExternalStore(
        (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        () => session
    );
}

export function currentSession(): Session {
    return session;
}


// ===== Starting up =====

const SLOW_AFTER = 3000;     // ms to wait for the server before opening the saved copy

// Run once when the app opens
//     IF no server is set up, or the person chose the demo -> local mode
//     ELSE check for a signed-in person, and watch for sign-ins and sign-outs
export function startSession() {
    if (!cloudEnabled) return;
    moveOldCopies();
    // Opened from an invite link (?join=code): remember the code through sign-up
    const join = new URLSearchParams(location.search).get("join");
    if (join && /^[0-9a-f]{64}$/.test(join)) {
        write(JOIN_KEY, join);
        remove(DEMO_KEY);
        history.replaceState(null, "", location.pathname + location.hash);
    }
    if (read(DEMO_KEY) === "1") {
        set({ mode: "local", demo: true });
        return;
    }
    supabase!.auth.onAuthStateChange((event, auth) => {
        // Supabase asks that no other Supabase calls run inside this callback, so wait a tick
        setTimeout(() => {
            // A reset link sends PASSWORD_RECOVERY and a signed-in event together:
            //     stay on "set a new password" until one is saved (setNewPassword opens the place)
            if (event === "PASSWORD_RECOVERY") {
                recovering = true;
                set({ mode: "recovery" });
            }
            else if (auth?.user && recovering) return;
            // Opened from the saved copy, and now there's a working sign-in: check access, then sync
            else if (auth?.user && openedOffline && auth.user.id === session.userId) void checkAccess();
            else if (auth?.user && (auth.user.id !== session.userId || session.mode === "loading" || session.mode === "signed-out")) void signedIn(auth.user, event === "SIGNED_IN");
            else if (!auth?.user && session.mode !== "local") void noSession(event);
        }, 0);
    });
    // Plainly no connection (the walk-in): don't wait for the sign-in check, open the saved copy now
    if (typeof navigator !== "undefined" && navigator.onLine === false) openSavedCopy();
    // One bar of signal: the phone thinks it's online, but answers can take minutes
    //     IF still waiting after a few seconds -> open the saved copy. The late answer is picked up
    //     behind the screen (checkAccess), or wipes the copy if they turn out to be signed out.
    //     NOT for someone who tapped an invite or email link: that link is what they came for
    else if (!location.search.includes("code=")) setTimeout(() => {
        if (session.mode === "loading" && !recovering && read(JOIN_KEY) === null) openSavedCopy();
    }, SLOW_AFTER);
    onAppLink((link) => void openedFromAppLink(link));
    // Remove ?code=... from the address once the email link has signed someone in
    //     IF nobody got signed in by it -> the link was opened in a different browser
    //     than the one that asked (Supabase keeps half the key there) or it's expired
    if (location.search.includes("code=")) {
        void supabase!.auth.getSession().then(({ data }) => {
            if (!data.session) set({ notice: t("That link has to be opened on the same phone or browser where you asked for it, within an hour. Ask for a new one there.") });
        });
        setTimeout(() => history.replaceState(null, "", location.pathname + location.hash), 2000);
    }
}

// Supabase says there's no sign-in. Really signed out, or just no connection?
//     A sign-in has to be renewed about every hour. With no signal it can't be, and Supabase
//     reports "no session" even though the person never signed out.
//     IF it's only the connection -> keep everything on this device and open the saved copy
//     ELSE IF they tapped Sign out -> wipe this device's copies (signOut does it)
//     ELSE the sign-in was ended for them (it ran out, a password changed) -> wipe the copies, but
//         set aside what wasn't sent: a count from the walk-in comes back when they sign in again
async function noSession(event: string) {
    if (event !== "SIGNED_OUT") {
        const { data, error } = await supabase!.auth.getSession();
        if (data.session) return;       // it came back meanwhile: its own event opens the app
        if (isAuthRetryableFetchError(error)) {
            cantConnect();
            return;
        }
    }
    if (leaving) return;
    const waiting = setAsideUnsent(savedAccount()?.userId ?? session.userId);
    signedOutLocally();
    if (waiting > 0) set({ notice: t(waiting === 1 ? "You were signed out. 1 change that hadn't been sent is safe on this device. Sign in with the same account to send it."
        : "You were signed out. {n} changes that hadn't been sent are safe on this device. Sign in with the same account to send them.", { n: waiting }) });
}

// No connection: carry on with the saved copy
//     IF there isn't one -> say so on the sign-in screen (nothing is wiped)
function cantConnect() {
    if (session.mode === "ready" || recovering || openSavedCopy()) return;
    set({ mode: "signed-out", notice: t("Can't reach Agave right now. Check your connection, then open the app again.") });
}

// TRUE while showing the saved copy without having checked the sign-in (checkAccess clears it)
let openedOffline = false;

interface SavedAccount {
    userId: string;
    email: string;
    profile: Profile;
    places: PlaceInfo[];
}

function savedAccount(): SavedAccount | null {
    try {
        return JSON.parse(read(ACCOUNT_KEY) ?? "null") as SavedAccount | null;
    } catch {
        return null;
    }
}

// Open the last location from this device's copy -> TRUE if there was one
//     Changes made here wait on the device. Once there's a connection, the server checks
//     who they are before it takes or sends anything.
function openSavedCopy(): boolean {
    const account = savedAccount();
    if (account === null) return false;
    const saved = account.places.filter((b) => hasCopy(b.id));
    const place = saved.find((b) => b.id === read(PLACE_KEY)) ?? saved[0];
    if (!place) return false;
    openedOffline = true;
    setMe(account.userId);
    set({ email: account.email, userId: account.userId, name: account.profile.name, profile: { ...account.profile, nickname: account.profile.nickname ?? "" }, places: account.places });
    void openPlace(place);
    return true;
}

// TRUE while a reset link is open and no new password is saved yet:
//     nothing may open the place over the "set a new password" screen
let recovering = false;

// Someone signed in: join any places that invited them, then open a place
//     IF they came from an invite link -> join that place and open it
//     IF a reset link arrives meanwhile -> stop (checked after each wait)
// Signed in (or the app opened already signed in):
//     1. email invites: join them (someone added this email on their Team page)
//     2. an invite LINK or code they had: check it now (nothing about it is shown before sign-in)
//        IF they're already in that exact location -> just open it
//        ELSE ASK "Join Shady's Corner?" (mode "join-ask")
//     3. a new account: "About you" (mode "profile") before that question, so the manager who
//        approves them sees a name; or before Home IF there was no invite
//     4. which location to open:
//         none         -> waiting to be approved (mode "waiting"), or set one up (mode "no-place")
//         one          -> open it
//         several      -> a fresh sign-in ASKS which (mode "pick");
//                         reopening the app goes back to the last one used on this device
//     IF the connection drops partway -> open the saved copy instead
async function signedIn(user: User, fresh = false) {
    if (recovering) return;
    // Someone else was signed in here before: their copies aren't this person's
    const before = savedAccount();
    if (before !== null && before.userId !== user.id) {
        engine?.stop();         // first, or its next save would put a copy back
        engine = null;
        setSaveHook(null);
        setAsideUnsent(before.userId);      // still theirs, for when they're back
        wipeCopies();
    }
    bringBackUnsent(user.id);
    try {
        await openAccount(user, fresh);
    } catch (error) {
        console.log("Couldn't finish signing in:", error);
        cantConnect();
    }
}

async function openAccount(user: User, fresh: boolean) {
    openedOffline = false;      // TRUE again below means: the saved copy opened while we waited
    set({ mode: "loading", email: user.email ?? "", userId: user.id, name: nameFrom(user), invite: null, profile: profileOf(user) });
    askProfile = needsProfile(user);
    setMe(user.id);
    await supabase!.rpc("accept_invites");
    if (recovering) return;
    const places = await loadPlaces();      // first: with no connection this stops here, so an invite isn't mistaken for a dead one
    if (openedOffline) {
        set({ email: user.email ?? "", name: nameFrom(user), profile: profileOf(user) });
        await checkAccess();
        return;
    }
    void refreshPush().catch(() => {});     // iOS can change this phone's notification address
    const joinCode = read(JOIN_KEY) ?? await typedBefore();
    if (joinCode) {
        const link = await peekInviteLink(joinCode);
        if (link !== null && "error" in link) {
            set({ notice: link.error });       // the link may be fine: keep it for next time
        } else if (link === null) {
            remove(JOIN_KEY);
            set({ notice: t("That invite link doesn't work anymore. Ask for a new one.") });
        } else {
            // By its id, never its name: two locations can share one
            const already = places.find((b) => b.id === link.alreadyIn);
            if (already && link.role !== "owner") {
                // Already in that location: nothing to ask, just open it
                remove(JOIN_KEY);
                set({ places });
                await afterInvite(() => openPlace(already));
                return;
            }
            const sameName = link.alreadyIn === null && places.some((b) => !b.personal && sameWords(b.name, link.placeName));
            await afterInvite(async () => {
                set({ mode: "join-ask", places, invite: { code: joinCode, placeName: link.placeName, role: link.role, recipeBook: link.recipeBook, sameName } });
            });
            return;
        }
    }
    await afterInvite(() => choosePlace(fresh));
}

// A short code typed before signing in -> its link's code, or null (and a notice saying why)
async function typedBefore(): Promise<string | null> {
    const typed = read(TYPED_KEY);
    if (typed === null) return null;
    remove(TYPED_KEY);
    const found = await findCode(typed);
    if ("error" in found) {
        set({ notice: found.error });
        return null;
    }
    write(JOIN_KEY, found.code);
    return found.code;
}

// "The Rooftop" and "the rooftop " read the same to a person
function sameWords(a: string, b: string): boolean {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// A new account answers "About you" before going on (once)
let askProfile = false;
let thenGoOn: (() => Promise<void>) | null = null;

async function afterInvite(goOn: () => Promise<void>) {
    if (askProfile) {
        thenGoOn = goOn;
        set({ mode: "profile" });
        return;
    }
    await goOn();
}

// Saved from Account settings: remember it here too
export function updateProfile(profile: Profile) {
    set({ profile, name: profile.name.trim() });
}

// Saved "About you": remember it here, then carry on to the location (Home)
export async function profileSaved(profile: Profile) {
    askProfile = false;
    set({ profile, name: profile.name.trim() });
    const goOn = thenGoOn ?? (() => choosePlace(true));
    thenGoOn = null;
    location.hash = "#/";
    await goOn();
}

// "Join" on the invite question
//     the server answers with the location IF they're in,
//     or nothing IF they have to be approved first (a staff code, or a manager invite for another email)
export async function acceptInvite(): Promise<string | null> {
    const invite = session.invite;
    if (!invite) return null;
    const { data, error } = await supabase!.rpc("join_with_link", { link_code: invite.code });
    if (error) return plainError(error.message);
    remove(JOIN_KEY);
    if (data === null) {
        const asked = await myLastRequest(session.userId);
        if (asked) {
            write(ASKED_KEY, JSON.stringify({ placeId: asked.placeId, placeName: invite.placeName }));
            sendAlerts(asked.placeId);      // tell whoever can approve it
        }
        // Already in other locations: say so, and carry on there. Otherwise the waiting screen says it
        if (session.places.length > 0) set({ notice: t("You asked to join {place}. A manager has to approve you first.", { place: invite.placeName }) });
        set({ invite: null });
        await afterInvite(() => choosePlace(true));
        return null;
    }
    const places = await loadPlaces();
    const place = places.find((b) => b.id === (data as string));
    set({ places, invite: null });
    if (!place) return t("Joined, but couldn't open it. Try signing in again.");
    // The welcome shows once they're in (not over the "About you" step)
    const welcome = t(place.role === "owner" ? "You're now the owner of {place}."
        : place.recipeBook ? "You joined {place}. Welcome!" : "You joined {place}. Welcome to the team.", { place: place.name });
    await afterInvite(async () => {
        set({ notice: welcome });
        await openPlace(place);
    });
    return null;
}

// Typed on "Join your team": an invite code (KM7Q-2PXR) or a whole invite link
//     IF not signed in (the demo) -> keep it, and go sign in. It's checked after that
//     ELSE -> the "Join Shady's Corner?" question, same as opening the link; or a message saying what's wrong
export async function joinWithCode(typed: string): Promise<string | null> {
    const text = typed.trim();
    if (text === "") return t("Type the code from your manager, or paste their link.");
    let code = text.match(/join=([0-9a-f]{64})/)?.[1] ?? (/^[0-9a-f]{64}$/.test(text) ? text : null);
    const letters = text.replace(/[^A-Za-z0-9]/g, "");
    if (code === null && letters.length !== 8) return t("Codes are 8 letters and numbers, like KM7Q-2PXR.");
    if (session.userId === "") {
        write(code === null ? TYPED_KEY : JOIN_KEY, code ?? letters);
        leaveDemo();
        return null;
    }
    if (code === null) {
        const found = await findCode(letters);
        if ("error" in found) return found.error;
        code = found.code;
    }
    const link = await peekInviteLink(code);
    if (link === null) return t("That link doesn't work anymore. Ask for a new one.");
    if ("error" in link) return link.error;
    write(JOIN_KEY, code);
    const { data } = await supabase!.auth.getUser();
    if (data.user) await signedIn(data.user);
    return null;
}

// A short code -> its link's code, or what's wrong (signed in only: the server limits wrong ones)
async function findCode(letters: string): Promise<{ code: string } | { error: string }> {
    const { data, error } = await supabase!.rpc("find_invite_code", { typed: letters });
    if (error) return { error: /function/.test(error.message) ? t("Codes aren't set up yet. Ask for the link instead.") : plainError(error.message) };
    if (!data) return { error: t("That code doesn't work. Check it with whoever sent it: codes stop working after 7 days.") };
    return { code: data as string };
}


// ===== Waiting to be approved =====
// The screen asks again every so often and when the app comes back (WaitingScreen in AuthScreens.tsx)

function askedFor(): { placeId: string; placeName: string } | null {
    try {
        return JSON.parse(read(ASKED_KEY) ?? "null") as { placeId: string; placeName: string } | null;
    } catch {
        return null;
    }
}

// In no location -> "waiting" IF a request isn't answered yet, ELSE "no-place"
//     and IF it was turned down since they asked on this device, say so (once)
async function waitOrStart() {
    const last = await myLastRequest(session.userId);
    const asked = askedFor();
    const name = asked !== null && asked.placeId === last?.placeId ? asked.placeName : "";
    if (last?.status === "pending") {
        set({ mode: "waiting", waitingFor: name });
        return;
    }
    if (last === undefined && session.mode === "waiting") return;      // no connection: keep waiting
    if (last?.status === "denied" && asked?.placeId === last.placeId) {
        remove(ASKED_KEY);
        set({ notice: t("{place} didn't approve your request. Check with your manager.", { place: name }) });
    }
    set({ mode: "no-place" });
}

// Has anyone answered? Approved -> open the location. TRUE if there's news
let checking = false;
export async function checkWaiting(): Promise<boolean> {
    if (session.mode !== "waiting" || checking) return false;
    checking = true;
    try {
        const places = await loadPlaces();
        if (session.mode !== "waiting") return true;       // they moved on meanwhile
        const place = places.find((b) => b.id === askedFor()?.placeId) ?? places[0];
        if (!place) {
            await waitOrStart();
            return (session as Session).mode !== "waiting";
        }
        remove(ASKED_KEY);
        set({ places, notice: place.personal ? "" : t("You joined {place}. Welcome to the team.", { place: place.name }) });
        await openPlace(place);
        return true;
    } catch {
        return false;       // no connection: the next check tries again
    } finally {
        checking = false;
    }
}

// "Do something else meanwhile": the first question again. The request stays
export function stopWaiting() {
    set({ mode: "no-place" });
}

// "Not now" on the invite question: forget the link, carry on as usual
export async function declineInvite() {
    remove(JOIN_KEY);
    set({ invite: null });
    await afterInvite(() => choosePlace(true));
}

// Which location to open (see signedIn)
async function choosePlace(fresh: boolean) {
    const places = await loadPlaces();
    if (recovering) return;
    if (openedOffline) return checkAccess();        // the saved copy opened while we waited
    // Places I was removed from while the app was closed: wipe their copies from this device
    const lost = forgetPlacesNotIn(places);
    if (lost) set({ notice: t("You no longer have access to a location you were in, so its recipes and info were removed from this device.") });
    if (places.length === 0) {
        set({ places });
        await waitOrStart();
        return;
    }
    const last = places.find((b) => b.id === read(PLACE_KEY));
    if (places.length > 1 && (fresh || !last)) {
        set({ mode: "pick", places });
        return;
    }
    set({ places });
    await openPlace(last ?? places[0]);
}

// Picked on the "Which location?" screen
export async function pickPlace(placeId: string) {
    const place = session.places.find((b) => b.id === placeId);
    if (place) await openPlace(place);
}

// The places I belong to, with my role in each
async function loadPlaces(): Promise<PlaceInfo[]> {
    const asking = session.userId;
    // "*" so it still works before gm.sql adds the gm column
    const { data, error } = await supabase!.from("members").select("*, bars(id, name)").eq("user_id", session.userId);
    if (error) throw error;
    // Which are recipe books (an empty list if recipes-only.sql isn't in yet)
    const books = await supabase!.rpc("my_recipe_books");
    const bookIds = new Set<string>(books.error ? [] : (books.data as string[]));
    // Which one is my own "My recipes" (an empty list if my-recipes.sql isn't in yet)
    const mine = await supabase!.rpc("my_personal_books");
    const mineIds = new Set<string>(mine.error ? [] : (mine.data as string[]));
    const places = (data as unknown as { role: Role; gm?: boolean; bars: { id: string; name: string } }[])
        .map((m) => ({ id: m.bars.id, name: m.bars.name, role: m.role, gm: m.gm === true, recipeBook: bookIds.has(m.bars.id), personal: mineIds.has(m.bars.id) }))
        .sort((a, b) => Number(b.personal) - Number(a.personal) || a.name.localeCompare(b.name));
    // Remember them, so the app can open with no signal (unless they signed out while we waited)
    if (asking !== "" && session.userId === asking) {
        const account: SavedAccount = { userId: asking, email: session.email, profile: session.profile, places };
        write(ACCOUNT_KEY, JSON.stringify(account));
    }
    return places;
}

export async function refreshPlaces() {
    const places = await loadPlaces();
    const place = places.find((b) => b.id === session.place?.id) ?? session.place;
    set({ places, place });
}


// ===== Opening a place =====

// How the sync engine reads and saves the app's data
const port: DataPort = {
    get: savedData,         // without recipe changes nobody has tapped Save on (data/draft.ts)
    show: (data) => showData(data),
    loadCopy,
    saveUnsent,
    saveBase
};

// Stop syncing the old place, show the new one, start syncing it
async function openPlace(place: PlaceInfo, startWith: Database | null = null) {
    engine?.stop();
    // Staff can't edit recipes, and one left unsaved from when they could has costs in it
    if (place.role === "staff") forgetDrafts(session.userId, session.places.filter((b) => b.id !== place.id).map((b) => b.id));
    write(PLACE_KEY, place.id);
    swapData(emptyData());
    const next = new SyncEngine(supabaseTransport, port, place.id, place.role, session.userId);
    next.onStatus = (sync) => {
        set({ sync });
        if (sync.state === "saved" && sync.pending === 0) allSent(place.id);    // a price alert or note can go out now
    };
    next.onOpened = () => set({ opening: false });
    engine = next;
    setSaveHook(() => next.changed());
    // Coming from another screen (not switching locations): wait for the copy, so Home doesn't flash empty
    set({ mode: "ready", place, sync: next.status, opening: session.mode !== "ready" || session.opening });
    watchAccess();
    await next.start();
    if (engine !== next) return;        // another location was opened while this one loaded
    // A new place starting from sample data or this device's data: send it all up
    if (startWith !== null) {
        swapData(startWith);
        commit();
    }
}

// Send what's waiting now, before opening another location (what's left waits on this device until this one opens again)
//     Waits for a send that's already going, too
//     With a bad signal, don't hold them up more than a few seconds
export async function sendNow(): Promise<void> {
    if (engine === null || session.sync.pending === 0 || session.sync.state === "offline") return;
    await Promise.race([engine.push(), new Promise<void>((done) => setTimeout(done, 3000))]);
}

export async function switchPlace(placeId: string) {
    const place = session.places.find((b) => b.id === placeId);
    if (place && place.id !== session.place?.id) await openPlace(place);
}

// Go to a page in one location (a notification was tapped), opening that location first
//     still signing in, or the app just opened -> wait for that
//     IF it isn't one of mine anymore -> stay put
export async function openAt(placeId: string, path: string) {
    await new Promise<void>((resolve) => {
        function check() {
            if (session.mode !== "ready") return;
            listeners.delete(check);
            resolve();
        }
        listeners.add(check);
        check();
    });
    if (!session.places.some((b) => b.id === placeId)) return;
    location.hash = "#" + path;
    await switchPlace(placeId);
}

// Wait until a location's data is on screen -> TRUE
//     IF it isn't open (switched away, signed out) -> FALSE, right away or whenever that happens
// Ask this again after any wait on the network, just before saving: by then `db` can be
// another location's data, or this one's can still be on its way.
export function whenLoaded(placeId: string): Promise<boolean> {
    return new Promise((resolve) => {
        function check() {
            const open = session.mode === "ready" && session.place?.id === placeId;
            if (open && session.sync.state === "loading") return;      // keep waiting
            listeners.delete(check);
            resolve(open);
        }
        listeners.add(check);
        check();
    });
}

// The same question for something that also works in the demo (placeId null = started in the demo)
export async function stillOpen(placeId: string | null): Promise<boolean> {
    return placeId === null ? session.mode === "local" : whenLoaded(placeId);
}

export type StartWith = "example" | "device" | "empty";     // "empty" is only for My recipes: new locations always get the example

// After I set my name (team.ts setMyName)
export function rememberMyName(name: string) {
    set({ name: name.trim() });
}

// Make a new location, with me as owner, and open it
//     recipesOnly -> a family's recipes: starts empty with costing hidden (data/place.ts)
export async function createPlace(name: string, startWith: StartWith, recipesOnly = false, personal = false): Promise<string | null> {
    const { data, error } = await supabase!.rpc("create_bar", { bar_name: name });
    if (error) return plainError(error.message);
    const places = await loadPlaces();
    set({ places });
    const place = places.find((b) => b.id === data)!;
    let start = startWith === "example" ? exampleData(new Date().toLocaleDateString("en-CA")) : startWith === "device" ? deviceData() : null;
    if (recipesOnly) {
        start = emptyData();
        start.placeSettings.push(personal ? { id: "place", recipesOnly: true, personal: true } : { id: "place", recipesOnly: true });
        place.recipeBook = true;
        place.personal = personal;
    }
    await openPlace(place, start);
    return null;
}

export function clearNotice() {
    set({ notice: "" });
}

// The invite link this person opened, if they haven't signed in yet
export function pendingJoinCode(): string | null {
    return read(JOIN_KEY);
}

// Did they come with an invite: a link they opened, or a code they typed?
export function hasInvite(): boolean {
    return read(JOIN_KEY) !== null || read(TYPED_KEY) !== null;
}

// Does this browser have data from before signing up (worth bringing along)?
export function hasDeviceData(): boolean {
    const data = deviceData();
    return data.recipes.length + data.products.length > 0;
}


// ===== My recipes =====
// Each person can have one book of their own: recipes THEY create, which stay theirs
// wherever they work. A place's recipes are the place's (staff can't copy them out),
// and nobody else can join this book (my-recipes.sql).

export function myRecipesBook(): PlaceInfo | null {
    return session.places.find((b) => b.personal && b.role === "owner") ?? null;
}

// Open my book, making it the first time
export async function openMyRecipes(): Promise<string | null> {
    const mine = myRecipesBook();
    if (mine) {
        await switchPlace(mine.id);
        return null;
    }
    return createPlace("My recipes", "empty", true, true);
}


// ===== Losing access =====
// WHEN someone is removed from a location, or it's deleted, the server stops sending its
// data at once (Row Level Security). This also wipes the copy kept on this device:
//     ON SIGN-IN       forget saved copies of locations I'm no longer in
//     WHILE OPEN       check again when the app comes back to the screen, and every few minutes
//     IF the open location is gone -> stop syncing, wipe its copy, say so, open another location (or none)
// Offline, nothing can be checked: the copy goes the next time this device is online.

const ACCESS_CHECK_EVERY = 5 * 60 * 1000;
let accessTimer: ReturnType<typeof setInterval> | null = null;

function watchAccess() {
    if (accessTimer !== null || typeof document === "undefined") return;
    window.addEventListener("online", () => void checkAccess());
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void checkAccess();
    });
    accessTimer = setInterval(() => void checkAccess(), ACCESS_CHECK_EVERY);
}

export async function checkAccess(): Promise<void> {
    if (session.mode !== "ready" || !supabase) return;
    let places: PlaceInfo[];
    try {
        places = await loadPlaces();
    } catch {
        return;     // offline: try again later
    }
    forgetPlacesNotIn(places);
    const open = session.place;
    const still = open === null ? null : places.find((b) => b.id === open.id) ?? null;
    if (open !== null && still === null) {
        engine?.stop();
        engine = null;
        setSaveHook(null);
        forgetCopy(open.id);
        swapData(emptyData());
        set({ notice: t("You no longer have access to {place}, so its recipes and info were removed from this device.", { place: open.name }) });
        const next = places[0] ?? null;
        if (next === null) {
            remove(PLACE_KEY);
            set({ mode: "no-place", places, place: null });
        } else {
            set({ places });
            await openPlace(next);
        }
        return;
    }
    // Still in, and opened from the saved copy: start syncing without touching the screen
    //     (they may be in the middle of typing a count)
    const wasOffline = openedOffline;
    openedOffline = false;
    if (wasOffline && still !== null && still.role === open?.role) {
        set({ places, place: still });
        await engine?.reconnect();
        return;
    }
    // Still in: pick up a changed role (a manager made staff sees less right away)
    if (open !== null && still !== null && still.role !== open.role) {
        set({ places });
        await openPlace(still);
        return;
    }
    set({ places, place: still ?? open });
}

// I just left or deleted a location (cloud/placeLife.ts): take it off this device
//     IF it was open -> open the next place I'm in, or "no location yet"
export async function goneFrom(placeId: string, notice: string) {
    forgetCopy(placeId);
    const places = (await loadPlaces()).filter((b) => b.id !== placeId);
    forgetDrafts(session.userId, places.map((b) => b.id));
    forgetLearnedHere();
    if (session.place?.id !== placeId) {
        set({ places, notice });
        return;
    }
    engine?.stop();
    engine = null;
    setSaveHook(null);
    forgetCopy(placeId);        // again: it was still syncing while the list loaded
    swapData(emptyData());
    const next = places[0] ?? null;
    if (next === null) {
        remove(PLACE_KEY);
        set({ mode: "no-place", places, place: null, notice });
    } else {
        set({ places, notice });
        await openPlace(next);
    }
}

// Delete every saved place copy on this device except the locations in `places`.
//     Returns TRUE if any were deleted.
export function forgetPlacesNotIn(places: { id: string }[]): boolean {
    const keep = new Set(places.map((b) => b.id));
    const lost = copiedPlaces().filter((id) => !keep.has(id));
    if (session.userId !== "") forgetDrafts(session.userId, [...keep]);
    for (const id of lost) forgetCopy(id);
    if (lost.length > 0) forgetLearnedHere();
    return lost.length > 0;
}


// ===== Signing in and out =====

// Where email links send people back to (this page, without any #/page)
//     carrying an invite link's code, in case the email opens in another browser
//     In the iPhone app the links open the app itself (agave://auth), so a reset asked for
//     in the app finishes in the app, where the one-time key Supabase checks is kept
function returnAddress(): string {
    const join = read(JOIN_KEY);
    const here = isNative ? APP_LINK : location.origin + location.pathname;
    return here + (join ? "?join=" + join : "");
}

// An email link opened the app (agave://auth?code=...):
//     carry any invite code, then trade the link's code for a sign-in
//     (a reset link then shows "set a new password", same as on the website)
//     IF the link was already used or is too old -> say so on the sign-in screen
async function openedFromAppLink(link: URL) {
    const join = link.searchParams.get("join");
    if (join && /^[0-9a-f]{64}$/.test(join)) {
        write(JOIN_KEY, join);
        // An invite opened in the app while signed in: join right away
        if (link.host === "join" && session.userId) {
            const { data } = await supabase!.auth.getUser();
            if (data.user) await signedIn(data.user);
            return;
        }
    }
    const failed = link.searchParams.get("error_description");
    if (failed) {
        set({ notice: linkError(failed) });
        return;
    }
    const code = link.searchParams.get("code");
    if (!code) return;
    closeSafari();     // coming back from Apple, Google or Facebook
    const { error } = await supabase!.auth.exchangeCodeForSession(code);
    if (error) set({ notice: t("That link didn't work. It may have been used already, or it's over an hour old. Ask for a new one.") });
}

// The name on an account: what they typed at sign-up, or what Apple, Google or Facebook gave us
export function nameFrom(user: User): string {
    const meta = user.user_metadata ?? {};
    return String(meta.name ?? meta.full_name ?? "").trim().slice(0, 60);
}

// ===== Apple, Google, Facebook =====
// One tap makes the account (first time) or signs in (after): the name and email come with it.
//     WEBSITE    go to the provider's page, come back here with ?code=..., signed in
//     IPHONE     open the provider's page in Safari (Google refuses to sign in inside apps),
//                it comes back as agave://auth?code=..., openedFromAppLink trades the code
// Each provider is switched on in Supabase (SETUP-SUPABASE.md). Which ones are on,
// Supabase tells anyone who asks, so the buttons only show for those.

export type Provider = "apple" | "google" | "facebook";

export async function enabledProviders(): Promise<Provider[]> {
    if (!supabase) return [];
    try {
        const url = import.meta.env.VITE_SUPABASE_URL as string;
        const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
        const reply = await fetch(url + "/auth/v1/settings", { headers: { apikey: key } });
        const settings = await reply.json() as { external?: Record<string, boolean> };
        return (["apple", "google", "facebook"] as Provider[]).filter((p) => settings.external?.[p] === true);
    } catch {
        return [];
    }
}

export async function signInWith(provider: Provider): Promise<string | null> {
    const { data, error } = await supabase!.auth.signInWithOAuth({
        provider,
        options: { redirectTo: returnAddress(), skipBrowserRedirect: isNative, scopes: provider === "facebook" ? "email" : undefined }
    });
    if (error) return plainError(error.message);
    if (isNative && data.url) await openInSafari(data.url);
    return null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    return error ? plainError(error.message) : null;
}

// Returns an error, or "confirm" if they need to click the email link first
//     name -> kept on the account; every location I join shows it ("Added by Mom", recipes-only.sql)
export async function signUp(email: string, password: string, name = ""): Promise<string | null> {
    const { data, error } = await supabase!.auth.signUp({
        email: email.trim(), password, options: { emailRedirectTo: returnAddress(), data: { name: name.trim(), profile_saved: true } }
    });
    if (error) return plainError(error.message);
    return data.session === null ? "confirm" : null;
}

export async function sendPasswordReset(email: string): Promise<string | null> {
    const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: returnAddress() });
    return error ? plainError(error.message) : null;
}

export async function setNewPassword(password: string): Promise<string | null> {
    const { data, error } = await supabase!.auth.updateUser({ password });
    if (error) return plainError(error.message);
    recovering = false;
    if (data.user) await signedIn(data.user);
    return null;
}

// Sign out and wipe this place's copy from the device (bar tablets are shared)
export async function signOut() {
    await forgetPush().catch(() => {});     // this phone stops getting my notifications (cloud/push.ts)
    await leave(() => supabase!.auth.signOut());
}

// The account is gone on the server: forget the sign-in here without asking the server
export async function signedOutAfterDeletion() {
    await leave(() => supabase!.auth.signOut({ scope: "local" }));
}

// TRUE while signing out on purpose, so noSession doesn't treat it as a sign-in that ended by itself
let leaving = false;

async function leave(askServer: () => Promise<unknown>) {
    leaving = true;
    const who = session.userId;
    try {
        await askServer();
        signedOutLocally();
        if (who !== "") forgetDrafts(who);
        forgetLearnedHere();
        // Supabase's own "signed out" message comes a moment later
        await new Promise((done) => setTimeout(done, 0));
    } finally {
        leaving = false;
    }
}

function signedOutLocally() {
    recovering = false;
    engine?.stop();
    engine = null;
    setSaveHook(null);
    openedOffline = false;
    wipeCopies();
    swapData(deviceData());
    set({ mode: "signed-out", email: "", userId: "", name: "", places: [], place: null });
    setMe("");
}

// Forget every location's copy on this device, even ones not listed, and who was signed in
function wipeCopies() {
    forgetAllCopies();
    forgetTyped();          // a recipe half typed in (data/typed.ts)
    forgetAiConsent();      // the next person here gets asked before scanning (aiConsent.ts)
    remove(PLACE_KEY);
    remove(ACCOUNT_KEY);
    remove(ASKED_KEY);
}

// Use the app without an account (data stays in this browser)
export function startDemo() {
    write(DEMO_KEY, "1");
    setSaveHook(null);
    swapData(deviceData());
    set({ mode: "local", demo: true });
}

export function leaveDemo() {
    remove(DEMO_KEY);
    set({ mode: "loading", demo: false });
    startSession();
    void supabase!.auth.getSession().then(({ data }) => {
        if (!data.session) set({ mode: "signed-out" });
    });
}

// ===== localStorage, without crashing when it's blocked =====

function read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch (error) { console.log("Couldn't save", key, error); }
}

function remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* nothing to do */ }
}
