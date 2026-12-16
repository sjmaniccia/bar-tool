// ===== VendorsList.tsx =====
// Every distributor and supplier, with their rep and when they deliver.

import { Link, useNavigate } from "react-router";
import { useSession } from "../cloud/session";
import { useDb } from "../data/storage";
import { createVendor, unitsFromVendor } from "../data/library";
import { ArtTruck } from "../components/HeaderArt";
import { t } from "../language";
import Phrase from "../components/Phrase";

export default function VendorsList() {
    const db = useDb();
    const demo = useSession().mode === "local";       // sample data is only for the demo
    const navigate = useNavigate();
    const vendors = [...db.vendors].sort((a, b) => a.companyName.localeCompare(b.companyName));

    return (
        <div className="page">
            <div className="page-header with-art">
                <ArtTruck />
                <div>
                    <h1>{t("Vendors")}</h1>
                    <p className="muted">{t("Distributors and suppliers, their reps, and when they deliver.")}</p>
                </div>
                <button onClick={() => navigate("/vendors/" + createVendor(t("New vendor")))}>+ {t("New vendor")}</button>
            </div>

            {vendors.length === 0 ? (
                <section className="card empty">
                    {demo ? <Phrase text="No vendors yet. Add one, or load sample data from the [Dashboard]." links={["/dashboard"]} /> : t("No vendors yet. Tap + to add one.")}
                </section>
            ) : (
                <div className="card table-card">
                    <div className="table-scroll">
                        <table className="table stack">
                            <thead>
                                <tr>
                                    <th>{t("Vendor")}</th>
                                    <th>{t("Rep")}</th>
                                    <th className="hide-phone">{t("Ordering")}</th>
                                    <th className="hide-phone">{t("Location")}</th>
                                    <th className="num">{t("Items")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {vendors.map((v) => (
                                    <tr key={v.id} className="clickable" onClick={() => navigate("/vendors/" + v.id)}>
                                        <td>
                                            <Link to={"/vendors/" + v.id} onClick={(e) => e.stopPropagation()}>{v.companyName}</Link>
                                            {v.companyPhone && <div className="muted small">{v.companyPhone}</div>}
                                        </td>
                                        <td>{v.repName || <span className="muted">—</span>}{v.repPhone && <div className="muted small">{v.repPhone}</div>}</td>
                                        <td className="small hide-phone">{v.orderDays || <span className="muted">—</span>}</td>
                                        <td className="small hide-phone">{[v.city, v.state].filter(Boolean).join(", ") || "—"}</td>
                                        <td className="num" data-label={t("Items")}>{unitsFromVendor(v.id).length}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
