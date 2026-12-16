// ===== NeedsPlace.tsx =====
// Pages that belong to a location (prep, inventory, events, team...). In a recipe book (My recipes,
// or an old shared family book) there's no location behind them, so instead of an empty page:
//     IF they're in a location too   -> "This belongs to your location"   [Open Shady's Corner]
//     ELSE                           -> "You're not part of a location yet" [Join a location]
//                                       or set one up for their team
//     Either way: Back to where they were, or Home
// Also FreshForPlace, for pages that hold unsaved work from one location (the scan pages).

import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { pickPlace, useSession } from "../cloud/session";
import { useRecipesOnly } from "../data/place";
import BackButton from "./BackButton";
import { SvgIcon } from "./SettingsList";
import { t } from "../language";

// A storefront: awning, door, window
const PLACE_ICON = "M4 10V20h16V10 M3 10l2-6h14l2 6z M10 20v-5h4v5 M15 13h2";

// Start the page over when another location opens, so a scan read in one can't be saved in the next
export function FreshForPlace({ children }: { children: ReactNode }) {
    return <Fragment key={useSession().place?.id ?? ""}>{children}</Fragment>;
}

export function NeedsPlace({ children }: { children: ReactNode }) {
    const session = useSession();
    const book = useRecipesOnly();
    if (!book) return <>{children}</>;
    const place = session.mode === "ready" ? session.places.find((b) => !b.personal && !b.recipeBook) : undefined;
    return (
        <div className="page page-narrow pro-locked place-locked">
            <BackButton />
            <span className="pro-locked-icon" aria-hidden="true"><SvgIcon d={PLACE_ICON} size={30} /></span>
            {place ? (
                <>
                    <h1>{t("This belongs to your location")}</h1>
                    <p className="pro-locked-lede">{t("You're in your recipe book right now. Open {place} to see it.", { place: place.name })}</p>
                    <button className="pro-locked-cta" onClick={() => void pickPlace(place.id)}>{t("Open {place}", { place: place.name })}</button>
                </>
            ) : (
                <>
                    <h1>{t("You're not part of a location yet")}</h1>
                    <p className="pro-locked-lede">{t("Join your team's location to see this. Your manager can send you a code.")}</p>
                    <Link className="button pro-locked-cta" to="/places/new">{t("Join a location")}</Link>
                    <Link className="link-button small" to="/places/new?step=setup">{t("Or set one up for your team")}</Link>
                </>
            )}
            <Link className="link-button small" to="/">{t("Go to Home")}</Link>
        </div>
    );
}
