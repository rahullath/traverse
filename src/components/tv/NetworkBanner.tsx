import React from 'react';

interface NetworkBannerProps {
  variant: 'offline' | 'queued' | 'install' | 'ios-install' | 'guest';
  queuedCount?: number;
  onInstall?: () => void;
  onDismiss?: () => void;
  onIOS?: boolean;
}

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
          <span className="tv-banner__sub">In Safari, tap Share (the square with an arrow), then “Add to Home Screen”. It opens like an app.</span>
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
