import { describe, it, expect } from 'vitest';
import { whatNow, sunsetOn, type Intention, type Step } from '@/lib/now';

// The day that prompted this: woke up, showered, did the whole chain, ate
// breakfast. Nothing fixed. Then an hour of scrolling, wanting to do
// something and not managing to start.

const at = (h: number, m = 0) => new Date(2026, 11, 20, h, m, 0, 0);

const chain = (done: boolean): Step[] => [
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential', done },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone', done },
  { id: 'eat', name: 'Breakfast', minutes: 20, tier: 'optional', done },
];

const project: Intention = { id: 'project', title: 'Side project', minutes: 120, energy: 'high', where: 'home', timesPerWeek: 2, doneThisWeek: 0 };
const read: Intention = { id: 'read', title: 'Read', minutes: 30, energy: 'low', where: 'home', timesPerWeek: 3, doneThisWeek: 0, firstStep: 'Book on the table, sit at the table.' };
const walk: Intention = { id: 'walk', title: 'Walk', minutes: 30, energy: 'low', where: 'out', timesPerWeek: 3, doneThisWeek: 0 };

describe('after the chain, nothing fixed', () => {
  it('knows the chain is done instead of saying "nothing to do"', () => {
    const r = whatNow({ now: at(11), anchors: [], steps: chain(true) });
    expect(r.phase).toBe('open');
    expect(r.chainDone).toBe(true);
    expect(r.next).toEqual([]);
  });

  it('a chain not yet done is not "done", and no chain at all is not "done"', () => {
    expect(whatNow({ now: at(11), anchors: [], steps: chain(false) }).chainDone).toBe(false);
    expect(whatNow({ now: at(11), anchors: [], steps: [] }).chainDone).toBe(false);
  });

  it('offers something real even with no intentions written down', () => {
    const r = whatNow({ now: at(13), anchors: [], steps: chain(true) });
    expect(r.suggestions.length).toBeGreaterThan(0);
    // Lunchtime: food first, as a first physical step.
    expect(r.suggestions[0].title).toBe('Eat something');
    expect(r.suggestions[0].firstStep).toMatch(/kitchen/);
  });

  it('when stuck, the big effortful thing is not what comes first', () => {
    const r = whatNow({ now: at(15), anchors: [], steps: chain(true), intentions: [project, read], stuck: true });
    expect(r.suggestions[0].id).not.toBe('intention:project');
    const ids = r.suggestions.map(s => s.id);
    // Reading comes before the project, or the project isn't offered at all.
    expect(ids).toContain('intention:read');
    if (ids.includes('intention:project')) expect(ids.indexOf('intention:read')).toBeLessThan(ids.indexOf('intention:project'));
  });

  it('offers an intention as its first step, with a sensible default', () => {
    const r = whatNow({ now: at(10), anchors: [], steps: chain(true), intentions: [read, walk] });
    expect(r.suggestions.find(s => s.intentionId === 'read')?.firstStep).toBe('Book on the table, sit at the table.');
    expect(r.suggestions.find(s => s.intentionId === 'walk')?.firstStep).toBe('Shoes on.');
  });

  it('never suggests more than there is room for', () => {
    const r = whatNow({ now: at(21, 30), anchors: [], steps: chain(true), intentions: [project, read], dayEnd: at(22, 0) });
    for (const s of r.suggestions) expect(s.minutes).toBeLessThanOrEqual(r.roomMinutes);
    expect(r.suggestions.map(s => s.id)).not.toContain('intention:project');
  });
});

describe('daylight', () => {
  it('computes sunset from a rough location (London, 20 Dec ≈ 15:53 UTC)', () => {
    const s = sunsetOn(new Date(2026, 11, 20), 51.5, -0.1)!;
    const minutes = s.getUTCHours() * 60 + s.getUTCMinutes();
    expect(Math.abs(minutes - (15 * 60 + 53))).toBeLessThanOrEqual(5);
  });

  it('says how much light is left and pushes going out when it is fading', () => {
    const r = whatNow({ now: at(14, 0), anchors: [], steps: chain(true), daylightEnd: at(15, 50), stuck: true });
    expect(r.suggestions[0].title).toBe('Step outside');
    expect(r.suggestions[0].reason).toBe('about 1 h 50 min of light left');
  });

  it("doesn't push \"step outside\" after dark (your own evening walk is still yours)", () => {
    const r = whatNow({ now: at(17), anchors: [], steps: chain(true), daylightEnd: at(15, 50), intentions: [walk] });
    expect(r.suggestions.map(s => s.id)).not.toContain('basic:outside');
    expect(r.suggestions.map(s => s.id)).toContain('intention:walk');
  });
});

describe('wake time', () => {
  it('before the wake time, nothing is asked', () => {
    const r = whatNow({ now: at(6), anchors: [], steps: chain(false), wakeAt: at(7, 30) });
    expect(r.beforeWake).toBe(true);
  });

  it("\"I'm up\" (or any step done) ends that", () => {
    expect(whatNow({ now: at(6), anchors: [], steps: chain(false), wakeAt: at(7, 30), upAt: at(5, 55) }).beforeWake).toBe(false);
    const oneDone = chain(false).map((s, i) => (i === 0 ? { ...s, done: true } : s));
    expect(whatNow({ now: at(6), anchors: [], steps: oneDone, wakeAt: at(7, 30) }).beforeWake).toBe(false);
  });
});

describe('chain done before an anchor', () => {
  it('reports the chain as done and points at leaving, not at starting', () => {
    const anchor = { id: 'work', title: 'Work', start: at(14), end: at(18), travelMinutes: 30, maxLateMinutes: 0 };
    const r = whatNow({ now: at(12), anchors: [anchor], steps: chain(true) });
    expect(r.phase).toBe('toward-anchor');
    expect(r.chainDone).toBe(true);
    expect(r.prep).toEqual([]);
    expect(r.anchor?.startBy).toEqual(r.anchor?.leaveBy);
    expect(r.suggestions.length).toBeGreaterThan(0);
  });
});

describe('free time is for living too', () => {
  const day = (h: number, m = 0) => new Date(2026, 11, 22, h, m);
  const ids = (now: Date, extra: Partial<Parameters<typeof whatNow>[0]> = {}) =>
    whatNow({ now, anchors: [], steps: [], reset: { space: 'fine', body: 'fresh' }, dayEnd: day(23, 30), ...extra }).suggestions.map(s => s.id);

  it('an afternoon with light left: a park is offered, a friend waits for the evening', () => {
    const r = ids(day(14), { daylightEnd: day(16, 30) });
    expect(r).toContain('basic:park');
    expect(r).not.toContain('basic:friend');
    expect(ids(day(19, 30))).toContain('basic:friend');
  });

  it('no park once the light is going', () => {
    expect(ids(day(15, 45), { daylightEnd: day(16, 30) })).not.toContain('basic:park');
  });

  it('the evening: a film comes up, but not a two-hour one started near bed', () => {
    expect(ids(day(19, 30))[0]).toBe('basic:eat'); // dinner first
    expect(ids(day(20, 45))[0]).toBe('basic:film');
    expect(ids(day(22))).not.toContain('basic:film');
  });

  it('a film never squeezes into an hour', () => {
    expect(ids(day(19, 30), { dayEnd: day(20, 30) })).not.toContain('basic:film');
  });

  it('stuck: the body-first basics come before any of these', () => {
    const r = ids(day(14), { daylightEnd: day(16, 30), stuck: true });
    expect(r.slice(0, 2)).not.toContain('basic:park');
    expect(r.slice(0, 2)).not.toContain('basic:film');
  });
});
