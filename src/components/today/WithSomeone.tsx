// Body doubling: someone else there while you do the thing. One quiet line;
// opens to a message to send a friend, and somewhere to go if nobody's free.
// The message never names the task: that's the user's to say.

import React, { useState } from 'react';
import { Seg } from '@/components/tv';

const LENGTHS = [
  { value: '15', label: '15m' },
  { value: '25', label: '25m' },
  { value: '50', label: '50m' },
];

export function companyMessage(minutes: number): string {
  return `Hey, are you free for a call for about ${minutes} minutes? I’ve got something to get done and it’s easier with someone there. You don’t have to help or even talk, you can do your own thing.`;
}

export function WithSomeone() {
  const [minutes, setMinutes] = useState('25');
  const [copied, setCopied] = useState(false);
  const text = companyMessage(Number(minutes));
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = () => navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {});
  return (
    <details className="tv-now-week">
      <summary className="tv-label">do it with someone · on a call is fine</summary>
      <p className="tv-prose" style={{ margin: '8px 0' }}>
        Starting is often easier when someone else is there, even if they’re doing something else. It’s called body doubling.
      </p>
      <div className="tv-now-segrow">
        <span className="tv-label">about</span>
        <Seg value={minutes} options={LENGTHS} onChange={v => { setMinutes(v); setCopied(false); }} />
      </div>
      <p className="tv-ui-s" style={{ margin: '8px 0' }}>“{text}”</p>
      <div className="tv-actions">
        {canShare && (
          <button className="tv-btn tv-btn--primary" onClick={() => navigator.share({ text }).catch(() => {})}>
            <span>Send to a friend</span><span className="tv-btn__hint">you choose who</span>
          </button>
        )}
        <button className="tv-btn tv-btn--quiet" onClick={copy}>
          <span>{copied ? 'Copied' : 'Copy the message'}</span><span className="tv-btn__hint">{copied ? '✓' : ''}</span>
        </button>
      </div>
      <p className="tv-ui-s" style={{ margin: '8px 0 0' }}>
        Nobody free? A library or café works too. Or{' '}
        <a className="tv-inline-link" href="https://www.focusmate.com/" target="_blank" rel="noopener noreferrer">Focusmate</a>{' '}
        pairs you with someone on video: 3 sessions a week are free. It’s a separate service with its own account, and we get nothing for the link.
      </p>
    </details>
  );
}
