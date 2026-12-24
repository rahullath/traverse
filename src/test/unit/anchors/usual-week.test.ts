import { describe, it, expect, vi } from 'vitest';
import {
  anchorsForDay, cancelledOn, dayKindFor, weekdayOf, repeatLabel, cleanUsualAnchor, cleanDayChange, parseDayKinds,
  type UsualAnchor, type DayChange,
} from '@/lib/anchors/usual-week';
import { planFromUsualWeek } from '@/lib/anchors/auto-plan';

// 2026-12-29 is a Tuesday.
const TUE = '2026-12-29';
const lecture: UsualAnchor = {
  id: '11111111-1111-1111-1111-111111111111', title: 'Linguistics lecture', weekdays: [2, 4], start_time: '10:00', minutes: 60,
  anchor_type: 'class', location_label: 'Uni', travel_minutes: 30, max_late_minutes: 10, soft: false,
};
const shop: UsualAnchor = {
  id: '22222222-2222-2222-2222-222222222222', title: 'Big shop', weekdays: [6], start_time: '11:00', minutes: 45,
  anchor_type: 'other', location_label: null, travel_minutes: 0, max_late_minutes: 5, soft: true,
};

describe('the usual week on a given day', () => {
  it('finds the weekday of a date in any zone', () => {
    expect(weekdayOf(TUE)).toBe(2);
    expect(weekdayOf('2027-01-02')).toBe(6);
  });

  it('puts a usual anchor on its weekdays only, at its own time', () => {
    const [a] = anchorsForDay(TUE, [lecture, shop], []);
    expect(a.title).toBe('Linguistics lecture');
    const start = new Date(a.startISO);
    expect([start.getHours(), start.getMinutes()]).toEqual([10, 0]);
    expect((+new Date(a.endISO) - +start) / 60000).toBe(60);
    expect(a.travel).toEqual({ label: 'Uni', minutes: 30 });
    expect(anchorsForDay('2026-12-30', [lecture], [])).toEqual([]);
  });

  it('applies a change for one day: moved and shorter', () => {
    const ch: DayChange[] = [{ on_date: TUE, usual_anchor_id: lecture.id, start_time: '13:30', minutes: 30 }];
    const [a] = anchorsForDay(TUE, [lecture], ch);
    expect(new Date(a.startISO).getHours()).toBe(13);
    expect((+new Date(a.endISO) - +new Date(a.startISO)) / 60000).toBe(30);
    expect(a.changed).toBe(true);
    // The next Thursday is untouched.
    expect(new Date(anchorsForDay('2026-12-31', [lecture], ch)[0].startISO).getHours()).toBe(10);
  });

  it('leaves out an anchor that is not happening that day', () => {
    const ch: DayChange[] = [{ on_date: TUE, usual_anchor_id: lecture.id, cancelled: true }];
    expect(anchorsForDay(TUE, [lecture], ch)).toEqual([]);
    expect(cancelledOn(TUE, [lecture], ch).map(u => u.id)).toEqual([lecture.id]);
  });

  it('keeps soft anchors soft and home anchors without travel', () => {
    const [a] = anchorsForDay('2027-01-02', [shop], []);
    expect(a.soft).toBe(true);
    expect(a.travel).toBeNull();
  });

  it('says when it repeats in plain words', () => {
    expect(repeatLabel([2])).toBe('every Tue');
    expect(repeatLabel([4, 2])).toBe('every Tue, Thu');
    expect(repeatLabel([1, 2, 3, 4, 5])).toBe('every weekday');
    expect(repeatLabel([0, 1, 2, 3, 4, 5, 6])).toBe('every day');
    expect(repeatLabel([0, 1])).toBe('every Mon, Sun');
  });
});

