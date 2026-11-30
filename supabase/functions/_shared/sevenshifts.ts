// ===== sevenshifts.ts =====
// The parts of the 7shifts connection that are plain logic (so they can be tested without 7shifts):
//     businessWindow   one business day (5am to 5am, the place's own time) as UTC times to ask for
//     crewOf           shifts + people + roles -> "Jess · Bartender · 4pm–close", sorted by start

export interface Shift {
    id: number;
    user_id: number;
    role_id: number | null;
    start: string;          // ISO time, e.g. "2026-11-29T21:00:00Z"
    end: string;
    close?: boolean;        // scheduled "until close"
    open?: boolean;         // an open shift nobody has picked up
    draft?: boolean;        // not published yet
    deleted?: boolean;
}

export interface Person { id: number; first_name: string; last_name: string; email?: string | null }
export interface Role { id: number; name: string }

export interface CrewMember {
    name: string;           // "Jess M."
    email: string;          // lowercase, "" if 7shifts has none (to match Agave accounts)
    role: string;           // "Bartender", "" if none
    start: string;          // ISO
    end: string;
    close: boolean;
}

// Minutes the time zone is ahead of UTC at a moment (New York in winter: -300)
export function offsetMinutes(timeZone: string, at: Date): number {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((asUtc - at.getTime()) / 60000);
}

// A local clock time as a real moment
//     GUESS with the offset at that clock time read as UTC, THEN check with the offset at the guess
//     (the second look matters on the mornings the clocks change)
function localToUtc(localAsUtc: number, timeZone: string): number {
    const guess = localAsUtc - offsetMinutes(timeZone, new Date(localAsUtc)) * 60000;
    return localAsUtc - offsetMinutes(timeZone, new Date(guess)) * 60000;
}

// A business day ("2026-11-29") as the UTC times 5am that day to 5am the next, in the place's time zone
export function businessWindow(day: string, timeZone: string): { from: string; to: string } {
    const local5am = Date.parse(day + "T05:00:00Z");      // 5am as if it were UTC
    return {
        from: new Date(localToUtc(local5am, timeZone)).toISOString(),
        to: new Date(localToUtc(local5am + 86400000, timeZone)).toISOString()
    };
}

// Who's working: published, assigned shifts only, earliest first; first name + last initial
export function crewOf(shifts: Shift[], people: Person[], roles: Role[]): CrewMember[] {
    const byId = new Map(people.map((p) => [p.id, p]));
    const roleName = new Map(roles.map((r) => [r.id, r.name]));
    const crew: CrewMember[] = [];
    for (const shift of shifts) {
        if (shift.deleted || shift.draft || shift.open || !shift.user_id) continue;
        const person = byId.get(shift.user_id);
        if (!person) continue;
        const last = (person.last_name ?? "").trim();
        crew.push({
            name: (person.first_name ?? "").trim() + (last ? " " + last[0].toUpperCase() + "." : ""),
            email: (person.email ?? "").trim().toLowerCase(),
            role: shift.role_id !== null ? roleName.get(shift.role_id) ?? "" : "",
            start: shift.start,
            end: shift.end,
            close: !!shift.close
        });
    }
    return crew.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}
