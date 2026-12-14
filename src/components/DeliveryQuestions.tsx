// ===== DeliveryQuestions.tsx =====
// What only a person knows about a delivery, asked at the top of its invoice (data/deliveries.ts):
//     "Is this for your Nov 16 order?"               so it isn't counted as coming twice
//     "Was this already here when you counted?"      so it's on the right side of the count
// Each is asked once, and only IF it isn't clear. Nothing to ask = nothing shown.

import { answerArrival, countToAskAbout, countWords, matchOrder, notTheseOrders, ordersToAskAbout } from "../data/deliveries";
import { formatDate } from "../data/utils";
import type { Invoice } from "../data/types";
import { toast } from "../feedback";

export default function DeliveryQuestions({ invoice }: { invoice: Invoice }) {
    const orders = ordersToAskAbout(invoice);
    const count = countToAskAbout(invoice);

    if (orders.length > 0) {
        const one = orders.length === 1;
        return (
            <section className="card">
                <h2>{one ? "Is this for your " + formatDate(orders[0].createdAt) + " order?" : "Which order is this for?"}</h2>
                <p className="muted small">That order is still marked as on its way. If this is it, it gets marked received.</p>
                <div className="button-row">
                    {orders.map((o) => (
                        <button key={o.id} onClick={() => { matchOrder(invoice.id, o.id); toast("Order marked received", { sound: "tick" }); }}>
                            {one ? "Yes" : formatDate(o.createdAt)}
                        </button>
                    ))}
                    <button className="secondary" onClick={() => notTheseOrders(invoice.id, orders.map((o) => o.id))}>{one ? "No" : "None of these"}</button>
                </div>
            </section>
        );
    }
    if (count !== null) {
        return (
            <section className="card">
                <h2>Was this already here when you counted {countWords(count)}?</h2>
                <p className="muted small">If it was, those bottles are in your count, so they won't be added again.</p>
                <div className="button-row">
                    <button onClick={() => answerArrival(invoice.id, count.id, true)}>Yes, it was counted</button>
                    <button className="secondary" onClick={() => answerArrival(invoice.id, count.id, false)}>No, it came after</button>
                </div>
            </section>
        );
    }
    return null;
}
