// ===== Pitch.tsx =====
// "Bring Agave to work": an invite a bartender sends their boss, so Agave spreads
// through the people who already use it (My recipes → Want Agave at work?).
//
//     A short note in their own words (filled in, editable): all the screen shows
//     To: their phone (a text: the note and the link) or email (also what Agave does, in six lines);
//         left blank, the phone's share sheet
//
// The link carries ?ref=<their id>, so we can thank whoever brought a bar in.
// The note and the message stay as typed (often to an English-speaking boss); only the screen is translated.
// FIXME: save the ref with the new location on the server (referrals table), and a thank-you when one signs up.

import { useState } from "react";
import { Link } from "react-router";
import { useSession } from "../cloud/session";
import { WEB_ADDRESS } from "../native";
import { DEFAULT_NOTE, SUBJECT, inviteEmail, inviteText } from "../data/invite";
import { t } from "../language";



export default function Pitch() {
    const session = useSession();
    const myName = session.name || session.email.split("@")[0] || "";
    const [manager, setManager] = useState("");
    const [to, setTo] = useState("");        // their phone number or email
    const [note, setNote] = useState(DEFAULT_NOTE);
    const link = WEB_ADDRESS + (session.userId ? "?ref=" + session.userId.replace(/-/g, "").slice(0, 8) : "");   // short: the start of their id

    const invite = { manager, note, from: myName, link };

    // Where it goes, from what's typed in To:
    //     an email address -> an email, with what Agave does and the link
    //     a phone number   -> a text, with the note and the link (texts should be short)
    //     nothing          -> the phone's share sheet (pick who and how)
    const address = to.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
    const phone = address.replace(/[^\d+]/g, "");
    const isPhone = !isEmail && phone.replace("+", "").length >= 7;

    function send() {
        if (isEmail) {
            location.href = "mailto:" + encodeURIComponent(address) + "?subject=" + encodeURIComponent(SUBJECT) + "&body=" + encodeURIComponent(inviteEmail(invite));
        } else if (isPhone) {
            location.href = "sms:" + phone + "&body=" + encodeURIComponent(inviteText(invite));    // "&body" is the form iPhones read
        } else if (navigator.share) {
            navigator.share({ title: SUBJECT, text: inviteText({ ...invite, link: "" }), url: link }).catch(() => { /* closed the share sheet */ });
        } else {
            location.href = "mailto:?subject=" + encodeURIComponent(SUBJECT) + "&body=" + encodeURIComponent(inviteEmail(invite));
        }
    }

    return (
        <div className="page pitch-page">
            <div className="no-print">
                <Link to="/recipes" className="back">← {t("My recipes")}</Link>
                <h1>{t("Bring Agave to work")}</h1>
                <p className="muted">{t("Send your manager an invite. Tap the note to make it yours.")}</p>
            </div>

            {/* The note itself, edited right where it's read: tap the name or the words to change them */}
            <article className="card pitch-sheet">
                <label className="pitch-to">
                    <span className="muted">{t("To")}</span>
                    <input value={to} placeholder={t("their phone number or email")} aria-label={t("Your manager's phone number or email")}
                        inputMode="email" autoComplete="off" onChange={(e) => setTo(e.target.value)} />
                </label>
                <p className="pitch-hello">
                    {t("Hey")} <input className="pitch-name" value={manager} placeholder={t("manager's name")} aria-label={t("Your manager's name")}
                        size={Math.max((manager || t("manager's name")).length, 4)} onChange={(e) => setManager(e.target.value)} />,
                </p>
                <textarea className="pitch-body" rows={Math.max(4, Math.ceil(note.length / 34) + note.split("\n").length - 1)} value={note} aria-label={t("Your note")} onChange={(e) => setNote(e.target.value)} />
                {myName && <p className="handwritten pitch-sign">{myName}</p>}
            </article>

            <div className="button-row pitch-actions no-print">
                <button onClick={send}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12 M7 8l5-5 5 5 M5 13v7h14v-7" /></svg>
                    {t(isEmail ? "Email the invite" : isPhone ? "Text the invite" : "Send the invite")}
                </button>
            </div>
        </div>
    );
}
