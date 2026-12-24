import React, { useEffect, useState } from 'react';
import { MAX_MESSAGE, type FeedbackKind } from '@/lib/feedback';

const KINDS: { value: FeedbackKind; label: string; prompt: string }[] = [
  { value: 'problem', label: 'Something’s wrong', prompt: 'What happened, and what did you expect? Which screen were you on?' },
  { value: 'idea', label: 'An idea', prompt: 'What would make your day easier?' },
  { value: 'kind_words', label: 'Kind words', prompt: 'What’s helped? It keeps the work going.' },
  { value: 'other', label: 'Something else', prompt: 'Anything at all.' },
];

/** Feedback from anyone, signed in or not. One box, no account needed. */
export default function FeedbackForm({ from = null }: { from?: string | null }) {
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState('');
  const [page, setPage] = useState<string | null>(from);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (from) return;
    const p = new URLSearchParams(window.location.search).get('from');
    if (p && p.startsWith('/')) setPage(p);
  }, [from]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) { setError('Write a few words first.'); return; }
    setState('sending'); setError(null);
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, message, contact, page, website }),
    }).catch(() => null);
    if (res?.ok) { setState('sent'); return; }
    const body = res ? await res.json().catch(() => ({})) : {};
    setError(body.message || 'That didn’t send. Check the connection and try again.');
    setState('idle');
  };

  if (state === 'sent') {
    return (
      <section className="tv-card" aria-live="polite">
        <div className="tv-label">sent</div>
        <p className="tv-prose" style={{ margin: '4px 0 0' }}>
          Thank you. It goes straight to the one person who makes traverse, and every message is read.
          {contact.trim() ? ' If a reply helps, you’ll get one.' : ''}
        </p>
        <button className="tv-btn tv-btn--ghost" style={{ marginTop: 8 }} onClick={() => { setMessage(''); setState('idle'); }}>
          <span>Send another</span><span className="tv-btn__hint">→</span>
        </button>
      </section>
    );
  }

  const k = KINDS.find(x => x.value === kind)!;
  return (
    <form className="tv-form" onSubmit={send} aria-label="feedback">
      <div className="tv-chips" role="radiogroup" aria-label="what kind">
        {KINDS.map(x => (
          <button key={x.value} type="button" role="radio" aria-checked={kind === x.value}
            className={`tv-chip ${kind === x.value ? 'tv-chip--on' : ''}`} onClick={() => setKind(x.value)}>
            {x.label}
          </button>
        ))}
      </div>
      <label className="tv-field" htmlFor="fb-message">
        <span className="tv-field__label">your message</span>
        <textarea id="fb-message" className="tv-field__input tv-feedback__text" rows={5} maxLength={MAX_MESSAGE}
          placeholder={k.prompt} value={message} onChange={e => setMessage(e.target.value)} />
      </label>
      <label className="tv-field" htmlFor="fb-contact">
        <span className="tv-field__label">reply to (optional)</span>
        <input id="fb-contact" className="tv-field__input" type="text" autoComplete="email" maxLength={200}
          placeholder="An email, if you’d like an answer" value={contact} onChange={e => setContact(e.target.value)} />
      </label>
      {/* Hidden from people; bots fill it in. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website}
        onChange={e => setWebsite(e.target.value)} style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }} />
      {error && <div className="tv-field-error" role="alert">{error}</div>}
      <button className="tv-btn tv-btn--primary" type="submit" disabled={state === 'sending'}>
        <span>{state === 'sending' ? 'Sending…' : 'Send'}</span><span className="tv-btn__hint">{state === 'sending' ? '' : '→'}</span>
      </button>
      <p className="tv-ui-s" style={{ margin: 0 }}>
        No name or account needed. Only what you write here is sent{page ? `, plus the page you came from (${page})` : ''}.
      </p>
    </form>
  );
}
