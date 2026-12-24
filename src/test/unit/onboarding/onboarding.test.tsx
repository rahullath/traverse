import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Onboarding from '@/components/onboarding/OnboardingPageContent';

describe('first run', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('slides swipe both ways, and the dots jump', () => {
    render(<Onboarding />);
    const slide = () => screen.getByRole('region', { hidden: true, name: /of 3/ });
    expect(screen.getByText('Work back from what’s fixed.')).toBeTruthy();
    fireEvent.touchStart(slide(), { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(slide(), { changedTouches: [{ clientX: 100 }] });
    expect(screen.getByText('One next step, not a list.')).toBeTruthy();
    fireEvent.touchStart(slide(), { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(slide(), { changedTouches: [{ clientX: 300 }] });
    expect(screen.getByText('Work back from what’s fixed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'slide 3' }));
    expect(screen.getByText('Nothing to keep up.')).toBeTruthy();
  });

  it('three questions: wake, sleep, meds; saves your rhythm and doses, then goes to your chain', async () => {
    const calls: { url: string; body: any }[] = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => { calls.push({ url, body: JSON.parse(String(init?.body)) }); return Promise.resolve(new Response('{}')); }));
    const loc = { href: '' };
    vi.stubGlobal('location', loc);
    render(<Onboarding />);
    fireEvent.click(screen.getByText('Skip the intro'));
    fireEvent.click(screen.getByText('Around 07:30'));
    expect(screen.getByText('asleep around 23:30')).toBeTruthy();
    fireEvent.click(screen.getByText('8 hours'));
    fireEvent.click(screen.getByText('After dinner'));
    fireEvent.click(screen.getByText('Before bed'));
    fireEvent.click(screen.getByText('Done'));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]).toMatchObject({ url: '/api/user/complete-onboarding', body: { wake_window_start: '07:30', sleep_window_end: '23:30' } });
    expect(calls[1].body.rhythm).toEqual({ wake: '07:30', hours: 8 });
    expect(calls[1].body.meds.map((d: any) => [d.label, d.at])).toEqual([['after dinner', '19:30'], ['before bed', '22:30']]);
    await waitFor(() => expect(loc.href).toBe('/plan'));
  });

  it('no meds sends no doses', async () => {
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn((_u: string, init?: RequestInit) => { calls.push(JSON.parse(String(init?.body))); return Promise.resolve(new Response('{}')); }));
    vi.stubGlobal('location', { href: '' });
    render(<Onboarding showIntro={false} />);
    fireEvent.click(screen.getByText('Around 10:00'));
    fireEvent.click(screen.getByText('7½ hours'));
    fireEvent.click(screen.getByText('No meds'));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ rhythm: { wake: '10:00', hours: 7.5 } });
  });
});
