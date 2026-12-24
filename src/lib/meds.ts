// Meds at the user's own times.
//
// People take meds at night after dinner, in the afternoon, several times a
// day, with food. So meds are not a chain step with a ramp: each dose has a
// time the user picked, and Today mentions it around then. A dose marked
// taken rests on the device for the day. Nothing is sent or counted: no
// streaks, no adherence, never "missed".

export interface Dose {
  id: string;
  /** HH:MM */
  at: string;
  /** How the user thinks of it: "after dinner", "with breakfast". */
  label: string;
}

/** Quick picks: a label and a usual time for it. The time can be changed. */
export const DOSE_PRESETS: { label: string; at: string }[] = [
  { label: 'on waking', at: '08:00' },
  { label: 'with breakfast', at: '08:30' },
  { label: 'after lunch', at: '13:30' },
  { label: 'afternoon', at: '16:00' },
  { label: 'after dinner', at: '19:30' },
  { label: 'before bed', at: '22:30' },
];

export const MAX_DOSES = 6;
/** Mentioned from a little before the time… */
export const DOSE_EARLY_MINUTES = 30;
/** …until a while after, then it quietly drops. */
export const DOSE_LATE_MINUTES = 180;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const doseKey = (id: string) => `med:${id}`;

/** Validate untrusted input. Bad entries are dropped, not repaired. */
export function parseDoses(raw: unknown): Dose[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Dose[] = [];
  for (const d of raw) {
    if (!d || typeof d !== 'object') continue;
    const r = d as Record<string, unknown>;
    if (typeof r.id !== 'string' || !/^[a-z0-9-]{1,40}$/i.test(r.id)) continue;
    if (typeof r.at !== 'string' || !HHMM.test(r.at)) continue;
    const label = typeof r.label === 'string' ? r.label.trim().slice(0, 40) : '';
    out.push({ id: r.id, at: r.at, label: label || r.at });
  }
  if (out.length > MAX_DOSES) return null;
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

function at(hhmm: string, day: Date): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * Doses to mention now: from a little before their time to a while after,
 * and not marked taken today.
 */
export function dosesNow(now: Date, doses: Dose[], taken: Record<string, Date>): Dose[] {
  return doses.filter(d => {
    if (taken[doseKey(d.id)]) return false;
    const t = at(d.at, now).getTime();
    return now.getTime() >= t - DOSE_EARLY_MINUTES * 60_000 && now.getTime() <= t + DOSE_LATE_MINUTES * 60_000;
  });
}

/** Evening doses still ahead or untaken tonight, for the "tonight" card. */
export function dosesTonight(now: Date, doses: Dose[], taken: Record<string, Date>): Dose[] {
  return doses.filter(d => {
    if (taken[doseKey(d.id)]) return false;
    const t = at(d.at, now);
    return t.getHours() >= 17 && now.getTime() <= t.getTime() + DOSE_LATE_MINUTES * 60_000;
  });
}

export function newDoseId(): string {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
