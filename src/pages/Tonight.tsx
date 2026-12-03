// ===== Tonight.tsx =====
// Everything about tonight's shift on one page, so Home can stay short:
//     the pre-shift notes (managers post them here), what's 86'd, and who's on.
// At the top, a header box like Home's location one: the calendar behind the date, today circled.
// The notices strip and Home's Tonight tile both lead here.

import { useSearchParams } from "react-router";
import { EightySixCard, PreshiftCard } from "../components/Tonight";
import TonightCrew from "../components/TonightCrew";
import HeaderBox, { HeaderCalendar } from "../components/HeaderBox";

export default function Tonight() {
    const [params] = useSearchParams();
    return (
        <div className="page tonight-page">
            <HeaderBox heading title="Tonight" art={<HeaderCalendar />}
                lines={[{ icon: "calendar", text: new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) }]} />
            <PreshiftCard />
            {/* The + menu's "86 something" lands here with ?eightySix=1 */}
            <EightySixCard startOpen={params.get("eightySix") === "1"} />
            <TonightCrew />
        </div>
    );
}
