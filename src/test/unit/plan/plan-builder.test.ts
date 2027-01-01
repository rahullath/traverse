import { describe, it, expect } from 'vitest';
import { ChainGenerator } from '@/lib/chains/chain-generator';
import { carryOverStatus, chainBlocksForPlan, parseChainPreferences } from '@/lib/daily-plan/plan-blocks';
import type { RoutineStep } from '@/lib/chains/routine';
import type { TimeBlock } from '@/types/daily-plan';

const mine: RoutineStep[] = [
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
];
const here = { config: { currentLocation: { name: 'Home', latitude: 0, longitude: 0 } } } as any;

function asBlocks(rows: ReturnType<typeof chainBlocksForPlan>, prefix: string): TimeBlock[] {
  return rows.map((r, i) => ({
    id: `${prefix}${i}`,
    planId: r.plan_id,
    startTime: new Date(r.start_time),
    endTime: new Date(r.end_time),
    activityType: r.activity_type,
    activityName: r.activity_name,
    isFixed: r.is_fixed,
    sequenceOrder: r.sequence_order,
    status: r.status ?? 'pending',
    metadata: r.metadata,
  })) as TimeBlock[];
}

describe('plan builder: anchors + chains only', () => {
  it('a plan is the chain toward the anchor — no focus blocks, meals, buffers or tail', async () => {
    const gen = new ChainGenerator();
    const start = new Date(2026, 2, 10, 14, 0);
    const chains = await gen.generateChainsForDate(
      [{ id: 'a1', title: 'Class', start, end: new Date(start.getTime() + 3600_000), type: 'class', source: 'manual' } as any],
      { userId: 'u', date: start, chainRoutine: mine, ...here },
    );
    const names = chainBlocksForPlan(chains, 'p', gen).map(r => r.activity_name);
    expect(names).toEqual(expect.arrayContaining(['Feed cat', 'Shower', 'Class']));
    for (const filler of ['Primary Focus Block', 'Reset/Admin', 'Dinner', 'Evening Routine', 'Transition', 'Lunch']) {
      expect(names).not.toContain(filler);
    }
  });

  it('a no-anchor day keeps the steps and drops the made-up anchor and travel', async () => {
    const gen = new ChainGenerator();
    const day = new Date(2026, 2, 10, 9, 0);
    const chains = await gen.generateChainsForDate([], {
      userId: 'u', date: day, wakeTime: day, sleepTime: new Date(2026, 2, 10, 23), planStart: day,
      allowNoAnchorFallback: true, chainRoutine: mine, ...here,
    });
    const rows = chainBlocksForPlan(chains, 'p', gen);
    expect(rows.map(r => r.activity_name)).toEqual(expect.arrayContaining(['Feed cat', 'Shower']));
    expect(rows.every(r => !['anchor', 'travel_there', 'travel_back'].includes(r.metadata?.commitment_envelope?.envelope_type ?? ''))).toBe(true);
    expect(rows.every(r => new Date(r.end_time) > new Date(r.start_time))).toBe(true);
  });

  it('recalculating keeps what was done or skipped, even though every time moved', async () => {
    const gen = new ChainGenerator();
    const at = (h: number) => new Date(2026, 2, 10, h, 0);
    const anchor = (s: Date) => [{ id: 'a1', title: 'Class', start: s, end: new Date(s.getTime() + 3600_000), type: 'class', source: 'manual' } as any];
    const before = asBlocks(chainBlocksForPlan(await gen.generateChainsForDate(anchor(at(14)), { userId: 'u', date: at(14), chainRoutine: mine, ...here }), 'p', gen), 'old');
    before.find(b => b.activityName === 'Feed cat')!.status = 'completed';
    before.find(b => b.activityName === 'Shower')!.status = 'skipped';
    const after = asBlocks(chainBlocksForPlan(await gen.generateChainsForDate(anchor(at(16)), { userId: 'u', date: at(16), chainRoutine: mine, ...here }), 'p', gen), 'new');

    const carried = carryOverStatus(before, after);
    const byName = Object.fromEntries(carried.map(c => [after.find(b => b.id === c.id)!.activityName, c.status]));
    expect(byName).toEqual({ 'Feed cat': 'completed', Shower: 'skipped' });
  });

  it('reads all chain preferences from one blob and survives junk', () => {
    const p = parseChainPreferences({
      chain_routine: mine,
      chain_step_overrides: { shower: { duration_estimate: 20 }, bad: 'x' },
      chain_custom_steps: [{ id: 'x', name: 'Water plants' }, { nope: true }],
    });
    expect(p.routine?.map(s => s.name)).toEqual(['Feed cat', 'Shower']);
    expect(p.overrides).toEqual({ shower: { name: undefined, duration_estimate: 20, disabled: false } });
    expect(p.customSteps).toHaveLength(1);
    expect(parseChainPreferences(null)).toEqual({ routine: null, overrides: undefined, customSteps: [] });
  });
});
