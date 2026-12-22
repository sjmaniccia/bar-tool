// ===== Gate.tsx =====
// Decides what to show before the app itself, from the session's mode:
//     loading      a short "Opening Agave…" (also while this device's copy is being read)
//     signed-out   English or Español? (once per device), then sign in / create account
//     recovery     set a new password (from a reset email)
//     join-ask     opened an invite link: "Join Shady's Corner?" first
//     profile      a new account: a little about you, then on to Home
//     pick         several places: which one to open
//     waiting      asked to join: waiting for a manager to approve it
//     no-place     set up a place, or wait for an invite
//     local/ready  the app

import { useSession } from "../cloud/session";
import { LanguageAsk, PlaceSetupScreen, JoinAskScreen, LoadingScreen, NewPasswordScreen, PickPlaceScreen, ProfileScreen, SignInScreen, WaitingScreen } from "../pages/AuthScreens";
import Layout from "./Layout";
import { useAskLanguage, useLanguage } from "../language";
import { useMeasures } from "../measures";
import { useSquareReturn } from "../cloud/squareReturn";

export default function Gate() {
    const { mode, opening } = useSession();
    const lang = useLanguage();
    const system = useMeasures();
    const ask = useAskLanguage();
    useSquareReturn();                          // back from Square's approval page: finish connecting
    if (mode === "loading" || (mode === "ready" && opening)) return <LoadingScreen />;
    if (ask && (mode === "signed-out" || mode === "join-ask")) return <LanguageAsk />;
    if (mode === "signed-out") return <SignInScreen />;
    if (mode === "recovery") return <NewPasswordScreen />;
    if (mode === "join-ask") return <JoinAskScreen />;
    if (mode === "profile") return <ProfileScreen />;
    if (mode === "pick") return <PickPlaceScreen />;
    if (mode === "waiting") return <WaitingScreen />;
    if (mode === "no-place") return <PlaceSetupScreen />;
    return <Layout key={lang + system} />;      // a new language or measurements redraws every screen
}
