// ===== Upgrade.tsx =====
// Agave Pro (/upgrade), for the open place. The price is shown as a bar tab, the one thing on
// the page meant to be remembered: the location's name, Pro on the first line, every tool as a
// line item, then "Setup fee $0, Contract none" and what's due today.
//
//     WHERE THEY ARE        the line above the title changes:
//         never tried it    "You're on Free."  -> Try Pro free for 30 days, right under the title.
//                           It starts on the spot: no card, nothing to cancel
//         trial             "Your Pro trial ends Dec 30"          -> Keep Pro (no charge until then)
//         Free              "You're on Free. Everything you made is still here."  -> Start Pro (after a trial)
//         Pro               "You're on Agave Pro. Renews Dec 30, 2027."  -> Manage billing
//         card failed       "Your last payment didn't go through."  -> Update card
//     NOT SELLING YET       the server's switch is off (cloud/plan.ts useSelling): Try Pro works as usual, and
//                           Keep Pro / Start Pro is a line saying plans aren't open yet
//     WHO                   owners pay; managers see the same page with "Only the owner can…"
//     ?from=sales           that tool's line on the tab is highlighted (they came from it), and starting the trial
//                           takes them back to it, unlocked
//     Monthly or yearly     yearly first: $24.99 a month, billed $299.88 ($60 less than monthly)

import { useState } from "react";
import { useSearchParams } from "react-router";
import { openBilling, startCheckout, startTrial, usePlan, useSelling } from "../cloud/plan";
import { useSession } from "../cloud/session";
import { daysUntil, FREE_FEATURES, PRICES, PRO_FEATURES, TRIAL_DAYS, YEARLY_SAVES } from "../data/plans";
import { useBack } from "../components/BackButton";
import { ScreenTop, SvgIcon } from "../components/SettingsList";
import { toast } from "../feedback";
import { t, dateStyle } from "../language";

const day = (d: Date | null, withYear = false) => d
    ? d.toLocaleDateString(dateStyle() ?? "en-US", { month: "long", day: "numeric", ...(withYear ? { year: "numeric" } : {}) })
    : "";

const CHECK = "M5 12.5l4.5 4.5L19 7.5";

const FAQ = [
    ["What happens when the trial ends?", "Nothing is charged unless you chose to keep Pro. The Pro tools lock and everything else keeps working. Nothing you made is deleted, and it all picks up where you left off when you start Pro."],
    ["Does every bartender need a plan?", "No. It's one price per location, and your whole team is included."],
    ["Can I cancel?", "Any time, in Settings under Plan. Pro stays on until the end of what you've paid for."],
    ["I have more than one location.", "Each location has its own plan, so you only pay for the locations that use Pro."]
];

