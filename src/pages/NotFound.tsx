// ===== NotFound.tsx =====
// Shown for any address that doesn't match a page.

import { Link } from "react-router";
import { t } from "../language";

export default function NotFound() {
    return (
        <div className="page">
            <h1>{t("Page not found")}</h1>
            <p><Link to="/recipes">{t("Back to your recipes")}</Link></p>
        </div>
    );
}
