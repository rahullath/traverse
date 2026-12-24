import { describe, it, expect, vi, beforeEach } from 'vitest';

const calendarEvents = vi.fn();
vi.mock('@/lib/calendar/calendar-service', () => ({ calendarService: { getCalendarEvents: (...a: any[]) => calendarEvents(...a) } }));

import { AnchorService } from '@/lib/anchors/anchor-service';

const day = new Date('2026-12-21T00:00:00Z');
const lecture = { id: 'ev1', title: 'Lecture', start_time: '2026-12-21T10:00:00Z', end_time: '2026-12-21T11:00:00Z' };
const gym = { id: 'ev2', title: 'Gym (optional)', start_time: '2026-12-21T18:00:00Z', end_time: '2026-12-21T19:00:00Z' };

function client(manualRows: any[]) {
  const q: any = { select: () => q, eq: () => q, order: () => Promise.resolve({ data: manualRows, error: null }) };
  return { from: () => q };
}

describe('which anchors a day has', () => {
  beforeEach(() => calendarEvents.mockReset().mockResolvedValue([lecture, gym]));

  it('if you chose anchors in Plan, those are the day — unpicked calendar events stay out, picked ones are not doubled', async () => {
    const picked = [{ id: 'm1', title: 'Lecture', start_time: lecture.start_time, end_time: lecture.end_time, anchor_type: 'class' }];
    const anchors = await new AnchorService().getAnchorsForDate(day, 'u', client(picked));
    expect(anchors.map(a => a.title)).toEqual(['Lecture']);
    expect(calendarEvents).not.toHaveBeenCalled();
  });

  it('if you never planned the day, calendar events stand in', async () => {
    const anchors = await new AnchorService().getAnchorsForDate(day, 'u', client([]));
    expect(anchors.map(a => a.title)).toEqual(['Lecture', 'Gym (optional)']);
  });

  it('"nothing fixed" means nothing, not the calendar', async () => {
    const anchors = await new AnchorService().getAnchorsForDate(day, 'u', client([]), { calendar: false });
    expect(anchors).toEqual([]);
    expect(calendarEvents).not.toHaveBeenCalled();
  });
});
