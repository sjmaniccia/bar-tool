// ===== Scan.tsx =====
// "What are you scanning?" The top bar's Scan button (managers and owners) opens this.
// One tap on the kind of paper, then that page's camera:
//
//     Invoice          pages/ScanInvoice.tsx    prices update recipe costs
//     Recipe or spec   pages/ScanRecipes.tsx    handwritten or printed, a book page too
//     Waste log        pages/ScanWaste.tsx      the paper sheet behind the bar
//     Barcode          the open count's scanner (CountDetail ?scan=1); no count open: Inventory
//
// Each card has a little drawing of that kind of paper, so people match it to what's in their hand.
// No tabs here: it's a task with a way out (×), not a place.

import { Link, useNavigate } from "react-router";
import HeaderBox from "../components/HeaderBox";
import { ProMark } from "../components/Pro";
import { useDb } from "../data/storage";
import { openCount } from "../data/glance";
import { t } from "../language";

export default function Scan() {
    const db = useDb();
    const navigate = useNavigate();
    const count = openCount(db);
    const close = () => (window.history.length > 1 ? navigate(-1) : navigate("/"));
    return (
        <div className="page scan-chooser">
            <button className="icon-circle scan-close" aria-label={t("Close")} onClick={close}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12 M18 6L6 18" /></svg>
            </button>
            <HeaderBox heading compact title={t("Scan")} lines={[{ text: t("Take a photo. Agave reads it and types it in.") }]} />
            <h2 className="scan-question">{t("What are you scanning?")}</h2>
            <div className="scan-kinds">
                <ScanKind to="/invoices/scan" paper="invoice" title={t("Invoice")} pro sub={t("Prices update your recipe costs.")} />
                <ScanKind to="/recipes/scan" paper="recipe" title={t("Recipe or spec")} sub={t("Handwritten or printed. A page of a book works too.")} />
                <ScanKind to="/waste/scan" paper="waste" title={t("Waste log")} pro sub={t("The sheet behind the bar. Every line becomes waste.")} />
                <ScanKind to={count ? "/inventory/" + count.id + "?scan=1" : "/inventory"} paper="barcode" title={t("Barcode")}
                    sub={t(count ? "Find a bottle, or add it to the count you started." : "Start a count, then scan bottles into it.")} />
            </div>
        </div>
    );
}

function ScanKind({ to, paper, title, sub, pro = false }: { to: string; paper: "invoice" | "recipe" | "waste" | "barcode"; title: string; sub: string; pro?: boolean }) {
    return (
        <Link to={to} className="scan-kind">
            <span className={"scan-paper " + paper} aria-hidden="true">
                {paper === "recipe" && <span className="scan-paper-hand">Gimlet<br />2 oz gin<br />¾ lime<br />¾ simple</span>}
                {paper === "barcode" && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                        <path d="M4 6v12 M7 6v12 M10 6v12 M12 6v12 M15 6v12 M18 6v12 M20 6v12" />
                    </svg>
                )}
                {(paper === "invoice" || paper === "waste") && Array.from({ length: paper === "invoice" ? 5 : 6 }, (_, i) => <span key={i} className="scan-paper-line" />)}
            </span>
            <span className="scan-kind-words">
                <strong>{title}{pro && <> <ProMark /></>}</strong>
                <span>{sub}</span>
            </span>
        </Link>
    );
}
