// ===== NewPlace.tsx =====
// "Join or start a location", from Home, Settings or the menu (the question with three answers is
// only for a brand-new account: PlaceSetupScreen in AuthScreens.tsx).
//     /places/new               the code (or link) from a manager, and under it "Start a location"
//     /places/new?step=setup    name the location -> where it is -> open it
//                               -> then pick which of your own recipes it uses (BringRecipes.tsx)
// Each is its own step in the history, so Back always goes to the page you came from.
// The locations they're already in stay as they are.

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { myRecipesBook } from "../cloud/session";
import { JoinCard, PlaceSetupForm } from "./AuthScreens";
import BackButton, { useBack } from "../components/BackButton";
import { t } from "../language";

export default function NewPlace() {
    const [params] = useSearchParams();
    return params.get("step") === "setup" ? <StartPlace /> : <JoinPlace />;
}

function JoinPlace() {
    return (
        <div className="page page-narrow">
            <BackButton />
            <div>
                <h1>{t("Join your team")}</h1>
                <p className="muted">{t("Type or paste the code your manager sent.")}</p>
            </div>
            <JoinCard />
            <Link to="/places/new?step=setup" viewTransition className="start-choice-row place-start">
                <span className="start-choice-text">
                    <strong>{t("Start a location")}</strong>
                    <span className="muted small">{t("We're new to Agave")}</span>
                </span>
                <span className="start-choice-go" aria-hidden="true">›</span>
            </Link>
            {/* Not theirs to set up? One to send to whoever runs the place */}
            <Link to="/pitch" className="small get-location-ask">{t("Want Agave at work?")} {t("Send your manager an invite.")}</Link>
        </div>
    );
}

function StartPlace() {
    const navigate = useNavigate();
    const back = useBack();
    const [title, setTitle] = useState(t("Set up your location"));
    return (
        <div className="page page-narrow">
            <h1>{title}</h1>
            <PlaceSetupForm onCancel={back} onTitle={setTitle} onDone={() => void navigate(myRecipesBook() ? "/recipes/bring?new=1" : "/", { replace: true })} />
        </div>
    );
}
