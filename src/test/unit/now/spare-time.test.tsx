import React from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { inputFromTimeBlocks, whatNow } from '@/lib/now';
import { spareBeforeLeaving } from '@/lib/now/from-time-blocks';
import { NowCard } from '@/components/today/NowView';
import type { TimeBlock } from '@/types/daily-plan';

// A real guest day: "running on empty" (75 min spare), coffee at 18:00, no travel.
const at = (h: number, m = 0) => new Date(2027, 0, 1, h, m);
const block = (id: string, start: Date, end: Date, type: string, status = 'pending') =>
  ({
    id, planId: 'p', activityName: id, activityType: type === 'anchor' ? 'commitment' : 'routine', isFixed: true,
    sequenceOrder: 0, status, startTime: start, endTime: end,
    metadata: { role: { type, required: true, chain_id: 'c' }, anchor_id: 'coffee' },
  }) as unknown as TimeBlock;
const day = (status = 'pending') => [
  block('Shower', at(15, 48), at(16, 8), 'chain-step', status),
  block('Get dressed', at(16, 8), at(16, 43), 'chain-step', status),
  block('Ready', at(16, 43), at(16, 45), 'exit-gate'),
  block('Coffee', at(18), at(19), 'anchor'),
];
const now = (d: Date, blocks = day()) => whatNow({ now: d, ...inputFromTimeBlocks(blocks) });

describe('the spare time chosen on Plan', () => {
  it('is in the start time on Today, the same amount Plan shows', () => {
    const a = now(at(12)).anchor!;
    expect(a.spareMinutes).toBe(spareBeforeLeaving(day(), at(18)));
    expect(a.spareMinutes).toBe(75);
    expect(a.startBy).toEqual(at(15, 48));
  });

  it('can be used up without anything being short, and shows the last start', () => {
    const r = now(at(16, 30));
    expect(r.shortfall).toBeNull();
    const { container } = render(<NowCard result={r} {...({ timeFormat: '24h' } as any)} />);
    expect(container.textContent).toMatch(/Start by (17:03|5:03)/);
    expect(container.textContent).not.toMatch(/behind|late|missed/i);
  });

  it('ends with the chain: only leaving is left', () => {
    expect(now(at(12), day('completed')).anchor!.spareMinutes).toBe(0);
  });
});
