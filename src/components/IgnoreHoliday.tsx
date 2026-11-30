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

export default function IgnoreHoliday({ upcoming, placeId, onClose }: { upcoming: Upcoming; placeId: string; onClose: (changed: boolean) => void }) {
    const name = upcoming.holiday.name;
    function done(kind: "year" | "never") {
        if (kind === "year") skipHoliday(placeId, upcoming.key);
        else neverRemind(placeId, upcoming.holiday.id);
        toast("Ignored " + name, { sub: "Undo it at the bottom of the event calendar.", tone: "info" });
        onClose(true);
    }
    return (
        <Sheet title={"Ignore " + name + "?"} onClose={() => onClose(false)}>
            <p className="muted small">You won't get reminders for it, and it leaves your calendar. You can undo it at the bottom of the event calendar.</p>
            <div className="ignore-sheet">
                <button className="secondary" onClick={() => done("year")}>Skip this year <span className="muted small">({formatDate(upcoming.date)})</span></button>
                <button className="secondary" onClick={() => done("never")}>Never remind me <span className="muted small">(every year)</span></button>
                <button className="link-button" onClick={() => onClose(false)}>Cancel</button>
            </div>
        </Sheet>
    );
}
