import { describe, it, expect } from 'vitest';
import {
  whatNow,
  anchorFromIntention,
  inputFromTimeBlocks,
  type Anchor,
  type Intention,
  type Step,
} from '@/lib/now';
import type { TimeBlock } from '@/types/daily-plan';

// Scenarios come from real days described in stateless-plan-brainstorm.txt and
// ideas.txt: the 9am class, the 2pm class when up at 9, two anchors in a day,
// spring break with nothing on, and running late.

const at = (h: number, m = 0) => new Date(2026, 2, 10, h, m, 0, 0);

/** The activation chain from the notes, with shower as keystone. */
function morningChain(): Step[] {
  return [
    { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
    { id: 'bath', name: 'Bathroom', minutes: 10, tier: 'essential' },
    { id: 'brush', name: 'Brush', minutes: 5, tier: 'essential' },
    { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
    { id: 'skin', name: 'Skincare', minutes: 10, tier: 'optional', after: ['shower'] },
    { id: 'ready', name: 'Get ready', minutes: 10, tier: 'essential', after: ['shower'] },
    { id: 'eat', name: 'Cook and eat', minutes: 20, tier: 'optional' },
  ];
}

const gate = (anchorId: string, after: string[] = ['cat', 'bath', 'brush', 'shower', 'skin', 'ready', 'eat']): Step => ({
  id: `gate-${anchorId}`,
  name: 'Exit gate',
  minutes: 5,
  tier: 'essential',
  anchorId,
  after,
});

const klass = (h: number, travel = 45, maxLate = 0): Anchor => ({
  id: `class-${h}`,
  title: 'Class',
  start: at(h),
  end: at(h + 2),
  travelMinutes: travel,
  maxLateMinutes: maxLate,
});

const intentions: Intention[] = [
  { id: 'guitar', title: 'Guitar', kind: 'learning', minutes: 30, energy: 'medium', where: 'home', timesPerWeek: 3, doneThisWeek: 0 },
  { id: 'laundry', title: 'Laundry', kind: 'chore', minutes: 45, energy: 'low', where: 'home', timesPerWeek: 1, doneThisWeek: 0 },
  { id: 'park', title: 'Walk in the park', kind: 'outdoors', minutes: 60, energy: 'low', where: 'out', timeOfDay: ['afternoon'], timesPerWeek: 2, doneThisWeek: 0 },
  { id: 'project', title: 'Side project', kind: 'making', minutes: 120, energy: 'high', where: 'home', timesPerWeek: 2, doneThisWeek: 0 },
  { id: 'book', title: 'Read', kind: 'learning', minutes: 30, energy: 'low', where: 'home', timeOfDay: ['evening'], timesPerWeek: 4, doneThisWeek: 4 },
];

describe('whatNow — 9am class', () => {
  const steps = [...morningChain(), gate('class-9')];
  // prep = 5+10+5+15+10+10+20+5 = 80 min; leave 8:15 → start by 6:55.

  it('gives the one time that matters and the first steps', () => {
    const r = whatNow({ now: at(6, 41), anchors: [klass(9)], steps });
    expect(r.phase).toBe('toward-anchor');
    expect(r.anchor?.leaveBy).toEqual(at(8, 15));
    expect(r.anchor?.startBy).toEqual(at(6, 55));
    expect(r.slackMinutes).toBe(14);
    expect(r.next.map(s => s.id)).toEqual(['cat', 'bath', 'brush']);
    expect(r.shortfall).toBeNull();
    expect(r.keystonePending).toBe(true);
  });

  it('does not offer intentions when there is no real room', () => {
    const r = whatNow({ now: at(6, 41), anchors: [klass(9)], steps, intentions });
    expect(r.offers).toEqual([]);
  });
});

describe('whatNow — 2pm class, up at 9', () => {
  const steps = [...morningChain(), gate('class-14')];

  it('reports free time as free time, not as rest blocks', () => {
    const r = whatNow({ now: at(9), anchors: [klass(14)], steps });
    // leave 13:15, start by 11:55 → 175 min free
    expect(r.slackMinutes).toBe(175);
  });

  it('still lets the chain start now — the chain is not pinned to the clock', () => {
    const r = whatNow({ now: at(9), anchors: [klass(14)], steps });
    expect(r.next[0].id).toBe('cat');
  });

  it('offers intentions that fit the gap', () => {
    const r = whatNow({ now: at(9), anchors: [klass(14)], steps, intentions, state: 'ready' });
    expect(r.offers.length).toBeGreaterThan(0);
    expect(r.offers.length).toBeLessThanOrEqual(2);
    for (const o of r.offers) expect(o.intention.minutes).toBeLessThanOrEqual(r.roomMinutes);
    // Already done 4/4 this week → never offered.
    expect(r.offers.map(o => o.intention.id)).not.toContain('book');
  });
});

describe('whatNow — flexible order', () => {
  it('keeps steps gated behind their constraints and lets the rest float', () => {
    const steps = morningChain().map(s => (['cat', 'bath', 'brush'].includes(s.id) ? { ...s, done: true } : s));
    const r = whatNow({ now: at(9), anchors: [klass(14)], steps: [...steps, gate('class-14')] });
    // Skincare and get-ready wait for shower; eat floats.
    expect(r.next.map(s => s.id)).toEqual(['shower', 'eat']);
  });

  it('leaves the exit gate for last', () => {
    const steps = morningChain().map(s => ({ ...s, done: s.id !== 'eat' }));
    const r = whatNow({ now: at(12), anchors: [klass(14)], steps: [...steps, gate('class-14')] });
    expect(r.next.map(s => s.id)).toEqual(['eat']);
    const r2 = whatNow({
      now: at(12),
      anchors: [klass(14)],
      steps: [...steps.map(s => ({ ...s, done: true })), gate('class-14')],
    });
    expect(r2.next.map(s => s.id)).toEqual(['gate-class-14']);
  });
});

describe('whatNow — running late: the user chooses what goes', () => {
  const steps = [...morningChain(), gate('class-9')];

  it('suggests optional drops, largest first, and never the keystone', () => {
    // 80 min of prep, latest leave 8:15. At 7:15 there are 60 min → 20 short.
    const r = whatNow({ now: at(7, 15), anchors: [klass(9)], steps });
    expect(r.shortfall).not.toBeNull();
    expect(r.shortfall!.minutesShort).toBe(20);
    expect(r.shortfall!.suggestedDrops.map(s => s.id)).toEqual(['eat']);
    expect(r.shortfall!.fixableWithOptional).toBe(true);
    const all = [...r.shortfall!.suggestedDrops, ...r.shortfall!.locked];
    expect(all.map(s => s.id)).not.toContain('shower');
  });

  it('lists essentials as locked, not removed, when optional is not enough', () => {
    // At 7:45 there are 30 min for 80 → 50 short. Optional = 30.
    const r = whatNow({ now: at(7, 45), anchors: [klass(9)], steps });
    expect(r.shortfall!.minutesShort).toBe(50);
    expect(r.shortfall!.fixableWithOptional).toBe(false);
    expect(r.shortfall!.fixableAtAll).toBe(true);
    expect(r.shortfall!.locked.map(s => s.id)).toContain('ready');
  });

  it('respects an acceptable lateness window', () => {
    const r = whatNow({ now: at(7, 15), anchors: [klass(9, 45, 20)], steps });
    expect(r.shortfall).toBeNull();
    expect(r.slackMinutes).toBeLessThan(0); // a bit behind, still inside the window
  });
});

describe('whatNow — two anchors in one day', () => {
  const dentist: Anchor = { id: 'dentist', title: 'Dentist', start: at(15), end: at(15, 45), travelMinutes: 20, maxLateMinutes: 0 };

  it('runs the activation chain once, for the first anchor', () => {
    const steps = [...morningChain(), gate('class-10'), gate('dentist')];
    const r = whatNow({ now: at(8), anchors: [klass(10, 30), dentist], steps });
    expect(r.anchor?.id).toBe('class-10');
    expect(r.later.map(a => a.id)).toEqual(['dentist']);
    // The dentist only needs its own exit gate.
    expect(r.later[0].startBy).toEqual(at(14, 35));
  });

  it('is at the anchor during it, and shows what comes after', () => {
    const steps = [...morningChain().map(s => ({ ...s, done: true })), gate('class-10'), gate('dentist')];
    const r = whatNow({ now: at(11), anchors: [klass(10, 30), dentist], steps });
    expect(r.phase).toBe('at-anchor');
    expect(r.next).toEqual([]);
    expect(r.later.map(a => a.id)).toEqual(['dentist']);
  });

  it('between anchors, aims at the next one and offers the gap', () => {
    const steps = [
      ...morningChain().map(s => ({ ...s, done: true })),
      { ...gate('class-10'), done: true },
      gate('dentist'),
    ];
    const r = whatNow({ now: at(12, 30), anchors: [klass(10, 30), dentist], steps, intentions, state: 'ready' });
    expect(r.phase).toBe('toward-anchor');
    expect(r.anchor?.id).toBe('dentist');
    expect(r.next.map(s => s.id)).toEqual(['gate-dentist']);
    expect(r.slackMinutes).toBe(125); // start by 14:35
    expect(r.offers.length).toBeGreaterThan(0);
  });
});

describe('whatNow — spring break, nothing on', () => {
  it('keeps the activation chain available and says the keystone is waiting', () => {
    const r = whatNow({ now: at(11), anchors: [], steps: morningChain() });
    expect(r.phase).toBe('open');
    expect(r.anchor).toBeNull();
    expect(r.keystonePending).toBe(true);
    expect(r.next[0].id).toBe('cat');
  });

  it('offers something to give the day a purpose', () => {
    const r = whatNow({ now: at(13), anchors: [], steps: morningChain(), intentions, state: 'ready' });
    expect(r.offers.length).toBe(2);
    // Two different kinds of thing.
    expect(r.offers[0].intention.kind).not.toBe(r.offers[1].intention.kind);
  });

  it('only offers low-effort things when foggy', () => {
    const r = whatNow({ now: at(13), anchors: [], steps: morningChain(), intentions, state: 'foggy' });
    expect(r.offers.length).toBeGreaterThan(0);
    for (const o of r.offers) expect(o.intention.energy).toBe('low');
  });

  it('only offers small, low-effort things when overwhelmed', () => {
    const small: Intention = { id: 'tidy', title: 'Tidy one surface', kind: 'chore', minutes: 10, energy: 'low', where: 'home', timesPerWeek: 3, doneThisWeek: 0 };
    const r = whatNow({ now: at(13), anchors: [], steps: [], intentions: [...intentions, small], state: 'overwhelmed' });
    expect(r.offers.map(o => o.intention.id)).toEqual(['tidy']);
  });

  it('prefers things that fit the time of day', () => {
    const r = whatNow({ now: at(14), anchors: [], steps: [], intentions, state: 'foggy' });
    expect(r.offers[0].intention.id).toBe('park');
  });

  it('stops offering near the end of the day', () => {
    const r = whatNow({ now: at(21, 50), anchors: [], steps: [], intentions, state: 'ready' });
    expect(r.offers).toEqual([]);
  });

  it('choosing an offer makes a soft anchor the chain can point at', () => {
    const park = intentions.find(i => i.id === 'park')!;
    const soft = anchorFromIntention(park, at(15), 15);
    expect(soft.soft).toBe(true);
    expect(soft.travelMinutes).toBe(15);
    const r = whatNow({ now: at(12), anchors: [soft], steps: morningChain() });
    expect(r.phase).toBe('toward-anchor');
    expect(r.anchor?.soft).toBe(true);
    // 75 min of activation, leave 14:45 → start by 13:30.
    expect(r.anchor?.startBy).toEqual(at(13, 30));
  });
});

// ─── adapter ─────────────────────────────────────────────────────────────────

let seq = 0;
function block(p: Partial<TimeBlock> & { start: Date; end: Date; name: string }): TimeBlock {
  seq += 1;
  return {
    id: p.id ?? `b${seq}`,
    planId: 'plan',
    startTime: p.start,
    endTime: p.end,
    activityType: p.activityType ?? 'routine',
    activityName: p.name,
    activityId: p.activityId,
    isFixed: true,
    sequenceOrder: seq,
    status: p.status ?? 'pending',
    metadata: p.metadata,
    createdAt: at(0),
    updatedAt: at(0),
  };
}

function chainBlocks(anchorId: string, startH: number, opts: { showerDone?: boolean } = {}): TimeBlock[] {
  const role = (type: 'chain-step' | 'exit-gate' | 'anchor' | 'recovery', required = true) => ({ type, required, chain_id: `c-${anchorId}` });
  const base = { anchor_id: anchorId, anchor_title: `Anchor ${anchorId}` };
  return [
    block({ name: 'Feed cat', start: at(startH - 2), end: at(startH - 2, 5), activityType: 'task', metadata: { ...base, role: role('chain-step') } }),
    block({ name: 'Shower', start: at(startH - 2, 5), end: at(startH - 2, 20), activityType: 'task', status: opts.showerDone ? 'completed' : 'pending', metadata: { ...base, role: role('chain-step', false) } }),
    block({ name: 'Exit gate', start: at(startH - 1, 25), end: at(startH - 1, 30), activityType: 'task', metadata: { ...base, role: role('exit-gate') } }),
    block({ name: 'Travel', start: at(startH - 1, 30), end: at(startH), activityType: 'travel', metadata: { ...base, commitment_envelope: { envelope_id: 'e', envelope_type: 'travel_there' } } }),
    block({ name: `Anchor ${anchorId}`, start: at(startH), end: at(startH + 1), activityType: 'commitment', activityId: anchorId, metadata: { ...base, role: role('anchor'), timing_signals: { suggested_start_by: '', ready_to_leave_by: '', anchor_at: '', effective_arrival_deadline: '', max_late_minutes: 5, travel_duration_minutes: 30 } } }),
    block({ name: 'Recovery', start: at(startH + 1, 30), end: at(startH + 2), activityType: 'buffer', metadata: { ...base, role: role('recovery') } }),
  ];
}

describe('inputFromTimeBlocks', () => {
  it('collapses duplicate personal steps across chains into one activation chain', () => {
    const blocks = [...chainBlocks('a1', 10), ...chainBlocks('a2', 16)];
    const { anchors, steps } = inputFromTimeBlocks(blocks, { keystone: 'shower' });
    expect(anchors.map(a => a.id)).toEqual(['a1', 'a2']);
    expect(steps.filter(s => s.name === 'Shower')).toHaveLength(1);
    expect(steps.filter(s => s.name === 'Exit gate').map(s => s.anchorId)).toEqual(['a1', 'a2']);
  });

  it('marks the keystone from the user preference', () => {
    const { steps } = inputFromTimeBlocks(chainBlocks('a1', 10), { keystone: 'Shower' });
    expect(steps.find(s => s.name === 'Shower')?.tier).toBe('keystone');
  });

  it('takes travel and lateness from timing signals and drops recovery/travel blocks', () => {
    const { anchors, steps } = inputFromTimeBlocks(chainBlocks('a1', 10));
    expect(anchors[0].travelMinutes).toBe(30);
    expect(anchors[0].maxLateMinutes).toBe(5);
    expect(steps.map(s => s.name)).toEqual(['Feed cat', 'Shower', 'Exit gate']);
  });

  it('treats a step done in any chain as done', () => {
    const blocks = [...chainBlocks('a1', 10), ...chainBlocks('a2', 16, { showerDone: true })];
    const { steps } = inputFromTimeBlocks(blocks);
    expect(steps.find(s => s.name === 'Shower')?.done).toBe(true);
  });

  it('names the old "Exit Readiness Check" plainly, never offers it for skipping, and drops "Leave house"', () => {
    const base = chainBlocks('a1', 10);
    const gate = base.find(b => b.activityName === 'Exit gate')!;
    const blocks = [
      ...base.map(b => (b === gate ? { ...b, activityName: 'Exit Readiness Check' } : b)),
      { ...gate, id: 'leave-1', activityName: 'Leave house', metadata: { ...gate.metadata, role: { type: 'chain-step' } } } as TimeBlock,
    ];
    const { steps } = inputFromTimeBlocks(blocks);
    expect(steps.some(s => /leave house/i.test(s.name))).toBe(false);
    const check = steps.find(s => s.anchorId === 'a1')!;
    expect(check).toMatchObject({ name: 'Check you have everything', gate: true });
  });

  it('drops a skipped anchor and its exit gate', () => {
    const blocks = chainBlocks('a1', 10).map(b => (b.activityId === 'a1' ? { ...b, status: 'skipped' as const } : b));
    const { anchors, steps } = inputFromTimeBlocks(blocks);
    expect(anchors).toEqual([]);
    expect(steps.some(s => s.name === 'Exit gate')).toBe(false);
  });

  it('feeds the engine end to end', () => {
    const { anchors, steps } = inputFromTimeBlocks([...chainBlocks('a1', 10), ...chainBlocks('a2', 16)], { keystone: 'shower' });
    const r = whatNow({ now: at(7), anchors, steps });
    expect(r.anchor?.id).toBe('a1');
    expect(r.next.map(s => s.name)).toEqual(['Feed cat', 'Shower']);
    // 25 min of prep, leave 9:30 → start by 9:05.
    expect(r.anchor?.startBy).toEqual(at(9, 5));
  });
});
