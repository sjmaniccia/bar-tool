// ===== AboutYou.tsx =====
// Name, phone and what you do, with one Save (cloud/profile.ts).
// Used twice: a new account's first step (just name and phone; what they do is asked later, in Settings) (pages/AuthScreens.tsx ProfileScreen),
// and Account settings (full: also a nickname, and what they do). onSaved says what happens next (go Home, or just "Saved").

import { useState } from "react";
import { t } from "../language";
import { JOBS, saveProfile, type Profile } from "../cloud/profile";

export default function AboutYou({ start, onSaved, saveLabel = "Save", full = true }: { start: Profile; onSaved: (profile: Profile) => void | Promise<void>; saveLabel?: string; full?: boolean }) {
    const [profile, setProfile] = useState<Profile>(start);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const changed = profile.name !== start.name || profile.nickname !== start.nickname || profile.phone !== start.phone || profile.job !== start.job;

    async function save(event: React.FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError("");
        const failed = await saveProfile(profile);
        setBusy(false);
        if (failed) return setError(failed);
        await onSaved({ ...profile, name: profile.name.trim(), nickname: profile.nickname.trim(), phone: profile.phone.trim() });
    }

    return (
        <form className="about-you" onSubmit={save}>
            <label className="form-field"><span>{t("Your name")}</span>
                <input value={profile.name} maxLength={60} autoComplete="name" placeholder={full ? undefined : t("What your team calls you")}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
            </label>
            {full && (
                <label className="form-field"><span>{t("Nickname")} <span className="muted">{t("(optional)")}</span></span>
                    <input value={profile.nickname} maxLength={30} autoComplete="nickname"
                        onChange={(e) => setProfile({ ...profile, nickname: e.target.value })} />
                    <span className="muted small field-help">{t("Your team sees this instead of your name.")}</span>
                </label>
            )}
            <label className="form-field"><span>{t("Phone")} <span className="muted">{t("(optional)")}</span></span>
                <input value={profile.phone} type="tel" autoComplete="tel" placeholder="(423) 555-0142"
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
                <span className="muted small field-help">{t("For invites, and getting back in.")}</span>
            </label>
            {full && <div className="form-field">
                <span>{t("What do you do?")}</span>
                <div className="job-chips" role="radiogroup" aria-label={t("What do you do?")}>
                    {JOBS.map((job) => (
                        <button key={job.id} type="button" role="radio" aria-checked={profile.job === job.id}
                            className={"job-chip" + (profile.job === job.id ? " on" : "")}
                            onClick={() => setProfile({ ...profile, job: profile.job === job.id ? "" : job.id })}>{t(job.label)}</button>
                    ))}
                </div>
            </div>}
            {error && <p className="error small">{error}</p>}
            <button type="submit" disabled={busy || (!changed && saveLabel === "Save" && start.name !== "")}>{busy ? t("Saving…") : t(saveLabel)}</button>
        </form>
    );
}
