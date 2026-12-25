// Build a chain from what has to be true before you leave.
//
// Three short screens: pick (cards grouped by what they're for, or write your
// own), keystone (the one that makes the rest easier), and the chain as it
// will run. In "add" mode it's just the pick screen, for adding to a chain
// you already have. Nothing is saved here: the result goes back to the
// editor, which saves it like any other edit.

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

function CardButton({ card, on, onToggle, coveredBy }: { card: StarterCard; on: boolean; onToggle: () => void; coveredBy?: string }) {
  if (coveredBy) {
    return (
      <p className="tv-ui-s tv-starter__covered">
        {card.name}: part of the {coveredBy.toLowerCase()}, so it’s left out. It’s the small version on short days.
      </p>
    );
  }
  return (
    <button
      type="button"
      className={`tv-btn tv-btn--quiet tv-now-pick tv-starter__card${on ? ' tv-now-pick--on' : ''}`}
      aria-pressed={on}
      onClick={onToggle}
    >
      <span>
        <span className="tv-now-pick__box" aria-hidden="true">{on ? '✓' : ''}</span>
        <span className="tv-starter__name">{card.name}</span>
        <span className="tv-ui-s tv-starter__min">{card.minutes}m</span>
      </span>
      <span className="tv-starter__why">{card.why}</span>
      {card.small && (
        <span className="tv-ui-s tv-starter__small">small version: {card.small.name.toLowerCase()} · {card.small.minutes}m</span>
      )}
    </button>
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
  const [screen, setScreen] = useState<'pick' | 'keystone' | 'review'>('pick');
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState<CustomPick[]>([]);
  const [keystone, setKeystone] = useState<string | null>(null);

  const cards = useMemo(() => (mode === 'add' ? cardsNotIn(existing) : cardsNotIn([])), [mode, existing]);
  // A covered card (face wash with a shower) doesn't count.
  const count = buildChain(picked).length + custom.length;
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

  if (screen === 'keystone') {
    return (
      <section className="tv-starter" aria-label="pick a keystone">
        <div className="tv-label">step 2 of 3 · keystone</div>
        <h3 className="tv-prompt__title">Which one makes the rest easier once it’s done?</h3>
        <p className="tv-prompt__caption">
          For a lot of people it’s the shower or getting dressed: once it’s done, the rest follows. Today keeps it
          even when time is short.
        </p>
        <div className="tv-actions">
          {chain.map(s => (
            <button key={s.id} type="button"
              className={`tv-btn tv-btn--quiet tv-now-pick${keystone === s.id ? ' tv-now-pick--on' : ''}`}
              aria-pressed={keystone === s.id}
              onClick={() => setKeystone(k => (k === s.id ? null : s.id))}>
              <span><span className="tv-now-pick__box" aria-hidden="true">{keystone === s.id ? '✓' : ''}</span>{s.name}</span>
              <span className="tv-btn__hint">{s.minutes}m</span>
            </button>
          ))}
        </div>
        <div className="tv-actions">
          <button type="button" className="tv-btn tv-btn--primary" onClick={() => setScreen('review')}>
            <span>{keystone ? 'That one' : 'Not sure yet, skip this'}</span><span className="tv-btn__hint">→</span>
          </button>
          <button type="button" className="tv-btn tv-btn--quiet" onClick={() => setScreen('pick')}>
            <span>Back</span><span className="tv-btn__hint">←</span>
          </button>
        </div>
      </section>
    );
  }

  if (screen === 'review') {
    return (
      <section className="tv-starter" aria-label="your chain as it will run">
        <div className="tv-label">step 3 of 3 · your chain</div>
        <h3 className="tv-prompt__title">About {total} minutes.</h3>
        <p className="tv-prompt__caption">
          On a day with something fixed, Plan fits this before you leave, plus a margin that’s bigger on low-energy
          days. On short days, Today offers the small versions before anything gets skipped.
        </p>
        <ol className="tv-chain__list">
          {chain.map(s => (
            <li key={s.id} className="tv-chain__row">
              <div className="tv-chain__line">
                <span className="tv-chain__name">{s.linked ? '↳ ' : ''}{s.name}</span>
                <span className="tv-ui-s">{s.minutes}m{s.tier === 'keystone' ? ' · keystone' : s.tier === 'optional' ? ' · if time' : ''}</span>
              </div>
              {s.small && <span className="tv-ui-s">small: {s.small.toLowerCase()} · {s.smallMinutes}m</span>}
            </li>
          ))}
        </ol>
        <div className="tv-actions">
          <button type="button" className="tv-btn tv-btn--primary" onClick={() => onDone(chain)}>
            <span>Use this chain</span><span className="tv-btn__hint">✓</span>
          </button>
          <button type="button" className="tv-btn tv-btn--quiet" onClick={() => setScreen('keystone')}>
            <span>Back</span><span className="tv-btn__hint">←</span>
          </button>
        </div>
        <p className="tv-ui-s">You can change any of it below afterwards: order, minutes, what’s needed.</p>
      </section>
    );
  }

  return (
    <section className="tv-starter" aria-label={mode === 'build' ? 'build your chain' : 'suggest steps'}>
      {mode === 'build' && <div className="tv-label">step 1 of 3 · what has to be true</div>}
      <h3 className="tv-prompt__title">
        {mode === 'build' ? 'What has to be true when you walk out the door?' : 'Anything missing?'}
      </h3>
      <p className="tv-prompt__caption">
        {mode === 'build'
          ? 'Pick the few that matter to you. A short chain you actually do beats a long one you dread.'
          : 'Each one says why it helps. Picked steps go on the end of your chain.'}
      </p>

      {PURPOSES.map(p => {
        const group = cards.filter(c => c.purpose === p);
        if (group.length === 0) return null;
        return (
          <div key={p} className="tv-actions tv-starter__group">
            <div className="tv-label">{PURPOSE_INFO[p].label.toLowerCase()} · {PURPOSE_INFO[p].why.toLowerCase()}</div>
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

      {mode === 'build' && count > STARTER_SOFT_MAX && (
        <p className="tv-ui-s" role="status">
          That’s {count}. Starting with {STARTER_SOFT_MAX} or fewer is easier; you can add more once these stick.
        </p>
      )}

      <div className="tv-actions">
        <button type="button" className="tv-btn tv-btn--primary" disabled={count === 0}
          onClick={() => (mode === 'build' ? setScreen('keystone') : finishAdd())}>
          <span>{mode === 'build' ? 'Next' : count > 0 ? `Add ${count}` : 'Pick one or more'}</span>
          <span className="tv-btn__hint">{mode === 'build' ? `${count} picked · ~${total}m` : '+'}</span>
        </button>
        <button type="button" className="tv-btn tv-btn--quiet" onClick={onCancel}>
          <span>{mode === 'build' ? 'Not now' : 'Cancel'}</span><span className="tv-btn__hint">×</span>
        </button>
      </div>
    </section>
  );
}
