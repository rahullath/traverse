import { describe, it, expect } from 'vitest';
import { tonight, sleepHours, whatNow } from '@/lib/now';

// Tomorrow: counselling at 10:30, the chain starts around 09:13.
const d = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const wakeBy = d(23, 9, 13);

describe('tonight: always what’s still possible, never what was missed', () => {
  it('in the evening: the time that gives you your hours', () => {
    const n = tonight(d(22, 19, 26), wakeBy, 8)!;
    expect(n.phase).toBe('later');
    expect(n.bedtime).toEqual(d(23, 1, 13));
    expect(n.windDownAt).toEqual(d(23, 0, 28));
  });

  it('in the wind-down window', () => {
    expect(tonight(d(23, 0, 40), wakeBy, 8)!.phase).toBe('wind-down');
  });

  it('past the time: says what asleep-soon still gives, rounded down to the half hour', () => {
    const n = tonight(d(23, 1, 50), wakeBy, 8)!;
    expect(n.phase).toBe('still-enough');
    expect(n.hoursIfNow).toBe(7); // 01:50 + 20 min to 09:13 is 7 h 3 min
  });

  it('a short night, and a very short one, are still worth it', () => {
    expect(tonight(d(23, 4, 30), wakeBy, 8)!.phase).toBe('short');
    expect(tonight(d(23, 6, 30), wakeBy, 8)!.phase).toBe('very-short');
    expect(tonight(d(23, 9, 30), wakeBy, 8)).toBeNull();
  });

  it('the hours come from the user’s own sleep and wake times', () => {
    expect(sleepHours('23:00', '07:30')).toBe(8.5);
    expect(sleepHours('01:00', '05:00')).toBe(6.5); // never suggests less than 6½
    expect(sleepHours(undefined, '07:00')).toBe(8);
  });
});

describe('basics you did rest until they’re useful again', () => {
  const at = (h: number, m = 0) => d(22, h, m);
  const titles = (now: Date, basicsDone: Record<string, Date>) =>
    whatNow({ now, anchors: [], steps: [], dayEnd: d(23, 0, 30), reset: { space: 'messy', body: 'fresh' }, basicsDone }).suggestions.map(s => s.title);

  it('ate at dinner: not offered again for three hours, then it can come back', () => {
    expect(titles(at(19, 30), {})).toContain('Eat something');
    expect(titles(at(19, 35), { 'basic:eat': at(19, 30) })).not.toContain('Eat something');
    expect(titles(at(22, 40), { 'basic:eat': at(19, 30) })).toContain('Eat something');
  });

  it('took the rubbish out: not again today', () => {
    expect(titles(at(21, 30), { 'basic:rubbish': at(15) })).not.toContain('Take the rubbish out');
  });

  it('breakfast counts as a meal', () => {
    const r = whatNow({ now: at(8, 30), anchors: [], steps: [], reset: { space: 'fine', body: 'fresh' } });
    expect(r.suggestions.find(s => s.title === 'Eat something')!.reason).toBe('around breakfast');
  });
});
