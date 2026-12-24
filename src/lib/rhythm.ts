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
