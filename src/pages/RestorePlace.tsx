// ===== RestorePlace.tsx =====
// Where the "Didn't mean to delete it?" email lands: /restore/<code>
//     signed in (the sign-in screens come first if not) -> RESTORE right away
//     THEN open the location, "Welcome back"
//     IF it can't (too late, or not an owner) -> say why, with a way back to Settings

import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { restorePlace } from "../cloud/placeLife";
import { toast } from "../feedback";
import { t } from "../language";
import Phrase from "../components/Phrase";
import { plainError } from "../cloud/plainErrors";

export default function RestorePlace() {
    const { code } = useParams();
    const navigate = useNavigate();
    const [error, setError] = useState("");
    const started = useRef(false);

    useEffect(() => {
        if (started.current || !code) return;
        started.current = true;      // once, even when React runs effects twice in development
        void restorePlace({ code }).then((result) => {
            if ("error" in result) return setError(plainError(result.error));
            toast(t("Welcome back"), { sub: t("{name} is restored for everyone.", { name: result.name }) + (result.pro ? " " + t("Agave Pro is back on.") : ""), sound: "success" });
            navigate("/", { replace: true });
        });
    }, [code, navigate]);

    return (
        <div className="page page-narrow">
            {error ? (
                <section className="card">
                    <h1>{t("Couldn't restore it")}</h1>
                    <p>{error}</p>
                    <p className="muted small"><Phrase text="Places you can still restore are under Recently deleted in [Settings]." links={["/account"]} /></p>
                </section>
            ) : (
                <p className="muted">{t("Restoring…")}</p>
            )}
        </div>
    );
}
