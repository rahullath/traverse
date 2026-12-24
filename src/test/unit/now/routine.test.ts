import { describe, it, expect } from 'vitest';
import { parseRoutine, defaultRoutine, applyRoutine, routineAfter, type RoutineStep } from '@/lib/chains/routine';
import { CHAIN_TEMPLATES } from '@/lib/chains/templates';
import { ChainGenerator } from '@/lib/chains/chain-generator';
import { inputFromTimeBlocks, whatNow, stepsFromRoutine } from '@/lib/now';
import type { TimeBlock } from '@/types/daily-plan';

const mine: RoutineStep[] = [
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
  { id: 'coffee', name: 'Coffee', minutes: 10, tier: 'optional' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
  { id: 'skin', name: 'Skincare', minutes: 10, tier: 'optional', linked: true },
  { id: 'dress', name: 'Get dressed', minutes: 10, tier: 'essential' },
];

describe('parseRoutine', () => {
  it('accepts a clean routine unchanged', () => {
    expect(parseRoutine(mine)).toEqual(mine.map((s, i) => ({ ...s, linked: i > 0 && s.linked === true })));
  });

  it('rejects junk', () => {
    expect(parseRoutine('nope')).toBeNull();
    expect(parseRoutine([{ name: '', minutes: 5 }])).toBeNull();
    expect(parseRoutine([{ name: 'x', minutes: 999 }])).toBeNull();
    expect(parseRoutine([{ name: 'x'.repeat(61), minutes: 5 }])).toBeNull();
    expect(parseRoutine(Array.from({ length: 31 }, (_, i) => ({ name: `s${i}`, minutes: 1 })))).toBeNull();
  });

  it('keeps one keystone, never links the first step, and makes ids unique and safe', () => {
    const r = parseRoutine([
      { id: 'a', name: 'A', minutes: 1, tier: 'keystone', linked: true },
      { id: 'a', name: 'B', minutes: 1, tier: 'keystone' },
      { id: 'exit-gate', name: 'C', minutes: 1 },
      { id: 'DROP TABLE', name: 'Make tea!', minutes: 1, tier: 'bogus' },
    ])!;
    expect(r.map(s => s.tier)).toEqual(['keystone', 'essential', 'essential', 'essential']);
    expect(r[0].linked).toBe(false);
    expect(new Set(r.map(s => s.id)).size).toBe(4);
    expect(r[2].id).not.toBe('exit-gate');
    expect(r[3].id).toBe('make-tea');
  });
});

describe('defaultRoutine', () => {
  it('starts from the class template, marks the keystone preference, drops anchor steps', () => {
    const r = defaultRoutine('shower');
    expect(r.find(s => s.tier === 'keystone')?.name).toBe('Shower');
    expect(r.some(s => s.id === 'exit-gate' || s.id === 'leave')).toBe(false);
  });
});

describe('applyRoutine', () => {
  it('replaces personal template steps and keeps the exit gate last', () => {
    const t = applyRoutine(CHAIN_TEMPLATES.class, mine);
    expect(t.steps.map(s => s.id)).toEqual(['cat', 'coffee', 'shower', 'skin', 'dress', 'exit-gate']);
    expect(t.steps.find(s => s.id === 'coffee')).toMatchObject({ is_required: false, can_skip_when_late: true, tier: 'optional' });
    expect(t.steps.find(s => s.id === 'skin')?.after).toEqual(['shower']);
    expect(routineAfter(mine).get('cat')).toBeUndefined();
  });
});

describe('chain generator with a routine', () => {
  it('writes tier, order and keystone into block metadata', async () => {
    const gen = new ChainGenerator();
    const start = new Date(2026, 2, 10, 14, 0);
    const chains = await gen.generateChainsForDate(
      [{ id: 'a1', title: 'Class', start, end: new Date(start.getTime() + 3600_000), type: 'class', source: 'manual' } as any],
      { userId: 'u', date: start, chainRoutine: mine, config: { currentLocation: { name: 'Home', latitude: 0, longitude: 0 } } as any },
    );
    const blocks = gen.convertChainToTimeBlocks(chains[0], 'plan') as unknown as TimeBlock[];
    const skin = blocks.find(b => b.activityName === 'Skincare')!;
    expect(skin.metadata?.step_tier).toBe('optional');
    expect(skin.metadata?.step_after).toEqual(['shower']);
    const shower = blocks.find(b => b.activityName === 'Shower')!;
    expect(shower.metadata?.triage?.is_keystone).toBe(true);
  });
});

describe('engine reads the routine', () => {
  const at = (h: number, m = 0) => new Date(2026, 2, 10, h, m);
  let seq = 0;
  const block = (name: string, tmpl: string, tier: string, after?: string[], status = 'pending'): TimeBlock => ({
    id: `b${++seq}`, planId: 'p', startTime: at(9), endTime: at(9, 10), activityType: 'task', activityName: name,
    isFixed: true, sequenceOrder: seq, status: status as any, createdAt: at(0), updatedAt: at(0),
    metadata: { role: { type: 'chain-step', required: tier !== 'optional' }, anchor_id: 'a1', template_step_id: tmpl, step_tier: tier as any, step_after: after },
  });

  it('uses declared tiers and resolves links to block ids', () => {
    const blocks = [block('Shower', 'shower', 'keystone'), block('Skincare', 'skin', 'optional', ['shower']), block('Coffee', 'coffee', 'optional')];
    const { steps } = inputFromTimeBlocks(blocks);
    expect(steps.map(s => s.tier)).toEqual(['keystone', 'optional', 'optional']);
    expect(steps[1].after).toEqual([blocks[0].id]);
    const r = whatNow({ now: at(8), anchors: [], steps });
    // Skincare waits for the shower; coffee floats.
    expect(r.next.map(s => s.name)).toEqual(['Shower', 'Coffee']);
  });

  it('declared tier beats the keystone name match', () => {
    const { steps } = inputFromTimeBlocks([block('Shower', 'shower', 'essential')], { keystone: 'shower' });
    expect(steps[0].tier).toBe('essential');
  });

  it('builds steps straight from the routine on a no-plan day', () => {
    const steps = stepsFromRoutine(mine, { done: ['routine:cat'] });
    expect(steps[0].done).toBe(true);
    expect(steps.find(s => s.name === 'Skincare')?.after).toEqual(['routine:shower']);
    const r = whatNow({ now: at(10), anchors: [], steps });
    expect(r.next.map(s => s.name)).toEqual(['Coffee', 'Shower', 'Get dressed']);
    expect(r.keystonePending).toBe(true);
  });
});
