import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import CalendarPageContent from '@/components/settings/CalendarPageContent';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ sources: [] }), { status: 200 })));
});

describe('calendar connections only where they are set up', () => {
  it('no keys: no Connect buttons, the subscribe link leads', async () => {
    render(<CalendarPageContent />);
    await screen.findByText('add a calendar by link');
    expect(screen.queryByText('Google Calendar')).toBeNull();
    expect(screen.queryByRole('button', { name: /^connect$/i })).toBeNull();
  });

  it('Google set up: Google is offered, Outlook is not', async () => {
    render(<CalendarPageContent providers={{ google: true, outlook: false }} />);
    await waitFor(() => expect(screen.getByText('Google Calendar')).toBeTruthy());
    expect(screen.queryByText('Microsoft / Outlook')).toBeNull();
    expect(screen.getByText('or by link')).toBeTruthy();
  });
});
