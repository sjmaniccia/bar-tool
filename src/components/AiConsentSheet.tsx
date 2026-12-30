// ===== AiConsentSheet.tsx =====
// "Scanning uses Anthropic": asked once per person, before their first scan (cloud/aiConsent.ts).
//     ALLOW      saved to their account, then the scan they started goes ahead
//     NOT NOW    (or closing it) cancels that scan. Everything else keeps working

import { useState } from "react";
import { allowIt, notNow } from "../cloud/aiConsent";
import { t } from "../language";
import { PRIVACY_URL } from "../native";
import Sheet from "./Sheet";

export default function AiConsentSheet({ userId }: { userId: string }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function allow() {
        setBusy(true);
        setError("");
        const failed = await allowIt(userId);
        setBusy(false);
        if (failed) setError(failed);
    }

    return (
        <Sheet title={t("Scanning uses Anthropic")} onClose={notNow}>
            <p>{t("Agave sends your photos and typed recipes to Anthropic (the company that makes Claude) to read. Agave only keeps pictures cut out of recipe pages. Invoice photos may be emailed to the location's owners.")}</p>
            <p className="muted small">
                {t("Don't want to use AI? Tap Not now and fill it in by hand.")} {t("You can turn this off any time in Settings.")} <a href={PRIVACY_URL} target="_blank" rel="noreferrer">{t("Privacy policy")}</a>
            </p>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="button-row">
                <button onClick={() => void allow()} disabled={busy}>{busy ? t("Saving…") : t("Allow")}</button>
                <button className="secondary" onClick={notNow} disabled={busy}>{t("Not now")}</button>
            </div>
        </Sheet>
    );
}
