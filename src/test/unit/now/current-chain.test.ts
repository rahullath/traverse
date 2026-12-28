import { describe, it, expect } from 'vitest';
import { inputFromTimeBlocks, withCurrentChain } from '@/lib/now';
import type { RoutineStep } from '@/lib/chains/routine';
import type { TimeBlock } from '@/types/daily-plan';

const PLANNED = '2026-03-10T07:00:00Z';
const LATER = '2026-03-10T08:00:00Z';
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 2, 10, h, m));

const step = (id: string, name: string, from: number, to: number, status = 'pending') => ({
  id: `block-${id}`, planId: 'p', activityName: name, activityType: 'routine', isFixed: false, sequenceOrder: from, status,
  startTime: at(9, from), endTime: at(9, to), createdAt: PLANNED,
  metadata: { role: { type: 'chain-step', required: true }, anchor_id: 'a', template_step_id: id, step_tier: 'essential', step_small: 'old small', step_small_minutes: 1 },
}) as unknown as TimeBlock;
const gate = { ...step('exit-gate', 'Check you have everything', 30, 32), metadata: { role: { type: 'exit-gate' }, anchor_id: 'a', template_step_id: 'exit-gate' } } as unknown as TimeBlock;
const anchor = { ...step('x', 'Class', 0, 1), id: 'anchor', activityType: 'commitment', startTime: at(10), endTime: at(11), metadata: { role: { type: 'anchor' }, anchor_id: 'a' } } as unknown as TimeBlock;
const day = (waterStatus = 'pending', showerStatus = 'pending') =>
  [step('water', 'Water', 0, 5, waterStatus), step('shower', 'Shower', 5, 20, showerStatus), step('dress', 'Get dressed', 20, 30, showerStatus), gate, anchor];

const edited: RoutineStep[] = [
  { id: 'water', name: 'Big glass of water', minutes: 2, tier: 'essential' },
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
  { id: 'dress', name: 'Get dressed', minutes: 10, tier: 'keystone', linked: true },
];

describe('a chain edited after the day was planned', () => {
  it('shows the edited steps, keeps ticks and leaves the door check and anchor alone', () => {
    const blocks = withCurrentChain(day('completed'), { steps: edited, updatedAt: LATER });
    const { steps, anchors } = inputFromTimeBlocks(blocks);
    expect(steps.map(s => s.name)).toEqual(['Big glass of water', 'Feed cat', 'Get dressed', 'Check you have everything']);
    expect(steps[0]).toMatchObject({ id: 'block-water', done: true, minutes: 2 });
    expect(steps[0].small).toBeUndefined();
    expect(steps[1]).toMatchObject({ id: 'routine:cat', done: false, minutes: 5 });
    expect(steps[2]).toMatchObject({ id: 'block-dress', tier: 'keystone', after: ['routine:cat'] });
    expect(anchors).toHaveLength(1);
    // It still finishes when the planned one did.
    expect(+new Date(blocks.find(b => b.id === 'block-dress')!.endTime)).toBe(+at(9, 30));
  });

  it('a new step ticked on the device shows as done', () => {
    const blocks = withCurrentChain(day(), { steps: edited, updatedAt: LATER }, { done: ['routine:cat'] });
    expect(blocks.find(b => b.id === 'routine:cat')?.status).toBe('completed');
  });

  it('leaves the day as it is when nothing was edited since, or getting ready is finished', () => {
    const d = day();
    expect(withCurrentChain(d, { steps: edited, updatedAt: PLANNED })).toBe(d);
    expect(withCurrentChain(d, { steps: edited, updatedAt: null })).toBe(d);
    expect(withCurrentChain(d, null)).toBe(d);
    const finished = day('completed', 'completed');
    expect(withCurrentChain(finished, { steps: edited, updatedAt: LATER })).toBe(finished);
  });
});
