// ===== VendorPick.tsx =====
// "Who's it from?" A card of vendor buttons under a header box, for a new order or invoice,
// so the header itself keeps just one button.
//
//     one vendor      no question: it goes straight on (Orders/Invoices call onPick themselves)
//     none yet        a way to add one

import { useDb } from "../data/storage";
import { t } from "../language";
import Phrase from "./Phrase";

export default function VendorPick({ question, onPick, onCancel }: { question: string; onPick: (vendorId: string) => void; onCancel: () => void }) {
    const db = useDb();
    return (
        <section className="card vendor-pick">
            <div className="vendor-pick-head">
                <h2>{question}</h2>
                <button className="link-button" onClick={onCancel}>{t("Cancel")}</button>
            </div>
            {db.vendors.length === 0 ? (
                <p className="muted"><Phrase text="No vendors yet. [Add one] first." links={["/vendors"]} /></p>
            ) : (
                <div className="vendor-pick-list">
                    {db.vendors.map((v) => (
                        <button key={v.id} className="secondary" onClick={() => onPick(v.id)}>{v.companyName.replace(/\s*\(Example\)$/, "")}</button>
                    ))}
                </div>
            )}
        </section>
    );
}

// Straight on when there's only one vendor to pick from
export function onlyVendor(vendors: { id: string }[]): string | null {
    return vendors.length === 1 ? vendors[0].id : null;
}
