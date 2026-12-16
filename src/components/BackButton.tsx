// ===== BackButton.tsx =====
// "← Back" at the top of a page people reach from several places: it goes to the one they came from.
// (A page with one parent, like a menu, links to that parent instead.)

import { useNavigate } from "react-router";
import { t } from "../language";

// IF they came from a page in the app -> that page
// ELSE (opened from a link, nothing behind it) -> Home
export function useBack() {
    const navigate = useNavigate();
    return () => {
        const pagesBehind = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        void (pagesBehind > 0 ? navigate(-1) : navigate("/", { replace: true }));
    };
}

export default function BackButton() {
    return <button type="button" className="link-button back-button" onClick={useBack()}>← {t("Back")}</button>;
}
