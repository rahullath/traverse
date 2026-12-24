import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FeedbackForm from '@/components/site/FeedbackForm';

describe('feedback form', () => {
  it('sends the kind, message and page, then says thank you', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedbackForm from="/today" />);
    fireEvent.click(screen.getByRole('radio', { name: 'An idea' }));
    fireEvent.change(screen.getByLabelText('your message'), { target: { value: 'A widget would help' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    await screen.findByText(/every message is read/);
    const body = JSON.parse((fetchMock.mock.calls[0] as any)[1].body);
    expect(body).toMatchObject({ kind: 'idea', message: 'A widget would help', page: '/today', website: '' });
  });

  it('empty: asks for words and sends nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedbackForm />);
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/few words/));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
