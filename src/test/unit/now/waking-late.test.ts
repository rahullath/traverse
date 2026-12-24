import { describe, it, expect } from 'vitest';
import { whatNow, wakeTarget, type Anchor, type Step } from '@/lib/now';
import { lateAdvice } from '@/components/today/NowView';
import { parseRhythm, hoursBefore, rhythmDefaults } from '@/lib/rhythm';

const d = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

describe('the wake target: your usual time, unless something needs you earlier', () => {
  const usual = d(23, 8);

  it('no plan tomorrow: your usual wake time', () => {
    expect(wakeTarget({ usual })).toMatchObject({ at: usual, mode: 'usual' });
  });

  it('a 16:30 reading group (chain 15:13) doesn’t move it: there’s room', () => {
    expect(wakeTarget({ needBy: d(23, 15, 13), title: 'Reading group', usual })).toMatchObject({ at: usual, mode: 'room', needBy: d(23, 15, 13) });
  });

  it('an early anchor that needs you up at 06:30 does: earlier than usual', () => {
    expect(wakeTarget({ needBy: d(23, 6, 30), title: 'Train', usual })).toMatchObject({ at: d(23, 6, 30), mode: 'earlier', title: 'Train' });
  });

  it('a 1pm wake you planned on purpose is respected', () => {
    expect(wakeTarget({ needBy: d(23, 15, 13), title: 'Reading group', planned: d(23, 13), usual })).toMatchObject({ at: d(23, 13), mode: 'room', source: 'plan' });
  });

  it('no usual time known: what tomorrow needs, or nothing', () => {
    expect(wakeTarget({ needBy: d(23, 9, 13), title: 'Counselling' })).toMatchObject({ mode: 'needs' });
    expect(wakeTarget({})).toBeNull();
  });
});

describe('your rhythm', () => {
  it('validates what’s saved and works out the bedtime', () => {
    expect(parseRhythm({ wake: '08:00', hours: 7.5 })).toEqual({ wake: '08:00', hours: 7.5 });
    expect(parseRhythm({ wake: '8am', hours: 8 })).toBeNull();
    expect(parseRhythm({ wake: '08:00', hours: 4 })).toBeNull();
    expect(hoursBefore('08:00', 8)).toBe('00:00');
    expect(hoursBefore('07:30', 7.5)).toBe('00:00');
    expect(hoursBefore('06:00', 9)).toBe('21:00');
  });

  it('a saved rhythm wins over onboarding answers', () => {
    const onboarding = { onboarding_presets: { phase_1: { answers: { wake_window_start: '11:00', sleep_window_end: '03:00' } } } };
    expect(rhythmDefaults(onboarding)).toMatchObject({ wake: '11:00', sleep: '03:00', set: false });
    expect(rhythmDefaults({ ...onboarding, rhythm: { wake: '08:00', hours: 7 } })).toEqual({ wake: '08:00', sleep: '01:00', hours: 7, set: true });
  });
});

// Counselling at 10:30. Some days you sleep through the alarm.
const chain = (anchorId: string): Step[] => [
  { id: 'teeth', name: 'Brush teeth', minutes: 5, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone', small: { name: 'Wash face', minutes: 3 } },
  { id: 'dressed', name: 'Get dressed', minutes: 10, tier: 'essential' },
  { id: 'gate', name: 'Exit gate', minutes: 3, tier: 'essential', anchorId, after: ['teeth', 'shower', 'dressed'] },
];
const anchor = (over: Partial<Anchor> = {}): Anchor => ({
  id: 'c', title: 'Counselling', start: d(22, 10, 30), end: d(22, 11, 30), travelMinutes: 30, maxLateMinutes: 0, kind: 'appointment', ...over,
});

describe('waking up late', () => {
  it('late, but it still fits: no "going late", just the chain from now', () => {
    const r = whatNow({ now: d(22, 9), anchors: [anchor()], steps: chain('c'), wakeAt: d(22, 7), upAt: d(22, 9) });
    expect(r.late).toBeNull();
    expect(r.askChain).toBe(false); // just up: the chain is current
  });

  it('late with nothing fixed: the chain runs from when you got up, nothing else asked', () => {
    const r = whatNow({ now: d(22, 13), anchors: [], steps: chain('none').slice(0, 3), wakeAt: d(22, 8), upAt: d(22, 13) });
    expect(r.phase).toBe('open');
    expect(r.askChain).toBe(false);
    expect(r.next[0].name).toBe('Brush teeth');
  });

  it('too late for an appointment: what leaving now looks like, and tell them', () => {
    const r = whatNow({ now: d(22, 10, 15), anchors: [anchor()], steps: chain('c'), upAt: d(22, 10, 10) });
    expect(r.late).toMatchObject({ kind: 'appointment', minutesLate: 18, started: false, withinGrace: false });
    expect(lateAdvice(r.late!)).toMatch(/Message or call them now/);
  });

  it('a class you’d still catch most of: going late counts', () => {
    const r = whatNow({ now: d(22, 10, 15), anchors: [anchor({ kind: 'class', end: d(22, 12, 30), title: 'Lecture' })], steps: chain('c') });
    expect(lateAdvice(r.late!)).toMatch(/Going late still counts: about 102 min/);
  });

  it('an online call: join late', () => {
    const r = whatNow({ now: d(22, 10, 32), anchors: [anchor({ kind: 'other', travelMinutes: 0, title: 'Reading group' })], steps: chain('c') });
    expect(r.phase).toBe('at-anchor');
    expect(r.late).toMatchObject({ started: true, atHome: true });
    expect(lateAdvice(r.late!)).toMatch(/Join late/);
  });

  it('within the lateness you said was fine: go as you are', () => {
    const r = whatNow({ now: d(22, 9, 57), anchors: [anchor({ maxLateMinutes: 15 })], steps: chain('c') });
    expect(r.late?.withinGrace ?? true).toBe(true);
  });

  it('it started, you overslept: not "at Counselling, nothing to hold"', () => {
    const r = whatNow({ now: d(22, 10, 45), anchors: [anchor()], steps: chain('c') });
    expect(r.phase).toBe('at-anchor');
    expect(r.late).toMatchObject({ started: true, minutesLate: 48 });
    // Once the leaving steps are done ("I'm there"), it's an ordinary at-anchor.
    const there = chain('c').map(s => (s.anchorId ? { ...s, done: true } : s));
    expect(whatNow({ now: d(22, 10, 45), anchors: [anchor()], steps: there }).late).toBeNull();
  });
});

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { NowCard } from '@/components/today/NowView';

describe('the card when it started and you’re not there', () => {
  it('says it started, offers "I’m there" and "Not going today", no blame', () => {
    const r = whatNow({ now: d(22, 10, 45), anchors: [anchor()], steps: chain('c') });
    const onThere = vi.fn();
    const onNotGoing = vi.fn();
    render(React.createElement(NowCard, { result: r, timeFormat: 'clock', onDone: () => {}, onSkip: () => {}, onOpenChooser: () => {}, onThere, onNotGoing }));
    expect(screen.getByText('Counselling started at 10:30.')).toBeTruthy();
    expect(screen.queryByText(/Nothing else to hold right now/)).toBeNull();
    expect(screen.getByText(/Message or call them now/)).toBeTruthy();
    fireEvent.click(screen.getByText('I’m there'));
    expect(onThere).toHaveBeenCalledWith('c');
    fireEvent.click(screen.getByText('Not going today'));
    expect(onNotGoing).toHaveBeenCalledWith('c');
  });
});
