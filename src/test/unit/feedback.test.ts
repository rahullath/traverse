import { describe, it, expect } from 'vitest';
import { FEEDBACK_CORS, parseFeedback, webhookText } from '@/lib/feedback';

describe('feedback: what may be sent', () => {
  it('a message with a kind and the page it came from', () => {
    const r = parseFeedback({ kind: 'problem', message: '  Plan crashed  ', page: '/plan', contact: '' });
    expect(r).toEqual({ ok: true, value: { kind: 'problem', message: 'Plan crashed', page: '/plan', contact: null } });
  });
  it('a message from a sibling project says which one, and carries no cookies', () => {
    const r = parseFeedback({ kind: 'problem', message: 'A fake job got through', page: '/unemployed/jobs' });
    expect(r.ok === true && webhookText(r.value, false)).toBe('Problem (/unemployed/jobs)\nA fake job got through');
    expect(FEEDBACK_CORS['Access-Control-Allow-Origin']).toBe('*');
    expect(FEEDBACK_CORS).not.toHaveProperty('Access-Control-Allow-Credentials');
  });
  it('nothing written: asks for a few words', () => {
    expect(parseFeedback({ message: '   ' })).toEqual({ ok: false, error: 'Write a few words first.' });
  });
  it('too long is refused, an unknown kind becomes "other", a full URL is not kept as the page', () => {
    expect(parseFeedback({ message: 'x'.repeat(2001) }).ok).toBe(false);
    const r = parseFeedback({ kind: 'hack', message: 'hi', page: 'https://evil.example' });
    expect(r.ok === true && r.value.kind).toBe('other');
    expect(r.ok === true && r.value.page).toBeNull();
  });
  it('the hidden field marks a bot, which is quietly ignored', () => {
    expect(parseFeedback({ message: 'buy now', website: 'spam.example' })).toEqual({ ok: 'bot' });
  });
  it('the chat line names the kind, page and who to reply to', () => {
    const t = webhookText({ kind: 'idea', message: 'Dark mode please', page: '/settings', contact: 'me@x.y' }, true);
    expect(t).toBe('Idea (/settings), signed in, reply to: me@x.y\nDark mode please');
  });
});
