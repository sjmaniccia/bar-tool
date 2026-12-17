// ===== AddressInput.tsx =====
// A location's address: type it, and Google suggests matches as you go (when maps are set up).
// Picking one puts it on the map; typing one without picking is looked up when it's saved.
//     Used in setup ("Where is it?") and in the location's settings.
//
//     const [where, setWhere] = useState<Where>(NOWHERE);
//     <AddressInput value={where} onChange={setWhere} />
//     ...save: const found = await onTheMap(where)

import { useEffect, useState } from "react";
import { t } from "../language";
import { findOnMap, mapsEnabled, suggestAddresses, warmUpMaps, type Suggestion } from "../cloud/maps";

export interface Where {
    address: string;
    lat: number | null;
    lng: number | null;
}

export const NOWHERE: Where = { address: "", lat: null, lng: null };

const PIN = "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4";

export default function AddressInput({ value, onChange, label = "Address", autoFocus = false }: {
    value: Where; onChange: (where: Where) => void; label?: string; autoFocus?: boolean;
}) {
    const [typing, setTyping] = useState(false);
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [noAnswer, setNoAnswer] = useState(false);       // Google can't be reached: say so, typing still works

    useEffect(warmUpMaps, []);

    // WHILE typing: ask Google, a moment after the last key
    useEffect(() => {
        if (!typing || value.lat !== null) return;
        const typed = value.address;
        let current = true;         // an answer for older letters can come back late: ignore it
        const timer = setTimeout(() => void suggestAddresses(typed).then((found) => {
            if (!current) return;
            setSuggestions(found ?? []);
            setNoAnswer(found === null);
        }), 200);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [value.address, value.lat, typing]);

    async function pick(s: Suggestion) {
        setSuggestions([]);
        setTyping(false);
        const found = await s.pick();
        onChange(found ? { address: found.address, lat: found.spot.lat, lng: found.spot.lng } : { address: s.text, lat: null, lng: null });
    }

    return (
        <label className="form-field address-field">
            <span>{t(label)}</span>
            <input value={value.address} maxLength={200} autoComplete="street-address" autoFocus={autoFocus}
                placeholder={mapsEnabled ? t("Start typing, then pick it") : "123 Main St, Chattanooga, TN 37402"}
                onChange={(e) => { setTyping(true); onChange({ address: e.target.value, lat: null, lng: null }); }} />
            {suggestions.length > 0 && (
                <ul className="address-suggestions" role="listbox">
                    {suggestions.map((s) => (
                        <li key={s.text}><button type="button" role="option" aria-selected={false} onClick={() => void pick(s)}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                {PIN.split(" M").map((part, i) => <path key={i} d={(i === 0 ? "" : "M") + part} />)}
                            </svg>
                            <span>{s.text}</span>
                        </button></li>
                    ))}
                    <li className="powered muted small">{t("Suggestions from Google")}</li>
                </ul>
            )}
            {noAnswer && value.lat === null && <span className="muted small">{t("Google isn't suggesting addresses right now. Type the whole address and it still saves.")}</span>}
            {value.lat !== null && value.address && <span className="muted small found-note">{t("✓ On the map")}</span>}
        </label>
    );
}

// Before saving: an address typed without picking a suggestion gets looked up now (it saves either way)
export async function onTheMap(where: Where): Promise<Where> {
    if (where.address.trim() === "") return NOWHERE;
    if (where.lat !== null) return where;
    const spot = await findOnMap(where.address);
    return { address: where.address, lat: spot?.lat ?? null, lng: spot?.lng ?? null };
}
