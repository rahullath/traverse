// Build a chain from what has to be true before you leave.
//
// One screen. Common steps come ticked, the keystone is guessed, and each
// step's reason is behind a small "?" instead of a paragraph. One tap saves.
// In "add" mode it's the same list without the ticks, for adding to a chain
// you already have. The result goes back to the editor, which saves it.

import React, { useMemo, useState } from 'react';
import { Seg } from '@/components/tv';
import type { Purpose, RoutineStep } from '@/lib/chains/routine';
import { PURPOSES, ROUTINE_LIMITS, routineMinutes } from '@/lib/chains/routine';
import {
  PURPOSE_INFO,
  STARTER_SOFT_MAX,
  buildChain,
  cardsNotIn,
  stepFromCard,
  type CustomPick,
  type StarterCard,
} from '@/lib/chains/starter';

const PURPOSE_OPTIONS = PURPOSES.map(p => ({ value: p, label: PURPOSE_INFO[p].label.toLowerCase() }));

/** Ticked by default when building: an ordinary morning, six steps. */
export const DEFAULT_PICKS = ['water', 'shower', 'teeth', 'dressed', 'eat', 'bag'];
const KEYSTONE_GUESS = ['shower', 'dressed', 'eat'];

function CardButton({ card, on, onToggle, coveredBy }: { card: StarterCard; on: boolean; onToggle: () => void; coveredBy?: string }) {
  const [info, setInfo] = useState(false);
  if (coveredBy) {
    return (
      <p className="tv-ui-s tv-starter__covered">
        {card.name}: the small version of the {coveredBy.toLowerCase()}, for short days.
      </p>
    );
  }
  return (
    <div className="tv-starter__row">
      <div className="tv-starter__line">
        <button
          type="button"
          className={`tv-btn tv-btn--quiet tv-now-pick tv-starter__card${on ? ' tv-now-pick--on' : ''}`}
          aria-pressed={on}
          onClick={onToggle}
        >
          <span>
            <span className="tv-now-pick__box" aria-hidden="true">{on ? '✓' : ''}</span>
            <span className="tv-starter__name">{card.name}</span>
          </span>
          <span className="tv-ui-s tv-starter__min">{card.minutes}m</span>
        </button>
        <button type="button" className="tv-starter__info" aria-expanded={info}
          aria-label={`why ${card.name.toLowerCase()}`} onClick={() => setInfo(v => !v)}>?</button>
      </div>
      {info && (
        <p className="tv-ui-s tv-starter__why">
          {card.why}
          {card.small && <> Short on time: {card.small.name.toLowerCase()}, {card.small.minutes}m.</>}
        </p>
      )}
    </div>
  );
}

function numberFrom(v: string, max = ROUTINE_LIMITS.maxMinutes) {
  const n = Number(v.replace(/\D/g, '').slice(0, 3));
  return Math.min(max, Number.isFinite(n) ? n : 0);
}

