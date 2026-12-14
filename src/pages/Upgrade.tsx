// ===== Upgrade.tsx =====
// Agave Pro (/upgrade), for the open place. The price is shown as a bar tab, the one thing on
// the page meant to be remembered: the location's name, Pro on the first line, every tool as a
// line item, then "Setup fee $0, Contract none" and what's due today.
//
//     WHERE THEY ARE        the line above the title changes:
//         trial             "Your Pro trial ends Dec 30"          -> Keep Pro (no charge until then)
//         Free              "You're on Free. Everything you made is still here."  -> Start Pro
//         Pro               "You're on Agave Pro. Renews Dec 30, 2027."  -> Manage billing
//         card failed       "Your last payment didn't go through."  -> Update card
//     WHO                   owners pay; managers see the same page with "Only the owner can…"
//     ?from=sales           that tool's line on the tab is highlighted (they came from it)
//     Monthly or yearly     yearly first: $39 a month, billed $468 ($120 less than monthly)

import { useState } from "react";
import { useSearchParams } from "react-router";
import { openBilling, startCheckout, usePlan } from "../cloud/plan";
import { useSession } from "../cloud/session";
import { daysUntil, FREE_FEATURES, PRICES, PRO_FEATURES, TRIAL_DAYS } from "../data/plans";
import { ScreenTop, SvgIcon } from "../components/SettingsList";

const day = (d: Date | null, withYear = false) => d
    ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", ...(withYear ? { year: "numeric" } : {}) })
    : "";

const CHECK = "M5 12.5l4.5 4.5L19 7.5";

