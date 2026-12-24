import { describe, it, expect } from 'vitest';
import { lateMessage } from '@/components/today/NowView';
import type { LateView } from '@/lib/now';

const base: LateView = {
  anchorId: 'a', title: 'GP', kind: 'appointment', start: new Date(2026, 11, 28, 10), arriveAt: new Date(2026, 11, 28, 10, 12),
  minutesLate: 12, withinGrace: false, maxLateMinutes: 0, minutesLeft: 8, atHome: false, started: false,
};

describe('a message ready to send', () => {
  it('says how late, rounded up to five minutes, while there is still something to go to', () => {
    expect(lateMessage(base)).toBe("Hi, sorry, I'm running about 15 minutes late. I'm on my way.");
  });
  it('asks to rebook an appointment that can no longer happen', () => {
    expect(lateMessage({ ...base, minutesLeft: 0 })).toMatch(/can't make my appointment today\. Could we find another time\?/);
  });
  it('keeps it short for a call', () => {
    expect(lateMessage({ ...base, kind: 'other', atHome: true })).toBe("Hi, sorry, I'm joining a few minutes late.");
  });
});