function CustomForm({ onAdd }: { onAdd: (p: CustomPick) => void }) {
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState<Purpose>('body');
  const [minutes, setMinutes] = useState('5');
  const [small, setSmall] = useState('');
  const [smallMinutes, setSmallMinutes] = useState('');
  const m = numberFrom(minutes);
  const sm = smallMinutes === '' ? Math.max(1, Math.round(m / 4)) : numberFrom(smallMinutes);
  const smallOk = !small.trim() || sm < m;

  const add = () => {
    if (!name.trim() || !smallOk) return;
    onAdd({ name: name.trim(), purpose, minutes: m, ...(small.trim() ? { small: { name: small.trim(), minutes: sm } } : {}) });
    setName(''); setMinutes('5'); setSmall(''); setSmallMinutes('');
  };

  return (
    <details className="tv-now-week tv-starter__own">
      <summary className="tv-label">write your own</summary>
      <div className="tv-now-form">
        <div className="tv-chain__line">
          <input className="tv-field__input tv-chain__name" aria-label="your step" placeholder="e.g. water the plants"
            maxLength={ROUTINE_LIMITS.maxName} value={name} onChange={e => setName(e.target.value)} />
          <input className="tv-field__input tv-chain__min" aria-label="minutes for your step" inputMode="numeric"
            value={minutes} onChange={e => setMinutes(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          <span className="tv-ui-s">m</span>
        </div>
        <div className="tv-now-segrow">
          <span className="tv-ui-s">what’s it for?</span>
          <Seg value={purpose} options={PURPOSE_OPTIONS} onChange={v => setPurpose(v as Purpose)} />
        </div>
        <div className="tv-chain__line">
          <input className="tv-field__input tv-chain__name" aria-label="smaller version of your step"
            placeholder="smaller version for bad days (optional)" maxLength={ROUTINE_LIMITS.maxName}
            value={small} onChange={e => setSmall(e.target.value)} />
          <input className="tv-field__input tv-chain__min" aria-label="minutes for the smaller version" inputMode="numeric"
            placeholder={String(Math.max(1, Math.round(m / 4)))}
            value={smallMinutes} onChange={e => setSmallMinutes(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          <span className="tv-ui-s">m</span>
        </div>
        {!smallOk && <p className="tv-field-error">The smaller version needs fewer minutes than the step.</p>}
        <button type="button" className="tv-btn tv-btn--ghost" disabled={!name.trim() || !smallOk} onClick={add}>
          <span>Add it</span><span className="tv-btn__hint">+</span>
        </button>
      </div>
    </details>
  );
}

export function ChainBuilder({
  mode,
  existing = [],
  onDone,
  onCancel,
}: {
  /** "build" starts a chain from scratch; "add" suggests steps for an existing one. */
  mode: 'build' | 'add';
  existing?: RoutineStep[];
  onDone: (steps: RoutineStep[]) => void;
  onCancel: () => void;
}) {
  const cards = useMemo(() => (mode === 'add' ? cardsNotIn(existing) : cardsNotIn([])), [mode, existing]);
  const [picked, setPicked] = useState<string[]>(() => (mode === 'build' ? DEFAULT_PICKS.filter(id => cards.some(c => c.id === id)) : []));
  const [custom, setCustom] = useState<CustomPick[]>([]);
  const [keystoneChoice, setKeystone] = useState<string | null>(null);

  // A covered card (face wash with a shower) doesn't count.
  const base = useMemo(() => buildChain(picked, custom), [picked, custom]);
  const count = base.length;
  // The keystone: the user's choice if it's still picked, else a guess.
  const keystone = mode === 'build'
    ? (keystoneChoice && base.some(s => s.id === keystoneChoice) ? keystoneChoice : KEYSTONE_GUESS.find(id => base.some(s => s.id === id)) ?? base[0]?.id ?? null)
    : null;
  const chain = useMemo(() => buildChain(picked, custom, keystone), [picked, custom, keystone]);
  const total = routineMinutes(chain);

  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  const finishAdd = () => {
    // New steps go on the end; the user moves them where they belong.
    const fromCards = cards.filter(c => picked.includes(c.id)).map(c => stepFromCard(c));
    const fromCustom = buildChain([], custom);
    const taken = new Set(existing.map(s => s.id));
    const unique = [...fromCards, ...fromCustom].map(s => {
      let id = s.id;
      let n = 2;
      while (taken.has(id)) id = `${s.id}-${n++}`;
      taken.add(id);
      return { ...s, id };
    });
    onDone(unique);
  };

  return (
    <section className="tv-starter" aria-label={mode === 'build' ? 'build your chain' : 'suggest steps'}>
      <h3 className="tv-prompt__title">
        {mode === 'build' ? 'What do you do between waking up and leaving?' : 'Anything missing?'}
      </h3>
      <p className="tv-prompt__caption">
        {mode === 'build'
          ? 'That’s your chain. Today walks you through it one step at a time, in this order. The usual ones are ticked: untick what you don’t do.'
          : 'Tap ? to see why a step helps. Picked steps go on the end of your chain.'}
      </p>

      {PURPOSES.map(p => {
        const group = cards.filter(c => c.purpose === p);
        if (group.length === 0) return null;
        return (
          <div key={p} className="tv-actions tv-starter__group">
            <div className="tv-label">{PURPOSE_INFO[p].label.toLowerCase()}</div>
            {group.map(c => {
              const cover = c.coveredBy && picked.includes(c.coveredBy) ? cards.find(x => x.id === c.coveredBy)?.name : undefined;
              return <CardButton key={c.id} card={c} on={picked.includes(c.id)} coveredBy={cover} onToggle={() => toggle(c.id)} />;
            })}
          </div>
        );
      })}

      {custom.length > 0 && (
        <div className="tv-actions">
          <div className="tv-label">yours</div>
          {custom.map((c, i) => (
            <div key={`${c.name}-${i}`} className="tv-chain__line">
              <span className="tv-chain__name">{c.name}</span>
              <span className="tv-ui-s">{c.minutes}m · {PURPOSE_INFO[c.purpose].label.toLowerCase()}</span>
              <button type="button" className="tv-close tv-chain__tap" aria-label={`remove ${c.name}`}
                onClick={() => setCustom(cs => cs.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
        </div>
      )}

      <CustomForm onAdd={p => setCustom(cs => [...cs, p])} />

      {mode === 'build' && count > 0 && (
        <label className="tv-starter__keystone">
          <span className="tv-label">keystone</span>
          <select className="tv-field__input" aria-label="keystone" value={keystone ?? ''} onChange={e => setKeystone(e.target.value)}>
            {base.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span className="tv-ui-s">The step that gets the rest going. Today keeps it even on short days.</span>
        </label>
      )}

      {mode === 'build' && count > STARTER_SOFT_MAX && (
        <p className="tv-ui-s" role="status">
          That’s {count}. Starting with {STARTER_SOFT_MAX} or fewer is easier; you can add more once these stick.
        </p>
      )}

      <div className="tv-actions">
        <button type="button" className="tv-btn tv-btn--primary" disabled={count === 0}
          onClick={() => (mode === 'build' ? onDone(chain) : finishAdd())}>
          <span>{mode === 'build' ? 'Save my chain' : count > 0 ? `Add ${count}` : 'Pick one or more'}</span>
          <span className="tv-btn__hint">{mode === 'build' ? `${count} steps · ~${total}m` : '+'}</span>
        </button>
        <button type="button" className="tv-btn tv-btn--quiet" onClick={onCancel}>
          <span>{mode === 'build' ? 'Not now' : 'Cancel'}</span><span className="tv-btn__hint">×</span>
        </button>
      </div>
      {mode === 'build' && <p className="tv-ui-s">Order, minutes and small versions can all be changed afterwards.</p>}
    </section>
  );
}
