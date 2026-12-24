import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import SettingsPageContent from '@/components/settings/SettingsPageContent';

describe('Settings → your rhythm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the bedtime the wake time and hours give, and saves them', () => {
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn((_u: string, init?: RequestInit) => { calls.push(JSON.parse(String(init?.body))); return Promise.resolve(new Response('{}')); }));
    render(<SettingsPageContent email="" theme="daylight" motion="full" density="standard" voice="plain" timeFormat="clock" anchorless="choice" rhythm={{ wake: '08:00', hours: 8 }} />);
    const section = within(screen.getByRole('region', { name: 'your rhythm' }));
    expect(section.getByText(/7 or more hours/)).toBeTruthy();
    expect(section.getByText(/Asleep around 00:00 for 08:00\. Not saved yet/)).toBeTruthy();
    fireEvent.click(section.getByText('7½'));
    expect(calls.at(-1)).toEqual({ rhythm: { wake: '08:00', hours: 7.5 } });
    expect(section.getByText('Asleep around 00:30 for 08:00.')).toBeTruthy();
  });
});