describe('kinds of day', () => {
  it('guesses weekends off and weekdays work until the user says', () => {
    expect(dayKindFor(TUE, {}, [])).toBe('work');
    expect(dayKindFor('2027-01-02', {}, [])).toBe('off');
  });
  it('uses the weekday setting, then the day itself', () => {
    expect(dayKindFor(TUE, { 2: 'rest' }, [])).toBe('rest');
    expect(dayKindFor(TUE, { 2: 'rest' }, [{ on_date: TUE, usual_anchor_id: null, day_kind: 'off' }])).toBe('off');
  });
  it('drops anything unknown from saved settings', () => {
    expect(parseDayKinds({ 1: 'off', 2: 'party', 9: 'rest', x: 'work' })).toEqual({ 1: 'off' });
  });
});

describe('checking what is saved', () => {
  it('accepts a clean usual anchor and guesses lateness from the type', () => {
    const r = cleanUsualAnchor({ title: ' GP ', weekdays: [3, 3, 9], start_time: '09:15', minutes: 20, anchor_type: 'appointment' });
    expect(r.ok && r.value).toMatchObject({ title: 'GP', weekdays: [3], max_late_minutes: 0, soft: false, location_label: null });
  });
  it('refuses missing days, bad times and silly lengths', () => {
    expect(cleanUsualAnchor({ title: 'x', weekdays: [], start_time: '09:00', minutes: 30 }).ok).toBe(false);
    expect(cleanUsualAnchor({ title: 'x', weekdays: [1], start_time: '25:00', minutes: 30 }).ok).toBe(false);
    expect(cleanUsualAnchor({ title: 'x', weekdays: [1], start_time: '09:00', minutes: 2 }).ok).toBe(false);
  });
  it('accepts a day change only with a date and something to change', () => {
    expect(cleanDayChange({ on_date: TUE, usual_anchor_id: lecture.id, cancelled: true }).ok).toBe(true);
    expect(cleanDayChange({ on_date: TUE, day_kind: 'rest' }).ok).toBe(true);
    expect(cleanDayChange({ on_date: TUE }).ok).toBe(false);
    expect(cleanDayChange({ on_date: 'tomorrow', day_kind: 'rest' }).ok).toBe(false);
  });
});

describe('planning a day from the usual week', () => {
  const respond = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

  it('plans an unplanned day with its usual anchors still ahead', async () => {
    const calls: { url: string; body?: any }[] = [];
    const fetcher = vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return url.startsWith('/api/usual-week') ? respond({ anchors: [lecture], changes: [], kinds: {}, planned: null }) : respond({ plan: {} });
    }) as unknown as typeof fetch;
    const r = await planFromUsualWeek({ date: TUE, wake: '07:30', sleep: '23:00', now: new Date(2026, 11, 29, 8, 0), fetcher });
    expect(r).toEqual({ kind: 'work', planned: true });
    const gen = calls.find(c => c.url === '/api/daily-plan/generate')!.body;
    expect(gen.manualAnchors).toHaveLength(1);
    expect(gen.manualAnchors[0]).toMatchObject({ title: 'Linguistics lecture', usual_anchor_id: lecture.id, must_attend: true, location_travel_minutes: 30 });
    expect(new Date(gen.wakeTime).getHours()).toBe(7);
  });

  it('never touches a day that was planned, a rest day, or one whose anchors are over', async () => {
    const make = (body: unknown) => vi.fn(() => respond(body)) as unknown as typeof fetch;
    const planned = make({ anchors: [lecture], changes: [], kinds: {}, planned: [] });
    expect(await planFromUsualWeek({ date: TUE, fetcher: planned, now: new Date(2026, 11, 29, 8) })).toEqual({ kind: 'work', planned: false });
    expect(planned).toHaveBeenCalledTimes(1);

    const rest = make({ anchors: [lecture], changes: [], kinds: { 2: 'rest' }, planned: null });
    expect(await planFromUsualWeek({ date: TUE, fetcher: rest, now: new Date(2026, 11, 29, 8) })).toEqual({ kind: 'rest', planned: false });
    expect(rest).toHaveBeenCalledTimes(1);

    const over = make({ anchors: [lecture], changes: [], kinds: {}, planned: null });
    expect(await planFromUsualWeek({ date: TUE, fetcher: over, now: new Date(2026, 11, 29, 15) })).toEqual({ kind: 'work', planned: false });
    expect(over).toHaveBeenCalledTimes(1);
  });
});
