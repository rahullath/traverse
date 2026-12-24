// Pick the help to show for where someone is. The device guesses from its
// own time zone, and the user can change it in Settings; it stays on the
// device. The public site may use the country the host already knows from
// the request. Nothing about location is stored or sent anywhere.

import type { Region } from './types';
import { gb } from './gb';
import { ie } from './ie';
import { us } from './us';
import { ca } from './ca';
import { au } from './au';
import { india } from './in';

export type { Region, HelpLine } from './types';

/** Every country with checked help lines. Add a new one here. */
export const REGIONS: Region[] = [gb, ie, us, ca, au, india];

/** Anywhere else: no numbers we haven't checked, a directory that has them. */
export const ANYWHERE: Region = {
  code: 'xx',
  name: 'Somewhere else',
  timeZones: [],
  emergency: { text: 'In danger right now, or hurt: call your local emergency number.', href: 'https://findahelpline.com' },
  urgent: [
    { name: 'Find A Helpline', what: 'Free, confidential helplines in over 130 countries, by phone, text or chat.', action: 'Find one near you', href: 'https://findahelpline.com' },
  ],
  checked: [{ source: 'https://findahelpline.com/about', on: '2026-12' }],
};

export const REGION_KEY = 'traverse.region';

export function regionByCode(code: string | null | undefined): Region | null {
  if (!code) return null;
  const c = code.toLowerCase();
  if (c === 'uk') return gb;
  return REGIONS.find(r => r.code === c) ?? (c === ANYWHERE.code ? ANYWHERE : null);
}

export function regionFromTimeZone(tz: string | null | undefined): Region | null {
  if (!tz) return null;
  return REGIONS.find(r => r.timeZones.includes(tz)) ?? null;
}

/** The device's choice, else its time zone, else anywhere. */
export function deviceRegion(): Region {
  try {
    const chosen = regionByCode(localStorage.getItem(REGION_KEY));
    if (chosen) return chosen;
  } catch { /* blocked storage: guess */ }
  try {
    return regionFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? ANYWHERE;
  } catch { return ANYWHERE; }
}

export function chooseRegion(code: string) {
  try { localStorage.setItem(REGION_KEY, code); } catch { /* blocked: this visit only */ }
}
