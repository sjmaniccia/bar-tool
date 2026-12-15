// ===== IgnoreHoliday.tsx =====
// Ignoring a holiday reminder always asks first, and says what it means:
//     SKIP THIS YEAR    just this date
//     NEVER REMIND ME   this day, every year
//     CANCEL
// Either one can be undone at the bottom of the event calendar.

import Sheet from "./Sheet";
import { neverRemind, skipHoliday, type Upcoming } from "../data/holidays";
import { formatDate } from "../data/utils";
import { toast } from "../feedback";
import { t } from "../language";

export default function IgnoreHoliday({ upcoming, placeId, onClose }: { upcoming: Upcoming; placeId: string; onClose: (changed: boolean) => void }) {
    const name = t(upcoming.holiday.name);
    function done(kind: "year" | "never") {
        if (kind === "year") skipHoliday(placeId, upcoming.key);
        else neverRemind(placeId, upcoming.holiday.id);
        toast(t("Ignored {name}", { name }), { sub: t("Undo it at the bottom of the event calendar."), tone: "info" });
        onClose(true);
    }
    return (
        <Sheet title={t("Ignore {name}?", { name })} onClose={() => onClose(false)}>
            <p className="muted small">{t("You won't get reminders for it, and it leaves your calendar. You can undo it at the bottom of the event calendar.")}</p>
            <div className="ignore-sheet">
                <button className="secondary" onClick={() => done("year")}>{t("Skip this year")} <span className="muted small">({formatDate(upcoming.date)})</span></button>
                <button className="secondary" onClick={() => done("never")}>{t("Never remind me")} <span className="muted small">{t("(every year)")}</span></button>
                <button className="link-button" onClick={() => onClose(false)}>{t("Cancel")}</button>
            </div>
        </Sheet>
    );
}
