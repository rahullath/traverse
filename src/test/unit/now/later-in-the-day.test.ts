import { describe, it, expect } from 'vitest';
import { whatNow, type Anchor, type Step } from '@/lib/now';

// Real days: a reading group at 16:30, online. Up at 8 most days; up at 1pm
// on a bad one. And an anchorless day after a deep clean.
const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m);
const readingGroup: Anchor = { id: 'rg', title: 'Reading group', start: at(16, 30), end: at(18), travelMinutes: 0, maxLateMinutes: 5 };

const chain = (): Step[] => [
  { id: 'teeth', name: 'Brush teeth', minutes: 5, tier: 'essential' },
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
  { id: 'dressed', name: 'Get dressed', minutes: 10, tier: 'essential' },
  { id: 'ready', name: 'Ready for Reading group', minutes: 2, tier: 'essential', anchorId: 'rg', after: ['teeth', 'cat', 'shower', 'dressed'] },
];

describe('the chain belongs to waking up, not to the anchor', () => {
  it('up at 8, it’s 14:30: asks whether getting ready is done instead of listing brush teeth', () => {
    const r = whatNow({ now: at(14, 30), anchors: [readingGroup], steps: chain(), wakeAt: at(8) });
    expect(r.askChain).toBe(true);
    // The leaving step still belongs to the anchor.
    expect(r.prep.some(s => s.name === 'Ready for Reading group')).toBe(true);
  });

  it('"already done": the chain is done, only getting ready for the call is left', () => {
    const steps = chain().map(s => (s.anchorId ? s : { ...s, done: true }));
    const r = whatNow({ now: at(14, 30), anchors: [readingGroup], steps, wakeAt: at(8) });
    expect(r.askChain).toBe(false);
    expect(r.chainDone).toBe(true);
    expect(r.prep.map(s => s.name)).toEqual(['Ready for Reading group']);
  });

  it('"some of it": shows the chain as it is and doesn’t ask again', () => {
    const r = whatNow({ now: at(14, 30), anchors: [readingGroup], steps: chain(), wakeAt: at(8), chainAnswered: true });
    expect(r.askChain).toBe(false);
    expect(r.next.map(s => s.name)).toContain('Brush teeth');
  });

  it('up at 1pm on a bad day: the chain is current, and there’s still time to salvage it', () => {
    const r = whatNow({ now: at(14, 30), anchors: [readingGroup], steps: chain(), wakeAt: at(8), upAt: at(13) });
    expect(r.askChain).toBe(false);
    expect(r.next[0].name).toBe('Brush teeth');
    expect(r.shortfall).toBeNull();
  });

  it('someone already ticking steps off is never asked', () => {
    const steps = chain().map(s => (s.id === 'teeth' ? { ...s, done: true } : s));
    expect(whatNow({ now: at(14, 30), anchors: [readingGroup], steps, wakeAt: at(8) }).askChain).toBe(false);
  });

  it('a few hours in, but not three: still just the chain', () => {
    expect(whatNow({ now: at(10, 30), anchors: [readingGroup], steps: chain(), wakeAt: at(8) }).askChain).toBe(false);
  });
});

describe('free time: the space and the body, in the user’s own judgement', () => {
  const done = () => chain().filter(s => !s.anchorId).map(s => ({ ...s, done: true }));

  it('chain done, the afternoon free: asks once how the space and you feel', () => {
    const r = whatNow({ now: at(11), anchors: [readingGroup], steps: done(), wakeAt: at(8) });
    expect(r.askReset).toBe(true);
  });

  it('not while the chain is still waiting (it covers the body), and not once answered', () => {
    expect(whatNow({ now: at(11), anchors: [], steps: chain().filter(s => !s.anchorId), wakeAt: at(8) }).askReset).toBe(false);
    expect(whatNow({ now: at(11), anchors: [], steps: done(), wakeAt: at(8), reset: { space: 'fine', body: 'fresh' } }).askReset).toBe(false);
  });

  it('"a bit of a mess" and "grimy": rubbish, a ten-minute reset, then a shower to come out fresh into it', () => {
    const r = whatNow({ now: at(11), anchors: [], steps: done(), wakeAt: at(8), reset: { space: 'messy', body: 'grimy' } });
    expect(r.suggestions.slice(0, 3).map(s => s.title)).toEqual(['Take the rubbish out', 'Ten-minute reset', 'Shower']);
    expect(r.suggestions[0].firstStep).toBe('Tie up the bag and carry it to the bin.');
  });

  it('"feels fine": no cleaning for the sake of it', () => {
    const r = whatNow({ now: at(11), anchors: [], steps: done(), wakeAt: at(8), reset: { space: 'fine', body: 'fresh' } });
    const titles = r.suggestions.map(s => s.title);
    expect(titles).not.toContain('Take the rubbish out');
    expect(titles).not.toContain('Shower');
  });

  it('grimy on a low day: a face wash comes before a shower', () => {
    const r = whatNow({ now: at(11), anchors: [], steps: done(), wakeAt: at(8), state: 'low', reset: { space: 'fine', body: 'grimy' } });
    expect(r.suggestions[0].title).toBe('Wash your face');
    expect(r.suggestions.map(s => s.title)).toContain('Shower');
  });
});
