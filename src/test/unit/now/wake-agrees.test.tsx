import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render } from '@testing-library/react';
import { wakeTarget } from '@/lib/now';
import { needFor, TomorrowCard } from '@/components/today/NowView';
import { DEFAULT_WAKE, currentPlanWake, forgetOldWakes, rememberOldWake } from '@/lib/rhythm';
import { planFromUsualWeek } from '@/lib/anchors/auto-plan';

// Settings said 8:00 while the app talked about 7:00. Settings, Plan, the
// automatic plan and the chain have to agree on when the day starts.

const at = (day: number, h: number, m = 0) => new Date(2027, 0, day, h, m);
const iso = (d: Date) => d.toISOString();
afterEach(() => localStorage.clear());

describe('one wake time', () => {
  it('the automatic plan starts from the same default Settings shows', async () => {
    const bodies: any[] = [];
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.body) { bodies.push(JSON.parse(String(init.body))); return new Response('{}'); }
      return new Response(JSON.stringify({
        anchors: [{ id: 'u', title: 'Class', weekdays: [0, 1, 2, 3, 4, 5, 6, 7], start_time: '12:00', minutes: 60, anchor_type: 'class', location_label: null, travel_minutes: 0, max_late_minutes: 10, soft: false }],
        changes: [], kinds: {}, planned: null,
      }));
    }) as unknown as typeof fetch;
    await planFromUsualWeek({ date: '2027-01-04', now: at(3, 18), fetcher });
    expect(bodies).toHaveLength(1);
    expect(new Date(bodies[0].wakeTime).getHours()).toBe(Number(DEFAULT_WAKE.slice(0, 2)));
    expect(DEFAULT_WAKE).toBe('08:00');
  });

  it('changing Settings from 7 to 8 reaches days already planned', () => {
    rememberOldWake('07:00', at(2, 12));
    expect(currentPlanWake(iso(at(2, 7)))).toBeNull();
    expect(currentPlanWake(iso(at(3, 7)))).toBeNull();
  });

  it('a wake time picked by hand for the day stays, and so does one planned after the change', () => {
    rememberOldWake('07:00', at(2, 12));
    expect(currentPlanWake(iso(at(3, 6, 15)))).toBe(iso(at(3, 6, 15)));
    forgetOldWakes('2027-01-03');
    expect(currentPlanWake(iso(at(3, 7)))).toBe(iso(at(3, 7)));
    expect(currentPlanWake(iso(at(2, 7)))).toBeNull();
  });
});

describe('the chain’s spare time doesn’t drag the wake time earlier', () => {
  const block = (id: string, name: string, type: string, role: string, s: Date, e: Date, extra = {}) => ({
    id, planId: 'p', activityName: name, activityType: type, isFixed: true, sequenceOrder: 1, status: 'pending',
    startTime: s, endTime: e, metadata: { role: { type: role, required: true }, anchor_id: 'x', ...extra },
  }) as any;
  // Class at 10:00, 30 min away. Chain 07:30 to 08:45, then 45 min spare.
  const blocks = [
    block('a', 'Shower', 'routine', 'chain-step', at(3, 7, 30), at(3, 8, 45)),
    block('x', 'Class', 'commitment', 'anchor', at(3, 10), at(3, 11), { timing_signals: { travel_duration_minutes: 30 } }),
  ];

  it('8:00 still works, so 8:00 it is', () => {
    const need = needFor(blocks)!;
    expect(need).toMatchObject({ by: at(3, 7, 30), latest: at(3, 8, 15) });
    expect(wakeTarget({ needBy: need.by, latest: need.latest, title: 'Class', usual: at(3, 8) }))
      .toMatchObject({ at: at(3, 8), mode: 'room', needBy: at(3, 8, 15) });
  });

  it('when 9:00 wouldn’t work, it says earlier, spare time included', () => {
    const need = needFor(blocks)!;
    expect(wakeTarget({ needBy: need.by, latest: need.latest, title: 'Class', usual: at(3, 9) }))
      .toMatchObject({ at: at(3, 7, 30), mode: 'earlier' });
  });

  it('the tomorrow card says the same time', () => {
    const text = (wakeAt: Date) => render(<TomorrowCard blocks={blocks} timeFormat="clock" wakeAt={wakeAt} />).container.textContent;
    expect(text(at(3, 8))).toContain('starts around 08:00');
    expect(text(at(3, 9))).toContain('starts around 07:30');
  });
});
