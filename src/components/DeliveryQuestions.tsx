// ===== DeliveryQuestions.tsx =====
// What only a person knows about a delivery, asked at the top of its invoice (data/deliveries.ts):
//     "Is this the paper for the delivery you received Nov 17?"   so one delivery isn't two invoices
//     "Is this for your Nov 16 order?"               so it isn't counted as coming twice
//     "Was this already here when you counted?"      so it's on the right side of the count
// Each is asked once, and only IF it isn't clear. Nothing to ask = nothing shown.

import { Link, useNavigate } from "react-router";
import { answerArrival, arrivalDay, countToAskAbout, countWords, matchOrder, notTheseOrders, ordersToAskAbout } from "../data/deliveries";
import { differences, joinInvoices, notDoubles, possibleDoubles, sameNumber, whichStays } from "../data/doubles";
import { invoiceTotal } from "../data/purchasing";
import { formatAmount, formatDate, formatMoney } from "../data/utils";
import type { Invoice } from "../data/types";
import { toast } from "../feedback";
import { t } from "../language";

export default function DeliveryQuestions({ invoice }: { invoice: Invoice }) {
    const doubles = possibleDoubles(invoice);
    const orders = ordersToAskAbout(invoice);
    const count = countToAskAbout(invoice);

    if (doubles.length > 0) return <SameDelivery invoice={invoice} others={doubles} />;
    if (orders.length > 0) {
        const one = orders.length === 1;
        return (
            <section className="card">
                <h2>{one ? t("Is this for your {day} order?", { day: formatDate(orders[0].createdAt) }) : t("Which order is this for?")}</h2>
                <p className="muted small">{t("That order is still marked as on its way. If this is it, it gets marked received.")}</p>
                <div className="button-row">
                    {orders.map((o) => (
                        <button key={o.id} onClick={() => { matchOrder(invoice.id, o.id); toast(t("Order marked received"), { sound: "tick" }); }}>
                            {one ? t("Yes") : formatDate(o.createdAt)}
                        </button>
                    ))}
                    <button className="secondary" onClick={() => notTheseOrders(invoice.id, orders.map((o) => o.id))}>{t(one ? "No" : "None of these")}</button>
                </div>
            </section>
        );
    }
    if (count !== null) {
        return (
            <section className="card">
                <h2>{t("Was this already here when you counted {when}?", { when: countWords(count) })}</h2>
                <p className="muted small">{t("If it was, those bottles are in your count, so they won't be added again.")}</p>
                <div className="button-row">
                    <button onClick={() => answerArrival(invoice.id, count.id, true)}>{t("Yes, it was counted")}</button>
                    <button className="secondary" onClick={() => answerArrival(invoice.id, count.id, false)}>{t("No, it came after")}</button>
                </div>
            </section>
        );
    }
    return null;
}

// "Is this the same delivery as that one?" Yes makes them one invoice (data/doubles.ts)
//     What doesn't match is shown first, so a short delivery isn't missed
function SameDelivery({ invoice, others }: { invoice: Invoice; others: Invoice[] }) {
    const navigate = useNavigate();
    const one = others.length === 1;

    function join(other: Invoice) {
        const { stays, goes } = whichStays(invoice, other);
        const approveAgain = goes.status === "approved" && stays.status !== "approved";
        const joined = joinInvoices(invoice.id, other.id);
        if (joined === null) return;
        toast(t("Now it's one invoice"), { sub: approveAgain ? t("Approve it to update prices.") : undefined, sound: "tick" });
        if (joined.books) alert(joined.books);
        navigate("/invoices/" + joined.id, { replace: true });
    }

    return (
        <section className="card same-delivery">
            <h2>{one ? question(invoice, others[0]) : t("Is this the same delivery as one of these?")}</h2>
            <p className="muted small">{t("If it is, they become one invoice, so the bottles aren't counted twice.")}</p>
            {others.map((other) => {
                const { stays } = whichStays(invoice, other);
                const here = stays.id === invoice.id;
                const off = differences(invoice, other);
                return (
                    <div key={other.id} className="same-choice">
                        <Link to={"/invoices/" + other.id}>{other.number ? "#" + other.number + ", " : ""}{formatDate(arrivalDay(other))}, {formatMoney(invoiceTotal(other.id))}</Link>
                        {off.map((d) => (
                            <div key={d.name} className="warn small">{d.name}: {t("{here} here, {there} on that one", { here: formatAmount(here ? d.stays : d.goes), there: formatAmount(here ? d.goes : d.stays) })}</div>
                        ))}
                        <div className="muted small">{t(here ? "This one's amounts and prices stay." : "That one's amounts and prices stay.")}{off.length > 0 && stays.status !== "approved" && " " + t("If something didn't come, change its quantity after.")}</div>
                        <button onClick={() => join(other)}>{t("Yes, same delivery")}</button>
                    </div>
                );
            })}
            <button className="secondary" onClick={() => notDoubles(invoice.id, others.map((o) => o.id))}>{t(one ? "No, they're different" : "None of these")}</button>
        </section>
    );
}

// IF the number is the same -> say so. ELSE ask from whichever side this one is
function question(invoice: Invoice, other: Invoice): string {
    if (sameNumber(invoice, other)) return t("Is this invoice #{number} again?", { number: other.number });
    if (other.orderId !== null && !other.number) return t("Is this the paper for the delivery you received {day}?", { day: formatDate(arrivalDay(other)) });
    return other.number ? t("Is invoice #{number} the paper for this delivery?", { number: other.number })
        : t("Is the invoice from {day} the paper for this delivery?", { day: formatDate(other.invoiceDate) });
}
