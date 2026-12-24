import { describe, it, expect } from 'vitest';
import { ChainGenerator } from '@/lib/chains/chain-generator';
import { chainBlocksForPlan } from '@/lib/daily-plan/plan-blocks';
import type { RoutineStep } from '@/lib/chains/routine';
import type { LocationTravelProfile } from '@/lib/travel/location-travel-profiles';

// The real day (21 Dec): an NHS Teams call at 10:00 from home, then
// TLScontact in the city centre at 12:45. The old builder repeated the whole
// morning chain for TLScontact (starting during the Teams call), put "leave
// by" 45 min early, went home and straight back out, and added recovery.

const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m);
const mine: RoutineStep[] = [
  { id: 'brush', name: 'Hygiene (brush teeth)', minutes: 5, tier: 'essential' },
  { id: 'cat', name: 'Feed Cat', minutes: 5, tier: 'essential' },
  { id: 'eat', name: 'Eat Breakfast', minutes: 10, tier: 'optional' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
  { id: 'dress', name: 'Get Dressed', minutes: 10, tier: 'essential' },
];
const city: LocationTravelProfile = {
  id: 'p', user_id: 'u', label: 'City Centre', normalized_label: 'city centre',
  travel_minutes: 30, departure_slots: [], strict_by_default: true, active: true,
};
const opts = {
  userId: 'u', date: at(0), chainRoutine: mine,
  locationTravelProfiles: new Map([['city centre', city]]),
  config: { currentLocation: { name: 'Home' } },
} as any;
const anchor = (id: string, title: string, start: Date, end: Date, where?: string) =>
  ({ id, title, start, end, type: 'appointment', must_attend: true, location: where, location_label: where }) as any;

async function build(anchors: any[], extra: Record<string, unknown> = {}) {
  const gen = new ChainGenerator();
  const rows = chainBlocksForPlan(await gen.generateChainsForDate(anchors, { ...opts, ...extra }), 'p', gen);
  return rows.map(r => ({
    name: r.activity_name,
    type: r.activity_type,
    role: r.metadata?.role?.type,
    envelope: r.metadata?.commitment_envelope?.envelope_type,
    start: new Date(r.start_time),
    end: new Date(r.end_time),
  }));
}

describe('a day with two anchors', () => {
  it('the morning chain happens once, before the first anchor', async () => {
    const rows = await build([
      anchor('teams', 'NHS Teams', at(10), at(11)),
      anchor('tls', 'TLScontact', at(12, 45), at(13, 45), 'City Centre'),
    ]);
    for (const step of mine) expect(rows.filter(r => r.name === step.name)).toHaveLength(1);
    const shower = rows.find(r => r.name === 'Shower')!;
    expect(shower.end <= at(10)).toBe(true);
  });

  it('nothing is scheduled inside an anchor', async () => {
    const rows = await build([
      anchor('teams', 'NHS Teams', at(10), at(11)),
      anchor('tls', 'TLScontact', at(12, 45), at(13, 45), 'City Centre'),
    ]);
    for (const r of rows.filter(r => r.role !== 'anchor')) {
      const inside = r.start < at(11) && r.end > at(10);
      expect(inside, `${r.name} ${r.start.toTimeString()}`).toBe(false);
    }
  });

  it('an online call has no travel; the trip out leaves at the real leave time', async () => {
    const rows = await build([
      anchor('teams', 'NHS Teams', at(10), at(11)),
      anchor('tls', 'TLScontact', at(12, 45), at(13, 45), 'City Centre'),
    ]);
    const travel = rows.filter(r => r.type === 'travel');
    expect(travel.map(r => r.name)).toEqual(['Travel to TLScontact', 'Travel from TLScontact']);
    expect(travel[0].start).toEqual(at(12, 15));
    expect(travel[0].end).toEqual(at(12, 45));
    // The exit gate sits right before leaving, not 45 min earlier.
    const gate = rows.find(r => r.role === 'exit-gate' && r.start > at(11))!;
    expect(gate.end).toEqual(at(12, 15));
    // Nobody "exits" for a call at home.
    expect(rows.find(r => r.role === 'exit-gate' && r.end <= at(10))!.name).toBe('Ready for NHS Teams');
  });

  it('no recovery blocks: free time is free time', async () => {
    const rows = await build([anchor('tls', 'TLScontact', at(12, 45), at(13, 45), 'City Centre')]);
    expect(rows.some(r => r.role === 'recovery' || r.name === 'Recovery')).toBe(false);
  });

  it('two anchors in the same place close together: stay out, no trip home and back', async () => {
    const rows = await build([
      anchor('a', 'Seminar', at(10), at(11), 'City Centre'),
      anchor('b', 'TLScontact', at(12, 45), at(13, 45), 'City Centre'),
    ]);
    expect(rows.filter(r => r.type === 'travel').map(r => r.name)).toEqual(['Travel to Seminar', 'Travel from TLScontact']);
  });

  it('far apart in the same place: go home in between', async () => {
    const rows = await build([
      anchor('a', 'Seminar', at(9), at(10), 'City Centre'),
      anchor('b', 'TLScontact', at(15), at(16), 'City Centre'),
    ]);
    expect(rows.filter(r => r.type === 'travel')).toHaveLength(4);
  });

  it("the energy answer sets the spare time before leaving, and nothing else", async () => {
    const tls = [anchor('tls', 'TLScontact', at(12, 45), at(13, 45), 'City Centre')];
    const chainEnd = async (margin: number) =>
      (await build(tls, { marginMinutes: margin })).filter(r => r.type !== 'travel' && r.role !== 'anchor').reduce((t, r) => Math.max(t, +r.end), 0);
    expect(new Date(await chainEnd(20))).toEqual(at(11, 55)); // leave 12:15 − 20
    expect(new Date(await chainEnd(75))).toEqual(at(11, 0)); //  leave 12:15 − 75
    const travel = (await build(tls, { marginMinutes: 75 })).find(r => r.type === 'travel')!;
    expect(travel.start).toEqual(at(12, 15));
  });
});
