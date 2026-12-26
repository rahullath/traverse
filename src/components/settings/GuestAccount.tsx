import React, { useState } from 'react';
import { Button } from '@/components/tv';
import { saveGuestWithEmail, saveGuestWithGoogle } from '@/lib/auth/guest';

/** For guests, in Settings › account: add a login and keep everything. */
export function GuestAccount({ google }: { google: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const withEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorking(true);
    setError(null);
    const wrong = await saveGuestWithEmail(email, password).catch(() => 'No connection. Try again in a moment.');
    if (wrong) { setError(wrong); setWorking(false); return; }
    window.location.replace('/settings?saved=1#account');
  };
  const withGoogle = async () => {
    setWorking(true);
    setError(null);
    const wrong = await saveGuestWithGoogle().catch(() => 'No connection. Try again in a moment.');
    if (wrong) { setError(wrong); setWorking(false); }
  };

  return (
    <div style={{ display: 'grid', gap: 10, paddingTop: 10 }}>
      <p className="tv-ui-s" style={{ margin: 0 }}>
        You’re a guest: this opens only in this browser. Add a login to keep it if you change phone or clear your browser. Nothing you’ve made is lost.
      </p>
      {google && <Button hint="→" disabled={working} onClick={withGoogle}>Keep it with Google</Button>}
      <form className="tv-form" onSubmit={withEmail} aria-label="add a login">
        <label className="tv-field" htmlFor="f-keep-email">
          <span className="tv-field__label">{google ? 'or email' : 'email'}</span>
          <input id="f-keep-email" className="tv-field__input" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="tv-field" htmlFor="f-keep-password">
          <span className="tv-field__label">password</span>
          <input id="f-keep-password" className="tv-field__input" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {error && <div className="tv-field-error" role="alert">{error}</div>}
        <button className="tv-btn" type="submit" disabled={working}>
          <span>{working ? 'Saving…' : 'Add this login'}</span><span className="tv-btn__hint">{working ? '' : '→'}</span>
        </button>
      </form>
    </div>
  );
}
