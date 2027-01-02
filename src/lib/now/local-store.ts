// Device-local storage for the parts of the now engine that are the user's
// alone: their weekly intentions, today's state tap, and an intention they
// chose for today. Nothing here is sent to the server. Server sync can come
// later, opt-in, if people want it across devices.

import type { EnergyState, Intention, ResetAnswer } from './types';

export type StoredIntention = Omit<Intention, 'doneThisWeek'>;

interface IntentionsDoc {
  v: 1;
  items: StoredIntention[];
  week: string;
  done: Record<string, number>;
}

interface TodayDoc {
  v: 1;
  date: string;
  state?: EnergyState;
  chosen?: { intentionId: string; start: string };
  /** Routine steps marked on a day with no plan. */
  done?: string[];
  skipped?: string[];
  /** Steps the user is doing the small version of today. */
  small?: string[];
  /** When the user tapped "I'm up". */
  upAt?: string;
  /** "Can't get going": when it was tapped and how far through the unstick steps. */
  stuck?: { at: string; step: number };
  /** The user closed the day in the app. */
  ended?: boolean;
  /** "You've been up a while": the getting-ready part is done, or partly. */
  chain?: 'done' | 'some';
  /** Today's space/body check. */
  reset?: ResetAnswer;
  /** Basics done today: suggestion id → when. */
  basics?: Record<string, string>;
  /** "Leave it for now": no suggestions until then. */
  restUntil?: string;
  /** "Finishing something first": the time the user picked, and the step after it. */
  finish?: { by: string; step: string };
  /** "On my way": which anchor, and when they left. */
  away?: { anchor: string; at: string };
}

const INTENTIONS_KEY = 'traverse.intentions';
const TODAY_KEY = 'traverse.today';
const NOT_FOR_ME_KEY = 'traverse.not-for-me';
const PLACE_KEY = 'traverse.place';

/** Monday-based week key, local time: e.g. "2026-03-09". */
export function weekKey(d: Date): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return dayKey(m);
}

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the app still works, it just forgets */
  }
}

function intentionsDoc(now: Date): IntentionsDoc {
  const doc = read<IntentionsDoc>(INTENTIONS_KEY);
  const week = weekKey(now);
  if (!doc || doc.v !== 1) return { v: 1, items: [], week, done: {} };
  // A new week starts fresh: counts reset, intentions stay.
  return doc.week === week ? doc : { ...doc, week, done: {} };
}

export function loadIntentions(now = new Date()): Intention[] {
  const doc = intentionsDoc(now);
  return doc.items.map(i => ({ ...i, doneThisWeek: doc.done[i.id] ?? 0 }));
}

export function saveIntention(item: StoredIntention, now = new Date()) {
  const doc = intentionsDoc(now);
  const items = doc.items.some(i => i.id === item.id)
    ? doc.items.map(i => (i.id === item.id ? item : i))
    : [...doc.items, item];
  write(INTENTIONS_KEY, { ...doc, items });
}

export function removeIntention(id: string, now = new Date()) {
  const doc = intentionsDoc(now);
  const { [id]: _, ...done } = doc.done;
  write(INTENTIONS_KEY, { ...doc, items: doc.items.filter(i => i.id !== id), done });
}

export function markIntentionDone(id: string, now = new Date()) {
  const doc = intentionsDoc(now);
  write(INTENTIONS_KEY, { ...doc, done: { ...doc.done, [id]: (doc.done[id] ?? 0) + 1 } });
}

export interface NotForMe {
  id: string;
  title: string;
}

/** Suggestions the user never wants. Kept on the device until brought back. */
export function loadNotForMe(): NotForMe[] {
  const list = read<NotForMe[]>(NOT_FOR_ME_KEY);
  return Array.isArray(list) ? list.filter(s => typeof s?.id === 'string' && typeof s?.title === 'string') : [];
}

export function saveNotForMe(item: NotForMe, hide: boolean) {
  const rest = loadNotForMe().filter(s => s.id !== item.id);
  write(NOT_FOR_ME_KEY, hide ? [...rest, { id: item.id, title: item.title }] : rest);
}

function todayDoc(now: Date): TodayDoc {
  const doc = read<TodayDoc>(TODAY_KEY);
  const date = dayKey(now);
  // Yesterday's state and choice are forgotten, by design.
  return doc && doc.v === 1 && doc.date === date ? doc : { v: 1, date };
}

