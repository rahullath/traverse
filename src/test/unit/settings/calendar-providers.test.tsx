import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CalendarPageContent from '@/components/settings/CalendarPageContent';
import { wrongLinkHint } from '@/lib/calendar/ical-url';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ sources: [] }), { status: 200 })));
});

describe('calendar page', () => {
  it('no Google keys: no Connect button, the link steps lead with Google', async () => {
    render(<CalendarPageContent />);
    await screen.findByText('paste your calendar’s link');
    expect(screen.queryByRole('button', { name: /connect google/i })).toBeNull();
    expect(screen.getByText('Secret address in iCal format')).toBeTruthy();
  });

  it('Google set up: one Connect button, no Outlook sign-in, Outlook steps by link', async () => {
    render(<CalendarPageContent providers={{ google: true }} />);
    await screen.findByRole('button', { name: /connect google calendar/i });
    expect(screen.queryByRole('button', { name: /connect outlook|microsoft/i })).toBeNull();
    expect(screen.getByText('Publish a calendar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'iPhone' }));
    expect(screen.getByText('Public Calendar')).toBeTruthy();
  });

  it('a pasted web page link gets a plain fix before anything is sent', async () => {
    render(<CalendarPageContent providers={{ google: true }} />);
    const box = await screen.findByRole('textbox', { name: 'calendar link' });
    fireEvent.change(box, { target: { value: 'https://outlook.live.com/owa/calendar/abc/def/calendar.html' } });
    expect(screen.getByRole('alert').textContent).toMatch(/ICS one/);
  });
});

describe('wrongLinkHint', () => {
  it('passes real subscribe links', () => {
    expect(wrongLinkHint('https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics')).toBeNull();
    expect(wrongLinkHint('https://outlook.live.com/owa/calendar/abc/def/calendar.ics')).toBeNull();
    expect(wrongLinkHint('webcal://p01-caldav.icloud.com/published/2/abc')).toBeNull();
  });
  it('catches Google share links', () => {
    expect(wrongLinkHint('https://calendar.google.com/calendar/embed?src=x')).toMatch(/Secret address/);
  });
});
