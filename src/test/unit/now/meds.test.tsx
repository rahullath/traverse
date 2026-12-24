import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { parseDoses, dosesNow, dosesTonight, doseKey, type Dose } from '@/lib/meds';
import SettingsPageContent from '@/components/settings/SettingsPageContent';

const d = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
const afterDinner: Dose = { id: 'a', at: '19:30', label: 'after dinner' };
const breakfast: Dose = { id: 'b', at: '08:30', label: 'with breakfast' };

describe('meds at your own times', () => {
  it('validates what is saved', () => {
    expect(parseDoses([{ id: 'a', at: '19:30', label: ' after dinner ' }])).toEqual([afterDinner]);
    expect(parseDoses([{ id: 'a', at: '7pm', label: 'x' }])).toEqual([]);
    expect(parseDoses('nope')).toBeNull();
    expect(parseDoses(Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, at: '08:00', label: 'x' })))).toBeNull();
  });

  it('an after-dinner dose shows from 19:00, not in the morning, and drops after a while', () => {
    expect(dosesNow(d(9), [afterDinner, breakfast], {})).toEqual([breakfast]);
    expect(dosesNow(d(18, 50), [afterDinner], {})).toEqual([]);
    expect(dosesNow(d(19, 5), [afterDinner], {})).toEqual([afterDinner]);
    expect(dosesNow(d(22, 31), [afterDinner], {})).toEqual([]);
  });

  it('taken rests for the day', () => {
    expect(dosesNow(d(19, 40), [afterDinner], { [doseKey('a')]: d(19, 35) })).toEqual([]);
  });

  it('tonight mentions evening doses still to come', () => {
    expect(dosesTonight(d(17, 30), [afterDinner, breakfast], {})).toEqual([afterDinner]);
    expect(dosesTonight(d(23, 30), [afterDinner], {})).toEqual([]);
  });
});

describe('Settings → meds', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('adds a dose from a quick pick and saves it', () => {
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn((_u: string, init?: RequestInit) => { calls.push(JSON.parse(String(init?.body))); return Promise.resolve(new Response('{}')); }));
    render(<SettingsPageContent email="" theme="daylight" motion="full" density="standard" voice="plain" timeFormat="clock" anchorless="choice" />);
    const section = within(screen.getByRole('region', { name: 'meds' }));
    fireEvent.click(section.getByText('+ add a time'));
    fireEvent.click(section.getByText('after dinner'));
    fireEvent.click(section.getByText('Add'));
    expect(calls.at(-1).meds).toEqual([expect.objectContaining({ label: 'after dinner', at: '19:30' })]);
    expect(section.getByText('after dinner')).toBeTruthy();
  });
});