export default function Upgrade() {
    const plan = usePlan();
    const selling = useSelling();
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
    const canTry = plan.status === "free";
    const back = useBack();

    async function go(action: () => Promise<string | null>) {
        setBusy(true);
        setError("");
        const problem = await action();
        setBusy(false);
        if (problem) setError(problem);
    }

    // Try Pro: on right away. IF a Pro tool sent them here -> back to it
    async function tryPro(): Promise<string | null> {
        const problem = await startTrial();
        if (problem) return problem;
        const ends = new Date(Date.now() + TRIAL_DAYS * 86400000);
        toast(t("Pro is on until {day}", { day: day(ends) }), { sub: t("No card needed. Nothing to cancel."), sound: "success" });
        if (from) back();
        return null;
    }

    const yearly = interval === "year";
    const perMonth = yearly ? PRICES.year : PRICES.month;
    const charged = yearly ? PRICES.yearTotal : PRICES.month;

    // What to do: under the title IF they can try it, under the tab IF there's something to pay
    const action = (
        <div className="upgrade-action">
            {!signedIn ? (
                <p className="muted">{t("Create an account to start your {n}-day trial.", { n: TRIAL_DAYS })}</p>
            ) : !owner ? (
                <p className="muted">{session.place ? t("Only the owner of {place} can turn on Pro.", { place: session.place.name }) : t("Only the owner of this location can turn on Pro.")}</p>
            ) : canTry ? (
                <>
                    <button className="upgrade-cta" disabled={busy} onClick={() => void go(tryPro)}>
                        {busy ? t("Starting…") : t("Try Pro free for {n} days", { n: TRIAL_DAYS })}
                    </button>
                    <p className="muted small">{t("No card needed. When it ends, you're back on Free and nothing is charged.")}</p>
                </>
            ) : paying ? (
                <button className="upgrade-cta" disabled={busy} onClick={() => void go(openBilling)}>
                    {t(busy ? "Opening…" : plan.status === "past_due" ? "Update card" : "Manage billing")}
                </button>
            ) : selling === false ? (
                <p className="muted">{t("Paid plans aren't open yet, so you won't be charged. When a trial ends, the location goes back to Free and keeps everything.")}</p>
            ) : (
                <>
                    <button className="upgrade-cta" disabled={busy || selling === null} onClick={() => void go(() => startCheckout(interval))}>
                        {t(busy ? "Opening checkout…" : trialing ? "Keep Pro" : "Start Pro")}
                    </button>
                    <p className="muted small">{t("Cancel anytime in Settings. Have a promotion code? Add it at checkout.")}</p>
                </>
            )}
            {error && <p className="error small" role="alert">{error}</p>}
        </div>
    );

    return (
        <div className="page page-narrow upgrade-page">
            <ScreenTop />

            {/* Where they are now */}
            <p className={"upgrade-status" + (plan.status === "past_due" ? " warn" : "")}>
                {plan.status === "past_due" ? t("Your last payment didn't go through. Update your card to keep Pro.")
                    : paying ? (plan.cancelAtPeriodEnd ? t("Agave Pro ends {day}.", { day: day(plan.periodEnd, true) }) : t("You're on Agave Pro. It renews {day}.", { day: day(plan.periodEnd, true) }))
                    : trialing ? t(left > 7 ? "Your Pro trial ends {day}." : left === 1 ? "Your Pro trial ends {day}, in 1 day." : "Your Pro trial ends {day}, in {n} days.", { day: day(plan.trialEndsAt), n: left })
                    : plan.status === "canceled" ? t("You're on Free. Everything you made is still here.")
                    : plan.status === "trialing" ? t("Your Pro trial ended. Everything you made is still here.")
                    : canTry ? t("You're on Free.")
                    : signedIn ? t("Every location can try Pro free for {n} days.", { n: TRIAL_DAYS }) : t("Pro is for locations with an account.")}
            </p>

            <h1 className="upgrade-title">Agave Pro</h1>
            <p className="upgrade-lede">{t("Agave does the scanning, counting and math, and shows you where the money goes.")}</p>

            {canTry && action}

            {!paying && (
                <div className="interval-switch" role="radiogroup" aria-label={t("Billing")}>
                    <label className={yearly ? "on" : ""}>
                        <input type="radio" name="interval" checked={yearly} onChange={() => setBilling("year")} />
                        {t("Yearly")} <span className="interval-save">{t("save ${amount}", { amount: YEARLY_SAVES })}</span>
                    </label>
                    <label className={!yearly ? "on" : ""}>
                        <input type="radio" name="interval" checked={!yearly} onChange={() => setBilling("month")} />
                        {t("Monthly")}
                    </label>
                </div>
            )}

            {/* The tab */}
            <article className="bill" aria-label={t("What Agave Pro includes")}>
                <header className="tab-head">
                    <span className="tab-place">{session.place?.name ?? t("Your location")}</span>
                    <span className="tab-date">{new Date().toLocaleDateString(dateStyle() ?? "en-US", { month: "short", day: "numeric" })}</span>
                </header>
                {paying ? (
                    <div className="tab-line tab-plan"><span>{t(plan.interval === "year" ? "Agave Pro, yearly" : "Agave Pro, monthly")}</span><span className="tab-fill" /><strong>{t("Paid")}</strong></div>
                ) : (
                    <>
                        <div className="tab-line tab-plan"><span>{t(yearly ? "Agave Pro, yearly" : "Agave Pro, monthly")}</span><span className="tab-fill" /><strong>${perMonth}<small>{t("/mo")}</small></strong></div>
                        <p className="tab-note">{yearly ? t("Billed ${amount} once a year, plus tax where it applies", { amount: PRICES.yearTotal }) : t("Billed every month, plus tax where it applies")}</p>
                    </>
                )}
                <ul className="tab-items">
                    {/* The feature they tapped goes first, with its one-line why. The rest stay one line each. */}
                    {[...PRO_FEATURES].sort((a, b) => Number(b.id === from) - Number(a.id === from)).map((f) => (
                        <li key={f.id} className={"tab-item" + (from === f.id ? " picked" : "")}>
                            <span className="tab-item-icon" aria-hidden="true"><SvgIcon d={f.icon} size={18} /></span>
                            <span className="tab-item-text"><span className="tab-item-title">{t(f.title)}</span>{from === f.id && <span className="tab-item-sub">{t(f.sub)}</span>}</span>
                            <span className="tab-item-check" aria-label={t("Included")}><SvgIcon d={CHECK} size={16} /></span>
                        </li>
                    ))}
                </ul>
                <div className="tab-totals">
                    <div className="tab-line"><span>{t("Setup fee")}</span><span className="tab-fill" /><span>$0</span></div>
                    <div className="tab-line"><span>{t("Contract")}</span><span className="tab-fill" /><span>{t("None")}</span></div>
                    <div className="tab-line"><span>{t("Staff accounts")}</span><span className="tab-fill" /><span>{t("Unlimited")}</span></div>
                    {!paying && (canTry || selling !== false) && (
                        <div className="tab-line tab-total">
                            <span>{t("Due today")}</span><span className="tab-fill" />
                            <strong>{canTry || (trialing && left > 2) ? "$0" : "$" + charged}</strong>
                        </div>
                    )}
                    {canTry && <p className="tab-note">{t("Then ${amount}, only if you decide to keep Pro.", { amount: charged })}</p>}
                    {selling !== false && trialing && !paying && left > 2 && <p className="tab-note">{t("Then ${amount} on {day}, when your trial ends.", { amount: charged, day: day(plan.trialEndsAt) })}</p>}
                </div>
                <div className="tab-edge" aria-hidden="true" />
            </article>

            {!canTry && action}

            <section className="upgrade-free">
                <h2>{t("Always free")}</h2>
                <ul>
                    {FREE_FEATURES.map((f) => (
                        <li key={f}><SvgIcon d={CHECK} size={16} />{t(f)}</li>
                    ))}
                </ul>
            </section>

            <section className="upgrade-faq">
                <h2>{t("Questions")}</h2>
                {FAQ.map(([question, answer]) => (
                    <details key={question}>
                        <summary>{t(question)}</summary>
                        <p>{t(answer)}</p>
                    </details>
                ))}
            </section>
        </div>
    );
}
