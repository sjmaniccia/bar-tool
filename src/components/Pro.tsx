// ===== Pro.tsx =====
// Locking the Pro parts of Agave (data/plans.ts) when a location is on Free. Every page with
// something Pro on it has a way to the Agave Pro page (pages/Upgrade.tsx), opened at that tool.
//
//     <ProPage feature="sales">…</ProPage>     a whole page: the page, or a calm locked screen
//     <ProInline feature="accounting">…</ProInline>   a part of a page: it, or one quiet row to tap
//     <ProMark />                              a small "Pro" next to a link that leads to a locked page
//
// The locked screen explains what the tool does (not that it's "locked"), and who can turn it on:
//     owner, never tried it    "Try Pro free for 30 days"
//     owner, tried it          "See Agave Pro"
//     manager                  "Only the owner can turn on Pro"  (no button that leads nowhere)
// Nothing here hides data: a location that drops to Free keeps everything it made.

import type { ReactNode } from "react";
import { Link } from "react-router";
import { usePlan } from "../cloud/plan";
import { useSession } from "../cloud/session";
import { featureInfo, PRICES, TRIAL_DAYS, type ProFeature } from "../data/plans";
import { SvgIcon } from "./SettingsList";
import { SectionBack } from "./PageTop";
import { t } from "../language";

export function ProPage({ feature, children }: { feature: ProFeature; children: ReactNode }) {
    const plan = usePlan();
    const owner = useSession().place?.role === "owner";
    if (plan.isPro) return <>{children}</>;
    const info = featureInfo(feature);
    return (
        <div className="page page-narrow pro-locked">
            <SectionBack />
            <span className="pro-locked-icon" aria-hidden="true"><SvgIcon d={info.icon} size={30} /></span>
            <span className="pro-tag">Agave Pro</span>
            <h1>{t(info.title)}</h1>
            <p className="pro-locked-lede">{t(info.sub)}</p>
            {owner ? (
                <>
                    <Link className="button pro-locked-cta" to={"/upgrade?from=" + feature}>
                        {plan.status === "free" ? t("Try Pro free for {n} days", { n: TRIAL_DAYS }) : t("See Agave Pro")}
                    </Link>
                    <p className="muted small">{t("From ${price} a month. Your recipes, counts and team stay free.", { price: PRICES.year })}</p>
                </>
            ) : (
                <p className="muted">{t("Only the owner can turn on Pro. They'll find it in Settings, under Plan.")}</p>
            )}
        </div>
    );
}

// Owners can tap anywhere on the row
export function ProInline({ feature, children }: { feature: ProFeature; children?: ReactNode }) {
    const plan = usePlan();
    const owner = useSession().place?.role === "owner";
    if (plan.isPro) return <>{children}</>;
    const info = featureInfo(feature);
    const row = (
        <>
            <span className="pro-inline-icon" aria-hidden="true"><SvgIcon d={info.icon} size={20} /></span>
            <span className="pro-inline-text">
                <strong>{t(info.title)}</strong>
                <span className="muted small">{t(info.sub)}</span>
            </span>
            <span className="pro-tag">{owner && plan.status === "free" ? t("Try Pro") : "Pro"}</span>
        </>
    );
    return owner
        ? <Link className="card pro-inline" to={"/upgrade?from=" + feature}>{row}</Link>
        : <section className="card pro-inline">{row}</section>;
}

export function ProMark() {
    return usePlan().isPro ? null : <span className="pro-tag pro-mark">Pro</span>;
}
