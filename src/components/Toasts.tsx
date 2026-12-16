// ===== Toasts.tsx =====
// Draws the pop-ups from feedback.ts at the bottom of the screen (above the tab bar on phones).

import { t } from "../language";
import { dismissToast, useToasts } from "../feedback";

export default function Toasts() {
    const toasts = useToasts();
    return (
        <div className="toasts no-print" aria-live="polite">
            {toasts.map((toast) => (
                <div key={toast.id} className={"toast " + toast.tone + (toast.leaving ? " leaving" : "")} role="status">
                    <span className="toast-icon" aria-hidden="true">
                        {toast.tone === "warn"
                            ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 7v6M12 17v.5"></path></svg>
                            : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>}
                    </span>
                    <span className="toast-text">
                        <strong>{toast.title}</strong>
                        {toast.sub && <span>{toast.sub}</span>}
                    </span>
                    {toast.action && (
                        <button className="toast-action" onClick={() => { toast.action!.run(); dismissToast(toast.id); }}>{toast.action.label}</button>
                    )}
                    <button className="toast-close" aria-label={t("Dismiss")} onClick={() => dismissToast(toast.id)}>×</button>
                </div>
            ))}
        </div>
    );
}
