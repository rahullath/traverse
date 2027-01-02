// The user's rhythm: a usual wake time and how much sleep they need.
//
// Set in Settings → your rhythm (preferences.rhythm). Before that, the wake
// and sleep times from onboarding stand in. Research basis: adults do best on
// 7 or more hours (AASM/SRS consensus), and keeping the same wake time
// matters at least as much as the hours (sleep regularity, UK Biobank).

export interface Rhythm {
  /** HH:MM */
  wake: string;
  /** Hours of sleep wanted, 6.5–10 in half hours. */
  hours: number;
}

export const SLEEP_CHOICES = [7, 7.5, 8, 8.5, 9] as const;
export const DEFAULT_SLEEP_HOURS = 8;
/** Until the user picks one. Settings, Plan and the automatic plan all use this. */
export const DEFAULT_WAKE = '08:00';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Validate untrusted input; null if it isn't a usable rhythm. */
export function parseRhythm(raw: unknown): Rhythm | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const wake = typeof r.wake === 'string' && HHMM.test(r.wake) ? r.wake : null;
  const hours = typeof r.hours === 'number' && Number.isFinite(r.hours) ? Math.round(r.hours * 2) / 2 : NaN;
  if (!wake || !(hours >= 6.5 && hours <= 10)) return null;
  return { wake, hours };
}

/** HH:MM a number of hours before another HH:MM, wrapping past midnight. */
export function hoursBefore(hhmm: string, hours: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m - Math.round(hours * 60)) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Wake and sleep defaults for pages: the rhythm if set, else the onboarding
 * answers, else top-level preferences.
 */
export function rhythmDefaults(prefs: Record<string, unknown>): {
  wake?: string;
  sleep?: string;
  /** Hours wanted, only when the user chose them. */
  hours?: number;
  set: boolean;
} {
  const rhythm = parseRhythm(prefs.rhythm);
  if (rhythm) return { wake: rhythm.wake, sleep: hoursBefore(rhythm.wake, rhythm.hours), hours: rhythm.hours, set: true };
  const phase1 = ((prefs.onboarding_presets as any)?.phase_1?.answers ?? {}) as Record<string, unknown>;
  const pick = (k: string) =>
    typeof phase1[k] === 'string' ? (phase1[k] as string) : typeof prefs[k] === 'string' ? (prefs[k] as string) : undefined;
  return { wake: pick('wake_window_start'), sleep: pick('sleep_window_end'), set: false };
}

// A day that's already planned keeps the wake time it was planned with. When
// the usual time is changed in Settings, days planned with the old one should
// follow it; a wake time picked by hand for that day should not. So the device
// remembers, for today and tomorrow, which usual times were replaced.

const OLD_WAKES_KEY = 'traverse.old-wakes';

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function readOldWakes(): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(OLD_WAKES_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function writeOldWakes(v: Record<string, string[]>) {
  try { localStorage.setItem(OLD_WAKES_KEY, JSON.stringify(v)); } catch { /* full or blocked: fine */ }
}

/** The usual wake time was changed away from `old`. */
export function rememberOldWake(old: string, now = new Date()) {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  const all = readOldWakes();
  writeOldWakes(Object.fromEntries(
    [dateKey(now), dateKey(next)].map(k => [k, [...new Set([...(Array.isArray(all[k]) ? all[k] : []), old])]]),
  ));
}

/** The day was just planned again: its wake time is the one to trust. */
export function forgetOldWakes(date: string) {
  const { [date]: _, ...rest } = readOldWakes();
  writeOldWakes(rest);
}

/** A plan's wake time, or null when it's only the usual time from before Settings changed. */
export function currentPlanWake(iso: string | null | undefined): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const old = readOldWakes()[dateKey(d)];
  return Array.isArray(old) && old.includes(hhmm) ? null : iso!;
}
