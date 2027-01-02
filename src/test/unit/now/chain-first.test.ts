import { describe, it, expect } from 'vitest';
import { whatNow, type Anchor, type NowInput, type Step } from '@/lib/now';

// The day that prompted this: an off day, up at 07:56, a meeting at 16:00.
// At 09:57 nothing had started, and Today led with "Free for 4 h 35 min".

const at = (h: number, m = 0) => new Date(2027, 0, 2, h, m);
const meeting: Anchor = { id: 'rcp', title: 'Branch committee', start: at(16), end: at(18), travelMinutes: 30, maxLateMinutes: 5, spareMinutes: 20 };
const chain = (done: string[] = []): Step[] => ([
  { id: 'bathroom', name: 'Bathroom', minutes: 10, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
  { id: 'dressed', name: 'Get Dressed', minutes: 10, tier: 'essential' },
  { id: 'eat', name: 'Breakfast', minutes: 15, tier: 'optional' },
  { id: 'gate', name: 'Ready for Branch committee', minutes: 2, tier: 'essential', anchorId: 'rcp', gate: true },
] as Step[]).map(s => ({ ...s, done: done.includes(s.id) }));
const look = (extra: Partial<NowInput> = {}) =>
  whatNow({ now: at(9, 57), anchors: [meeting], steps: chain(), wakeAt: at(7, 30), upAt: at(7, 56), dayKind: 'off', ...extra });
const ids = (r: ReturnType<typeof whatNow>) => r.suggestions.map(s => s.id);
const ready = ['bathroom', 'shower', 'dressed'];

describe('getting ready comes before free time', () => {
  it('starts with the first step, and suggests nothing else yet', () => {
    const r = look();
    expect(r.startWith).toMatchObject({ started: false, step: { name: 'Bathroom' } });
    expect(r.suggestions).toEqual([]);
  });

  it('carries on with the next step once started', () => {
    expect(look({ steps: chain(['bathroom']) }).startWith).toMatchObject({ started: true, step: { name: 'Shower' } });
  });

  it('only "if there\'s time" steps left: free time is free, suggestions are back', () => {
    const r = look({ steps: chain(ready) });
    expect(r.startWith).toBeNull();
    expect(r.suggestions.length).toBeGreaterThan(0);
  });

  it('a step nobody ticked doesn\'t hide suggestions all day', () => {
    const steps = chain(['bathroom']);
    expect(look({ steps }).suggestions).toEqual([]);
    expect(look({ now: at(13), steps }).suggestions.length).toBeGreaterThan(0);
  });

  it('stuck still gets one small thing', () => {
    expect(look({ stuck: true }).suggestions.length).toBeGreaterThan(0);
  });

  it('asks nothing before the wake time, on a rest day, or while asking if it\'s done', () => {
    expect(look({ now: at(6), upAt: undefined }).startWith).toBeNull();
    expect(look({ dayKind: 'rest' }).startWith).toBeNull();
    expect(look({ now: at(12) }).askChain).toBe(true);
    expect(look({ now: at(12) }).startWith).toBeNull();
  });
});

describe('suggestions don\'t repeat the chain', () => {
  it('breakfast in the chain: no "eat something", open or just ticked', () => {
    expect(ids(look({ steps: chain(ready) }))).not.toContain('basic:eat');
    expect(ids(look({ steps: chain([...ready, 'eat']) }))).not.toContain('basic:eat');
  });

  it('lunch is a new meal: eating comes back later in the day', () => {
    expect(ids(look({ now: at(12, 30), steps: chain([...ready, 'eat']) }))).toContain('basic:eat');
  });

  it('a bathroom step is not a bath', () => {
    const steps: Step[] = [{ id: 'b', name: 'Bathroom', minutes: 5, tier: 'essential', done: true }];
    expect(ids(look({ steps, reset: { body: 'grimy' } }))).toContain('basic:shower');
  });

  it('"not for me" is never offered', () => {
    expect(ids(look({ steps: chain(ready) }))).toContain('basic:park');
    expect(ids(look({ steps: chain(ready), notForMe: ['basic:park'] }))).not.toContain('basic:park');
  });
});
