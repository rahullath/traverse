import React, { useEffect, useRef, useState } from "react";
import { guestsOn, startGuest } from "../../lib/auth/guest";

/**
 * The quiet way in, at the bottom of sign-in: no email, a name if you like.
 * Shown only when guest accounts are switched on, so it's never a dead button.
 */
export function GuestStart({ onStart, onReady }: { onStart: () => void; onReady: () => Promise<void> }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    let live = true;
    guestsOn().then((v) => {
      if (!live) return;
      // Came from a "no email needed" button: open the form they were promised.
      asked.current = v && new URLSearchParams(window.location.search).get("guest") === "1";
      if (asked.current) setOpen(true);
      setOn(v);
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (on && asked.current) form.current?.scrollIntoView?.({ block: "center" });
  }, [on]);

  if (!on) return null;

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorking(true);
    setError(null);
    onStart();
    const wrong = await startGuest(name);
    if (wrong) { setError(wrong); setWorking(false); return; }
    await onReady();
    setWorking(false);
  };

  if (!open) {
    return (
      <p className="tv-foot-note">
        Not sure yet? <button type="button" className="tv-guest__open" onClick={() => setOpen(true)}>Try it without an account</button>
      </p>
    );
  }

  return (
    <form ref={form} className="tv-form" onSubmit={start} aria-label="try without an account">
      <label className="tv-field" htmlFor="f-guest-name">
        <span className="tv-field__label">a name, if you like</span>
        <input id="f-guest-name" className="tv-field__input" value={name} maxLength={60} placeholder="Optional" autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      {error && <div className="tv-field-error" role="alert">{error}</div>}
      <button className="tv-btn" type="submit" disabled={working}>
        <span>{working ? "Opening…" : "Start as a guest"}</span>
        <span className="tv-btn__hint">{working ? "" : "no email"}</span>
      </button>
      <p className="tv-foot-note">
        It opens only in this browser. You can add a login later in Settings and keep everything.
      </p>
    </form>
  );
}
