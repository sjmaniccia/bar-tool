// ===== NewPlace.tsx =====
// "Add a location" from Settings or the menu: the same one question as a new account,
// then one screen for the answer.
//     Joining my team            -> the code (or link) -> "Join Shady's Corner?"
//     Setting it up for my team  -> name the location -> open it
//     Just for me                -> only if they don't keep their own recipes yet
// The locations they're already in stay as they are.

import { useState } from "react";
import { useNavigate } from "react-router";
import { JoinCard, PlaceSetupForm, StartChoices } from "./AuthScreens";
import { myRecipesBook, openMyRecipes } from "../cloud/session";

export default function NewPlace() {
    const navigate = useNavigate();
    const [step, setStep] = useState<"ask" | "join" | "setup">("ask");
    const head = step === "join"
        ? { title: "Join your team", sub: "Type the code from your manager, or paste the link they sent you." }
        : step === "setup"
            ? { title: "Set up a location", sub: "Your team joins it with a code or link once it's set up." }
            : { title: "How will you be using it?", sub: "Your other locations stay as they are. Switch between them from the Agave menu." };
    return (
        <div className="page page-narrow">
            <div className="page-header">
                <div>
                    <h1>{head.title}</h1>
                    <p className="muted">{head.sub}</p>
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
                    <button className="link-button small start-back" onClick={() => navigate(-1)}>Cancel</button>
                </>
            )}
            {step === "join" && (
                <>
                    <JoinCard />
                    <button className="link-button small start-back" onClick={() => setStep("ask")}>‹ Back</button>
                </>
            )}
            {step === "setup" && <PlaceSetupForm onCancel={() => setStep("ask")} onDone={() => navigate("/", { replace: true })} />}
        </div>
    );
}
