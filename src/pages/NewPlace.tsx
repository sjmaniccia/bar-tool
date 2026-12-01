// ===== NewPlace.tsx =====
// "Add a place" from Settings or the menu: join a team with a code, or open your own.
// Anyone can open a place, staff included; the places they're already in stay as they are.

import { useNavigate } from "react-router";
import { GetStarted } from "./AuthScreens";

export default function NewPlace() {
    const navigate = useNavigate();
    return (
        <div className="page page-narrow">
            <div className="page-header">
                <div>
                    <h1>Add a place</h1>
                    <p className="muted">Join another team, or open a place of your own. Switch between them from the Agave menu.</p>
                </div>
            </div>
            <GetStarted onCancel={() => navigate(-1)} onDone={() => navigate("/", { replace: true })} />
        </div>
    );
}
