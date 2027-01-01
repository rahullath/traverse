// End of the day. Closed until the user picks something; then up to three
// small things, each with a smaller version. Undone ones are never mentioned.

import React, { useState } from 'react';
import { EVENING_IDEAS, EVENING_MAX, loadEvening, saveEvening, type Evening, type EveningThing } from '@/lib/now/evening';

function Picker({ evening, onChange, onClose }: { evening: Evening; onChange: (e: Evening) => void; onClose?: () => void }) {
  const [own, setOwn] = useState('');
  const [small, setSmall] = useState('');
  const full = evening.items.length >= EVENING_MAX;
  const own_ = evening.items.filter(i => !EVENING_IDEAS.some(x => x.id === i.id));
  const has = (id: string) => evening.items.some(i => i.id === id);
  const toggle = (thing: EveningThing) => onChange({
    ...evening,
    items: has(thing.id) ? evening.items.filter(i => i.id !== thing.id) : [...evening.items, thing],
  });
  const add = () => {
    if (!own.trim() || full) return;
    toggle({ id: `own-${Date.now()}`, name: own.trim(), small: small.trim() || undefined });
    setOwn('');
    setSmall('');
  };
  return (
    <div>
      <p className="tv-prompt__caption" style={{ margin: '8px 0' }}>
        Pick one. Up to three if you like. They’ll be here in the evening, and clear by morning. Stays on this device.
      </p>
      {[...EVENING_IDEAS, ...own_].map(t => (
        <button key={t.id} type="button" aria-label={t.name} aria-pressed={has(t.id)} disabled={full && !has(t.id)}
          className={`tv-btn tv-btn--quiet tv-now-pick${has(t.id) ? ' tv-now-pick--on' : ''}`}
          style={{ width: '100%', marginTop: 6, opacity: full && !has(t.id) ? 0.45 : 1 }} onClick={() => toggle(t)}>
          <span>{t.name}</span>
          <span className="tv-btn__hint">{has(t.id) ? '✓' : t.small ? `or ${t.small.toLowerCase()}` : ''}</span>
        </button>
      ))}
      {!full && (
        <div className="tv-form tv-now-form">
          <label className="tv-field">
            <span className="tv-field__label">something else</span>
            <input className="tv-field__input" value={own} placeholder="e.g. lunch in the fridge" maxLength={80}
              onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
          </label>
          {own.trim() && (
            <label className="tv-field">
              <span className="tv-field__label">smaller version · optional</span>
              <input className="tv-field__input" value={small} placeholder="e.g. a snack in the bag" maxLength={80}
                onChange={e => setSmall(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
            </label>
          )}
          {own.trim() && <button className="tv-close" style={{ alignSelf: 'flex-start' }} onClick={add}>add</button>}
        </div>
      )}
      {onClose && <div className="tv-now-inline" style={{ marginTop: 8 }}><button className="tv-close" onClick={onClose}>that’s it</button></div>}
    </div>
  );
}

export function EveningCard({ now, late = false }: {
  now: Date;
  /** Bedtime has passed: sleep first, small versions only. */
  late?: boolean;
}) {
  const [evening, setEvening] = useState<Evening>(() => loadEvening(now));
  const [editing, setEditing] = useState(false);
  const change = (e: Evening) => setEvening(saveEvening(e, now));

  // Stays put while picking the first ones, so the list doesn't jump.
  if (!evening.items.length && !editing) {
    if (late) return null;
    return (
      <section className="tv-now-week" aria-label="make tomorrow easier">
        <button className="tv-link-btn" onClick={() => setEditing(true)}>Make tomorrow easier</button>
        <p className="tv-ui-s" style={{ margin: 0 }}>One small thing tonight, if you want.</p>
      </section>
    );
  }

  const { items, done, small } = evening;
  const line = late
    ? 'Bed counts more than any of this. The small ones are here if you want one.'
    : done.length === 0 ? 'Any one of these helps. None is fine too.'
    : done.length < items.length ? 'Tomorrow’s already a bit easier. That’s enough.'
    : 'Tomorrow’s a bit easier. Goodnight.';

  return (
    <section className="tv-card" aria-label="make tomorrow easier">
      <div className="tv-label">make tomorrow easier</div>
      {editing ? <Picker evening={evening} onChange={change} onClose={() => setEditing(false)} /> : (
        <>
          <p className="tv-prose" style={{ margin: 0 }}>{line}</p>
          {items.map(t => {
            const isDone = done.includes(t.id);
            const isSmall = !!t.small && (late || small.includes(t.id));
            const name = isSmall ? t.small! : t.name;
            return (
              <div key={t.id} className="tv-setting">
                <div className="tv-setting__label">
                  <span className="tv-setting__name">{name}</span>
                  {isSmall && !late && <span className="tv-setting__hint">small version · still counts</span>}
                </div>
                <div className="tv-now-rowactions">
                  {isDone ? (
                    <button className="tv-close" aria-label={`undo: ${name}`}
                      onClick={() => change({ ...evening, done: done.filter(id => id !== t.id) })}>✓ done</button>
                  ) : (
                    <>
                      <button className="tv-close" aria-label={`done: ${name}`}
                        onClick={() => change({ ...evening, done: [...done, t.id] })}>done</button>
                      {t.small && !isSmall && (
                        <button className="tv-close" aria-label={`smaller: ${t.small}`}
                          onClick={() => change({ ...evening, small: [...small, t.id] })}>smaller</button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!late && <button className="tv-link-btn" onClick={() => setEditing(true)}>change these</button>}
        </>
      )}
    </section>
  );
}
