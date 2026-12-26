// A small "!" in the top corner of every app page: say what went wrong, right
// where it happened. It goes to the same place as /feedback, with the page.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function ReportProblem() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => {
    if (state !== 'sent') return;
    const t = setTimeout(() => { setOpen(false); setState('idle'); setMessage(''); }, 1800);
    return () => clearTimeout(t);
  }, [state]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setState('sending');
    setError(null);
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'problem', message: message.trim(), page: window.location.pathname }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(typeof d.error === 'string' ? d.error : 'It didn’t send. Try again in a moment.');
      }
      setState('sent');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'It didn’t send. Try again in a moment.');
    }
  };

  const ui = (
    <>
      <button type="button" className="tv-report" aria-label="report a problem" aria-expanded={open}
        title="Something not working? Tell me" onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 5.5v5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="10" cy="14.2" r="1.1" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <form className="tv-report__panel" role="dialog" aria-label="report a problem" onSubmit={send}>
          {state === 'sent' ? (
            <p className="tv-prose" role="status" style={{ margin: 0 }}>Thanks. It’s been sent.</p>
          ) : (
            <>
              <label className="tv-label" htmlFor="tv-report-text">what went wrong?</label>
              <textarea id="tv-report-text" ref={box} className="tv-field__input tv-report__text" rows={3} maxLength={2000}
                placeholder="e.g. I tapped skip and nothing happened" value={message} onChange={e => setMessage(e.target.value)} />
              <p className="tv-ui-s" style={{ margin: 0 }}>Sent with the page you’re on, nothing else.</p>
              {error && <p className="tv-field-error" role="alert">{error}</p>}
              <div className="tv-report__actions">
                <button type="submit" className="tv-btn tv-btn--primary" disabled={!message.trim() || state === 'sending'}>
                  <span>{state === 'sending' ? 'Sending…' : 'Send'}</span><span className="tv-btn__hint">→</span>
                </button>
                <button type="button" className="tv-btn tv-btn--quiet" onClick={() => setOpen(false)}>
                  <span>Close</span><span className="tv-btn__hint">×</span>
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </>
  );
  // On top of everything, whatever the page stacks; still inside the theme.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector('.tv-app') ?? document.body), []);
  return host ? createPortal(ui, host) : null;
}
