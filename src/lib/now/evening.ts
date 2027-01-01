// The end of the day: up to three small things that make tomorrow easier.
// The list is the user's and stays; what was done tonight is forgotten by
// morning. Nothing is counted, and nothing undone is ever mentioned.
// Device only, like the rest of local-store.

import { dayKey } from './local-store';

export interface EveningThing {
  id: string;
  name: string;
  /** The version for a bad night. Still counts. */
  small?: string;
}

export const EVENING_MAX = 3;

export const EVENING_IDEAS: readonly EveningThing[] = [
  { id: 'teeth', name: 'Brush teeth', small: 'Just rinse' },
  { id: 'phone', name: 'Phone on charge, away from the bed', small: 'Phone on charge' },
  { id: 'clothes', name: 'Clothes out for tomorrow', small: 'Just the top' },
  { id: 'bag', name: 'Bag packed, by the door', small: 'Keys by the door' },
  { id: 'face', name: 'Wash face', small: 'A splash of water' },
  { id: 'water', name: 'A glass of water by the bed' },
  { id: 'kitchen', name: 'Clear the kitchen side', small: 'One mug' },
];

const KEY = 'traverse.evening';

interface EveningDoc {
  v: 1;
  items: EveningThing[];
  night: string;
  done: string[];
  small: string[];
}

export interface Evening {
  items: EveningThing[];
  done: string[];
  small: string[];
}

/** Until 5am it's still last night. */
export function nightKey(now: Date): string {
  const d = new Date(now);
  if (d.getHours() < 5) d.setDate(d.getDate() - 1);
  return dayKey(d);
}

export function loadEvening(now = new Date()): Evening {
  let doc: EveningDoc | null = null;
  try { doc = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* blocked or broken: start empty */ }
  if (!doc || doc.v !== 1 || !Array.isArray(doc.items)) return { items: [], done: [], small: [] };
  const tonight = doc.night === nightKey(now);
  return { items: doc.items.slice(0, EVENING_MAX), done: tonight ? doc.done ?? [] : [], small: tonight ? doc.small ?? [] : [] };
}

export function saveEvening(e: Evening, now = new Date()): Evening {
  const ids = new Set(e.items.map(i => i.id));
  const next: Evening = {
    items: e.items.slice(0, EVENING_MAX),
    done: e.done.filter(id => ids.has(id)),
    small: e.small.filter(id => ids.has(id)),
  };
  try { localStorage.setItem(KEY, JSON.stringify({ v: 1, night: nightKey(now), ...next })); } catch { /* works for this visit */ }
  return next;
}