export function loadToday(now = new Date()): {
  state?: EnergyState;
  chosen?: { intentionId: string; start: Date };
  done: string[];
  skipped: string[];
  small: string[];
  chain?: 'done' | 'some';
  reset?: ResetAnswer;
  basicsDone: Record<string, Date>;
  restUntil?: Date;
  finish?: { by: Date; step: string };
  away?: { anchor: string; at: Date };
  upAt?: Date;
  stuck?: { at: Date; step: number };
  ended: boolean;
} {
  const doc = todayDoc(now);
  return {
    done: doc.done ?? [],
    skipped: doc.skipped ?? [],
    small: doc.small ?? [],
    chain: doc.chain,
    reset: doc.reset,
    basicsDone: Object.fromEntries(Object.entries(doc.basics ?? {}).map(([k, v]) => [k, new Date(v)])),
    restUntil: doc.restUntil ? new Date(doc.restUntil) : undefined,
    finish: doc.finish ? { by: new Date(doc.finish.by), step: doc.finish.step } : undefined,
    away: doc.away ? { anchor: doc.away.anchor, at: new Date(doc.away.at) } : undefined,
    upAt: doc.upAt ? new Date(doc.upAt) : undefined,
    ended: doc.ended === true,
    stuck: doc.stuck ? { at: new Date(doc.stuck.at), step: doc.stuck.step } : undefined,
    state: doc.state,
    chosen: doc.chosen ? { intentionId: doc.chosen.intentionId, start: new Date(doc.chosen.start) } : undefined,
  };
}

export function saveTodayState(state: EnergyState | undefined, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), state });
}

export function chooseIntention(intentionId: string | null, start: Date | null, now = new Date()) {
  const doc = todayDoc(now);
  write(TODAY_KEY, {
    ...doc,
    chosen: intentionId && start ? { intentionId, start: start.toISOString() } : undefined,
  });
}

/** Mark a routine step done or skipped for today (no-plan days only). */
export function markTodayStep(stepId: string, status: 'done' | 'skipped', now = new Date()) {
  const doc = todayDoc(now);
  const key = status === 'done' ? 'done' : 'skipped';
  write(TODAY_KEY, { ...doc, [key]: [...new Set([...(doc[key] ?? []), stepId])] });
}

/** Do the small version of these steps today (device only, gone tomorrow). */
export function markSmall(stepIds: string[], now = new Date()) {
  const doc = todayDoc(now);
  write(TODAY_KEY, { ...doc, small: [...new Set([...(doc.small ?? []), ...stepIds])] });
}

export function saveChainAnswer(answer: 'done' | 'some', now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), chain: answer });
}

/** A basic (eat, step outside…) is done: not offered again for a while. */
export function markBasic(id: string, at = new Date(), now = at) {
  const doc = todayDoc(now);
  write(TODAY_KEY, { ...doc, basics: { ...(doc.basics ?? {}), [id]: at.toISOString() } });
}

/** Keep suggestions away until then (null: bring them back). */
export function saveRest(until: Date | null, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), restUntil: until ? until.toISOString() : undefined });
}

/** Finishing something first, until a time the user picked (null: ready now). */
export function saveFinish(finish: { by: Date; step: string } | null, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), finish: finish ? { by: finish.by.toISOString(), step: finish.step } : undefined });
}

/** The user has left for an anchor (null: not left yet after all). */
export function saveAway(away: { anchor: string; at: Date } | null, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), away: away ? { anchor: away.anchor, at: away.at.toISOString() } : undefined });
}

export function saveReset(answer: ResetAnswer, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), reset: answer });
}

export function markUp(at: Date | null, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), upAt: at ? at.toISOString() : undefined });
}

/** Start, advance (step = how many unstick steps are done) or clear "stuck". */
export function saveStuck(stuck: { at: Date; step: number } | null, now = new Date()) {
  write(TODAY_KEY, {
    ...todayDoc(now),
    stuck: stuck ? { at: stuck.at.toISOString(), step: stuck.step } : undefined,
  });
}

/**
 * A rough location, rounded to one decimal (~10 km) before it's stored. Used
 * on the device for daylight, and sent only to Open-Meteo if the user turns
 * weather on. Never to traverse's server.
 */
export function loadPlace(): { lat: number; lon: number } | null {
  const p = read<{ lat: number; lon: number }>(PLACE_KEY);
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null;
}

export function savePlace(place: { lat: number; lon: number } | null) {
  if (!place) {
    try { localStorage.removeItem(PLACE_KEY); } catch { /* noop */ }
    return;
  }
  const r = (n: number) => Math.round(n * 10) / 10;
  write(PLACE_KEY, { lat: r(place.lat), lon: r(place.lon) });
}

/** Close (or reopen) today. Tomorrow starts open, like everything else here. */
export function markEnded(ended: boolean, now = new Date()) {
  write(TODAY_KEY, { ...todayDoc(now), ended: ended || undefined });
}