export default function Upgrade() {
    const plan = usePlan();
    const session = useSession();
    const [params] = useSearchParams();
    const from = params.get("from");
    const [interval, setBilling] = useState<"year" | "month">("year");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const owner = session.mode !== "ready" || session.place?.role === "owner";
    const signedIn = session.mode === "ready";
    const paying = plan.status === "active" || plan.status === "past_due";
    const trialing = plan.status === "trialing" && plan.isPro;
    const left = daysUntil(plan.trialEndsAt);

    async function go(action: () => Promise<string | null>) {
        setBusy(true);
        setError("");
        const problem = await action();
        setBusy(false);
        if (problem) setError(problem);
    }

    const yearly = interval === "year";
    const perMonth = yearly ? PRICES.year : PRICES.month;
    const charged = yearly ? PRICES.yearTotal : PRICES.month;

    return (
        <div className="page page-narrow upgrade-page">
            <ScreenTop />

            {/* Where they are now */}
            <p className={"upgrade-status" + (plan.status === "past_due" ? " warn" : "")}>
                {plan.status === "past_due" ? "Your last payment didn't go through. Update your card to keep Pro."
                    : paying ? (plan.cancelAtPeriodEnd ? "Agave Pro ends " + day(plan.periodEnd, true) + "." : "You're on Agave Pro. It renews " + day(plan.periodEnd, true) + ".")
                    : trialing ? "Your Pro trial ends " + day(plan.trialEndsAt) + (left <= 7 ? ", in " + left + (left === 1 ? " day." : " days.") : ".")
                    : plan.status === "canceled" ? "You're on Free. Everything you made is still here."
                    : plan.status === "trialing" ? "Your Pro trial ended. Everything you made is still here."
                    : signedIn ? "Every new location gets " + TRIAL_DAYS + " days of Pro." : "Pro is for locations with an account."}
            </p>

            <h1 className="upgrade-title">Agave Pro</h1>
            <p className="upgrade-lede">Agave does the scanning, counting and math, and shows you where the money goes.</p>

            {!paying && (
                <div className="interval-switch" role="radiogroup" aria-label="Billing">
                    <label className={yearly ? "on" : ""}>
                        <input type="radio" name="interval" checked={yearly} onChange={() => setBilling("year")} />
                        Yearly <span className="interval-save">save ${PRICES.month * 12 - PRICES.yearTotal}</span>
                    </label>
                    <label className={!yearly ? "on" : ""}>
                        <input type="radio" name="interval" checked={!yearly} onChange={() => setBilling("month")} />
                        Monthly
                    </label>
                </div>
            )}

            {/* The tab */}
            <article className="bill" aria-label="What Agave Pro includes">
                <header className="tab-head">
                    <span className="tab-place">{session.place?.name ?? "Your location"}</span>
                    <span className="tab-date">{new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                </header>
                {paying ? (
                    <div className="tab-line tab-plan"><span>Agave Pro, {plan.interval === "year" ? "yearly" : "monthly"}</span><span className="tab-fill" /><strong>Paid</strong></div>
                ) : (
                    <>
                        <div className="tab-line tab-plan"><span>Agave Pro, {yearly ? "yearly" : "monthly"}</span><span className="tab-fill" /><strong>${perMonth}<small>/mo</small></strong></div>
                        <p className="tab-note">{yearly ? "Billed $" + PRICES.yearTotal + " once a year" : "Billed every month"}</p>
                    </>
                )}
                <ul className="tab-items">
                    {/* The feature they tapped goes first, with its one-line why. The rest stay one line each. */}
                    {[...PRO_FEATURES].sort((a, b) => Number(b.id === from) - Number(a.id === from)).map((f) => (
                        <li key={f.id} className={"tab-item" + (from === f.id ? " picked" : "")}>
                            <span className="tab-item-icon" aria-hidden="true"><SvgIcon d={f.icon} size={18} /></span>
                            <span className="tab-item-text"><span className="tab-item-title">{f.title}</span>{from === f.id && <span className="tab-item-sub">{f.sub}</span>}</span>
                            <span className="tab-item-check" aria-label="Included"><SvgIcon d={CHECK} size={16} /></span>
                        </li>
                    ))}
                </ul>
                <div className="tab-totals">
                    <div className="tab-line"><span>Setup fee</span><span className="tab-fill" /><span>$0</span></div>
                    <div className="tab-line"><span>Contract</span><span className="tab-fill" /><span>None</span></div>
                    <div className="tab-line"><span>Staff accounts</span><span className="tab-fill" /><span>Unlimited</span></div>
                    {!paying && (
                        <div className="tab-line tab-total">
                            <span>Due today</span><span className="tab-fill" />
                            <strong>{trialing && left > 2 ? "$0" : "$" + charged}</strong>
                        </div>
                    )}
                    {!paying && trialing && left > 2 && <p className="tab-note">Then ${charged} on {day(plan.trialEndsAt)}, when your trial ends.</p>}
                </div>
                <div className="tab-edge" aria-hidden="true" />
            </article>

            {/* What to do */}
            <div className="upgrade-action">
                {!signedIn ? (
                    <p className="muted">Create an account to start your {TRIAL_DAYS}-day trial.</p>
                ) : !owner ? (
                    <p className="muted">Only the owner of {session.place?.name ?? "this location"} can turn on Pro.</p>
                ) : paying ? (
                    <button className="upgrade-cta" disabled={busy} onClick={() => void go(openBilling)}>
                        {busy ? "Opening…" : plan.status === "past_due" ? "Update card" : "Manage billing"}
                    </button>
                ) : (
                    <>
                        <button className="upgrade-cta" disabled={busy} onClick={() => void go(() => startCheckout(interval))}>
                            {busy ? "Opening checkout…" : trialing ? "Keep Pro" : "Start Pro"}
                        </button>
                        <p className="muted small">Cancel anytime in Settings. Have a promotion code? Add it at checkout.</p>
                    </>
                )}
                {error && <p className="error small" role="alert">{error}</p>}
            </div>

            <section className="upgrade-free">
                <h2>Always free</h2>
                <ul>
                    {FREE_FEATURES.map((f) => (
                        <li key={f}><SvgIcon d={CHECK} size={16} />{f}</li>
                    ))}
                </ul>
            </section>

            <section className="upgrade-faq">
                <h2>Questions</h2>
                <details>
                    <summary>What happens when the trial ends?</summary>
                    <p>The Pro tools lock and everything else keeps working. Nothing you made is deleted, and it all picks up where you left off when you start Pro.</p>
                </details>
                <details>
                    <summary>Does every bartender need a plan?</summary>
                    <p>No. It's one price per location, and your whole team is included.</p>
                </details>
                <details>
                    <summary>Can I cancel?</summary>
                    <p>Any time, in Settings under Plan. Pro stays on until the end of what you've paid for.</p>
                </details>
                <details>
                    <summary>I have more than one location.</summary>
                    <p>Each location has its own plan, so you only pay for the locations that use Pro.</p>
                </details>
            </section>
        </div>
    );
}
