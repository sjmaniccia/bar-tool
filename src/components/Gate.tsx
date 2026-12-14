// ===== Gate.tsx =====
// Decides what to show before the app itself, from the session's mode:
//     loading      a short "Opening Agave…"
//     signed-out   sign in / create account
//     recovery     set a new password (from a reset email)
//     join-ask     opened an invite link: "Join Shady's Corner?" first
//     profile      a new account: a little about you, then on to Home
//     pick         several places: which one to open
//     no-place     set up a place, or wait for an invite
//     local/ready  the app

import { useSession } from "../cloud/session";
import { PlaceSetupScreen, JoinAskScreen, LoadingScreen, NewPasswordScreen, PickPlaceScreen, ProfileScreen, SignInScreen } from "../pages/AuthScreens";
import Layout from "./Layout";

export default function Gate() {
    const { mode } = useSession();
    if (mode === "loading") return <LoadingScreen />;
    if (mode === "signed-out") return <SignInScreen />;
    if (mode === "recovery") return <NewPasswordScreen />;
    if (mode === "join-ask") return <JoinAskScreen />;
    if (mode === "profile") return <ProfileScreen />;
    if (mode === "pick") return <PickPlaceScreen />;
    if (mode === "no-place") return <PlaceSetupScreen />;
    return <Layout />;
}
