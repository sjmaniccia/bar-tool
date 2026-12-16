// ===== NewPlace.tsx =====
// "Add a location" from Settings or the menu: the same one question as a new account,
// then one screen for the answer.
//     Join a location            -> the code (or link) -> "Join Shady's Corner?"
//     Start a location           -> name the location -> open it
//     Just for me                -> only if they don't keep their own recipes yet
// The locations they're already in stay as they are.

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { JoinCard, PlaceSetupForm, StartChoices } from "./AuthScreens";
import { myRecipesBook, openMyRecipes } from "../cloud/session";
import { t } from "../language";

export default function NewPlace() {
    const navigate = useNavigate();
    // ?step=join or ?step=setup skips the question (the "join a location" page links here)
    const [params] = useSearchParams();
    const asked = params.get("step");
    const [step, setStep] = useState<"ask" | "join" | "setup">(asked === "join" || asked === "setup" ? asked : "ask");
    const [setupTitle, setSetupTitle] = useState(t("Set up a location"));
    const head = step === "join"
        ? { title: t("Join your team"), sub: t("Type or paste the code your manager sent.") }
        : step === "setup"
            ? { title: setupTitle, sub: "" }
            : { title: t("How will you be using it?"), sub: t("Your other locations stay as they are.") };
    return (
        <div className="page page-narrow">
            <div className="page-header">
                <div>
                    <h1>{head.title}</h1>
                    {head.sub && <p className="muted">{head.sub}</p>}
                </div>
            </div>
            {step === "ask" && (
                <>
                    <StartChoices withMine={myRecipesBook() === null} onPick={(choice) => {
                        if (choice === "mine") {
                            navigate("/");
                            void openMyRecipes();
                        } else {
                            setStep(choice);
                        }
                    }} />
                    {/* Not theirs to set up? One to send to whoever runs the place */}
                    <Link to="/pitch" className="small get-location-ask">{t("Want Agave at work?")} {t("Send your manager an invite.")}</Link>
                    <button className="link-button small start-back" onClick={() => navigate(-1)}>{t("Cancel")}</button>
                </>
            )}
            {step === "join" && (
                <>
                    <JoinCard />
                    <button className="link-button small start-back" onClick={() => setStep("ask")}>‹ {t("Back")}</button>
                </>
            )}
            {step === "setup" && <PlaceSetupForm onCancel={() => setStep("ask")} onTitle={setSetupTitle} onDone={() => navigate("/", { replace: true })} />}
        </div>
    );
}
