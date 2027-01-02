import React from 'react';

interface NetworkBannerProps {
  variant: 'offline' | 'queued' | 'install' | 'ios-install' | 'guest';
  queuedCount?: number;
  onInstall?: () => void;
  onDismiss?: () => void;
  onIOS?: boolean;
}

// The same shapes the iPhone shows, so there's something to look for.
const icon = {
  className: 'tv-banner__icon', viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
} as const;
const ShareIcon = () => (
  <svg {...icon}><path d="M12 15V3M8 6.5 12 2.5l4 4M8.5 10H6v11h12V10h-2.5" /></svg>
);
const AddIcon = () => (
  <svg {...icon}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
);

export function NetworkBanner({ variant, queuedCount, onInstall, onDismiss, onIOS }: NetworkBannerProps) {
  if (variant === 'offline') {
    return (
      <div className="tv-banner tv-banner--offline">
        <span className="tv-banner__dot" />
        <div className="tv-banner__text">
          <span className="tv-banner__title">Offline</span>
          <span className="tv-banner__sub">Today and your chain still work. What you tick is kept here and sent when you’re back. Plan needs a connection.</span>
        </div>
      </div>
    );
  }
  if (variant === 'queued') {
    return (
      <div className="tv-banner tv-banner--queued">
        <span className="tv-banner__dot" />
        <div className="tv-banner__text">
          <span className="tv-banner__title">Reconnecting: {queuedCount ?? 0} action{queuedCount === 1 ? '' : 's'} queued</span>
          <span className="tv-banner__sub">Complete/skip/edit keep working offline and retry automatically.</span>
        </div>
      </div>
    );
  }
  if (variant === 'guest') {
    return (
      <div className="tv-banner tv-banner--install">
        <span className="tv-banner__dot" />
        <div className="tv-banner__text">
          <span className="tv-banner__title">Want to keep this?</span>
          <span className="tv-banner__sub">You’re a guest, so it opens only in this browser. A login keeps it if you change phone{onIOS ? ' or add it to your home screen' : ''}.</span>
        </div>
        <a className="tv-banner__action" href="/settings#account">Add a login</a>
        {onDismiss && <button className="tv-banner__action" onClick={onDismiss}>Not now</button>}
      </div>
    );
  }
  if (variant === 'ios-install') {
    // iPhone and iPad have no install button for websites: say where it is.
    return (
      <div className="tv-banner tv-banner--install">
        <span className="tv-banner__dot" />
        <div className="tv-banner__text">
          <span className="tv-banner__title">Keep traverse on your home screen</span>
          <span className="tv-banner__sub">
            Tap <span className="tv-banner__key"><ShareIcon /> Share</span>, then{' '}
            <span className="tv-banner__key"><AddIcon /> Add to Home Screen</span>. It opens like an app.
          </span>
          <span className="tv-banner__sub">No Share button? Tap ••• first. “Add to Home Screen” may be further down the list.</span>
        </div>
        {onDismiss && <button className="tv-banner__action" onClick={onDismiss}>Got it</button>}
      </div>
    );
  }
  return (
    <div className="tv-banner tv-banner--install">
      <span className="tv-banner__dot" />
      <div className="tv-banner__text">
        <span className="tv-banner__title">Install traverse</span>
        <span className="tv-banner__sub">Works offline, opens instantly, no app store.</span>
      </div>
      <button className="tv-banner__action" onClick={onInstall}>Install</button>
      {onDismiss && (
        <button className="tv-banner__action" onClick={onDismiss} aria-label="Dismiss install banner">Not now</button>
      )}
    </div>
  );
}
