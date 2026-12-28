// Plan → your chain. One list the user owns: name, minutes, how much it
// matters when time is short, and whether it has to come after the step
// above. Unlinked steps can be flipped around on the day.
//
// Every edit is local and instant; the chain saves itself shortly after you
// stop touching it. No save button, no reload.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Seg } from '@/components/tv';
import type { RoutineStep, RoutineTier } from '@/lib/chains/routine';
import { ROUTINE_LIMITS, routineMinutes } from '@/lib/chains/routine';
import { ChainBuilder } from './ChainBuilder';

const TIER_OPTIONS = [
  { value: 'keystone', label: 'keystone' },
  { value: 'essential', label: 'needed' },
  { value: 'optional', label: 'if time' },
];

type Status = 'loading' | 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'load-error';

let newId = 0;
const makeId = () => `step-${Date.now().toString(36)}-${(newId++).toString(36)}`;

/** Steps worth saving: unnamed rows are still being written, so they wait. */
const savable = (steps: RoutineStep[]) =>
  steps
    .filter(s => s.name.trim())
    .map((s, i) => ({ ...s, name: s.name.trim(), linked: i === 0 ? false : s.linked }));

function MinutesInput({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  // Keep what's typed (including an empty box) so the field never jumps under your fingers.
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    if (Number(draft) !== value) setDraft(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      className="tv-field__input tv-chain__min"
      aria-label={label}
      inputMode="numeric"
      value={draft}
      onChange={e => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 3);
        setDraft(t);
        if (t !== '') onChange(Math.min(ROUTINE_LIMITS.maxMinutes, Number(t)));
      }}
      onBlur={() => { if (draft === '') { setDraft('0'); onChange(0); } }}
    />
  );
}

export function ChainEditor({ startOpen = false, saveDelay = 700 }: { startOpen?: boolean; saveDelay?: number }) {
  const [steps, setSteps] = useState<RoutineStep[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [status, setStatus] = useState<Status>('loading');
  const [moved, setMoved] = useState<{ id: string; n: number } | null>(null);
  const [open, setOpen] = useState(startOpen);
  const [building, setBuilding] = useState<'build' | 'add' | null>(null);
  // The generic chain stays out of the way until asked for.
  const [showGeneric, setShowGeneric] = useState(false);
  // One step open at a time; the rest are a single line each.
  const [openStep, setOpenStep] = useState<string | null>(null);

  // "Edit my chain" links (/plan#chain) land here, already open.
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const arrive = (wanted: boolean) => {
      if (!wanted) return;
      setOpen(true);
      box.current?.scrollIntoView?.({ block: 'start' });
    };
    const onHash = () => arrive(window.location.hash === '#chain');
    arrive(startOpen || window.location.hash === '#chain');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [startOpen]);

  const latest = useRef<RoutineStep[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const unsaved = useRef(false);

  useEffect(() => {
    fetch('/api/chain-routine')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => {
        const loaded = Array.isArray(d.routine) ? d.routine : [];
        latest.current = loaded;
        setSteps(loaded);
        setIsDefault(!!d.is_default);
        // No chain of their own yet: open on the suggestions, so tapping one is
        // the first thing to do, not reading about chains.
        if (d.is_default) { setOpen(true); setBuilding('build'); }
        setStatus('idle');
      })
      .catch(() => setStatus('load-error'));
  }, []);

  const save = useCallback(async (keepalive = false) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const routine = savable(latest.current);
    if (routine.length === 0 || !unsaved.current) return;
    const mine = ++seq.current;
    unsaved.current = false;
    setStatus('saving');
    try {
      const r = await fetch('/api/chain-routine', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ routine }),
        keepalive,
      });
      if (!r.ok) throw new Error(String(r.status));
      if (mine === seq.current && !unsaved.current) { setIsDefault(false); setStatus('saved'); }
    } catch {
      unsaved.current = true;
      if (mine === seq.current) setStatus('error');
    }
  }, []);

  // Don't lose the last edit if the page is closed inside the debounce window.
  useEffect(() => {
    const flush = () => { if (unsaved.current) void save(true); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [save]);

  const change = (next: RoutineStep[]) => {
    // The first step has nothing above it to follow.
    const fixed = next.map((s, i) => (i === 0 && s.linked ? { ...s, linked: false } : s));
    latest.current = fixed;
    unsaved.current = true;
    setSteps(fixed);
    setStatus('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), saveDelay);
  };

  const update = (i: number, patch: Partial<RoutineStep>) =>
    change(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const setTier = (i: number, tier: RoutineTier) =>
    // One keystone: picking a new one makes the old one "needed".
    change(steps.map((s, j) => (j === i ? { ...s, tier } : tier === 'keystone' && s.tier === 'keystone' ? { ...s, tier: 'essential' } : s)));

  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    setMoved(m => ({ id: steps[i].id, n: (m?.n ?? 0) + 1 }));
    change(next);
  };

  const remove = (i: number) => change(steps.filter((_, j) => j !== i));
  const add = () => {
    const id = makeId();
    setOpenStep(id);
    change([...steps, { id, name: '', minutes: 5, tier: 'essential' }]);
  };
  const fromBuilder = (picked: RoutineStep[]) => {
    setBuilding(null);
    if (picked.length === 0) return;
    // A built chain replaces the default list; suggested steps join the end.
    change(building === 'build' ? picked : [...steps, ...picked].slice(0, ROUTINE_LIMITS.maxSteps));
  };
  const setSmall = (i: number, small: string) => {
    const s = steps[i];
    if (!small) return update(i, { small: undefined, smallMinutes: undefined });
    update(i, { small, smallMinutes: s.smallMinutes ?? Math.max(0, Math.min(s.minutes - 1, Math.round(s.minutes / 4))) });
  };

  const total = routineMinutes(steps);
  const keystone = steps.find(s => s.tier === 'keystone');
  const hasBlank = steps.some(s => !s.name.trim());

  const statusText =
    status === 'saving' || status === 'pending' ? 'saving…'
    : status === 'saved' ? 'saved · Today uses it too'
    : status === 'error' ? null
    : isDefault ? 'not saved yet · edit anything to make it yours'
    : 'saved';

  return (
    <details ref={box} id="chain" className="tv-chain" data-tour-target="chain" open={open || undefined} onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="tv-chain__head">
        <span className="tv-chain__title">Your chain</span>
        <span className="tv-chain__edit">{open ? 'close' : 'edit'}</span>
        <span className="tv-ui-s tv-chain__sum">
          {status === 'loading' || status === 'load-error' ? 'the steps between bed and the door'
            : isDefault && status === 'idle' ? 'not set up yet'
            : `${steps.length} steps · ~${total} min${keystone ? ` · keystone: ${keystone.name.toLowerCase()}` : ''}`}
        </span>
      </summary>
      {!isDefault && (
        <details className="tv-explain">
          <summary>How this works</summary>
          <p>Your usual order, top to bottom. <span className="tv-mono">↳</span> means it always comes after the step above; the rest can be swapped on the day.</p>
          <p>The keystone is the one step that makes the rest happen, like a shower or getting dressed. Today protects it first. When time is short, Today offers the small versions, and only “if time” steps are ever offered for skipping.</p>
        </details>
      )}

      {status === 'loading' && <p className="tv-ui-s">loading…</p>}
      {status === 'load-error' && (
        <p className="tv-field-error" role="alert">Couldn't load your chain. The defaults still work.</p>
      )}

      {building && (
        <ChainBuilder mode={building} existing={steps} onDone={fromBuilder} onCancel={() => setBuilding(null)} />
      )}

      {!building && isDefault && status === 'idle' && (
        <div className="tv-actions tv-starter__intro">
          <p className="tv-prompt__caption" style={{ margin: 0 }}>
            The few things you do between bed and the door. Pick yours in about a minute.
          </p>
          <button type="button" className="tv-btn tv-btn--primary" onClick={() => setBuilding('build')}>
            <span>Build my chain</span><span className="tv-btn__hint">3 steps</span>
          </button>
          {!showGeneric && (
            <button type="button" className="tv-btn tv-btn--quiet" onClick={() => setShowGeneric(true)}>
              <span>Use a generic one for now</span><span className="tv-btn__hint">edit it later</span>
            </button>
          )}
        </div>
      )}

      {!building && status !== 'loading' && status !== 'load-error' && (!isDefault || showGeneric) && (
        <>
          <ol className="tv-chain__list">
            {steps.map((s, i) => {
              const isOpen = openStep === s.id || !s.name.trim();
              const tierWord = s.tier === 'keystone' ? 'keystone' : s.tier === 'optional' ? 'if time' : null;
              return (
              <li
                key={moved?.id === s.id ? `${s.id}:${moved.n}` : s.id}
                className={`tv-chain__row${moved?.id === s.id ? ' tv-chain__row--moved' : ''}${isOpen ? ' tv-chain__row--open' : ''}`}
              >
                {!isOpen ? (
                  <>
                    <div className="tv-chain__line">
                      <span className="tv-chain__name">{s.linked ? <span className="tv-mono" aria-label="after the step above">↳ </span> : null}{s.name}</span>
                      <span className="tv-ui-s tv-chain__meta">{s.minutes}m{tierWord ? ` · ${tierWord}` : ''}</span>
                      <button type="button" className="tv-link-btn tv-chain__change" aria-label={`change ${s.name}`} onClick={() => setOpenStep(s.id)}>change</button>
                    </div>
                    {s.small && <p className="tv-ui-s tv-chain__why tv-chain__why--flush" data-tour-target="chain-small-set">small: {s.small.toLowerCase()} · {s.smallMinutes ?? 0}m</p>}
                  </>
                ) : (
                  <>
                    <div className="tv-chain__line">
                      <input
                        className="tv-field__input tv-chain__name"
                        aria-label="step name"
                        value={s.name}
                        maxLength={ROUTINE_LIMITS.maxName}
                        placeholder="e.g. water the plants"
                        autoFocus={!s.name && i === steps.length - 1 && status === 'pending'}
                        onChange={e => update(i, { name: e.target.value })}
                      />
                      <MinutesInput value={s.minutes} label={`minutes for ${s.name || 'step'}`} onChange={n => update(i, { minutes: n })} />
                      <span className="tv-ui-s">m</span>
                    </div>
                    {s.why && <p className="tv-ui-s tv-chain__why tv-chain__why--flush">{s.why}</p>}
                    <div className="tv-chain__line" data-tour-target={s.small ? 'chain-small-set' : 'chain-small'}>
                      <span className="tv-ui-s">small</span>
                      <input
                        className="tv-field__input tv-chain__smallname"
                        aria-label={`smaller version of ${s.name || 'step'}`}
                        value={s.small ?? ''}
                        maxLength={ROUTINE_LIMITS.maxName}
                        placeholder="small version for bad days"
                        onChange={e => setSmall(i, e.target.value)}
                      />
                      {s.small != null && (
                        <>
                          <MinutesInput value={s.smallMinutes ?? 0} label={`minutes for the smaller version of ${s.name || 'step'}`}
                            onChange={n => update(i, { smallMinutes: n })} />
                          <span className="tv-ui-s">m</span>
                        </>
                      )}
                    </div>
                    {s.small != null && (s.smallMinutes ?? 0) >= s.minutes && (
                      <p className="tv-field-error tv-chain__why tv-chain__why--flush">Needs fewer minutes than the step, or it won’t be offered.</p>
                    )}
                    <Seg value={s.tier} options={TIER_OPTIONS} onChange={v => setTier(i, v as RoutineTier)} />
                    <div className="tv-chain__line tv-chain__tools">
                      <button type="button" className="tv-close tv-chain__tap" aria-label={`move ${s.name || 'step'} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="tv-close tv-chain__tap" aria-label={`move ${s.name || 'step'} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>↓</button>
                      {i > 0 && (
                        <button
                          type="button"
                          className={`tv-close tv-chain__link${s.linked ? ' tv-chain__link--on' : ''}`}
                          aria-pressed={!!s.linked}
                          onClick={() => update(i, { linked: !s.linked })}
                        >
                          ↳ {s.linked ? `after ${steps[i - 1].name.toLowerCase() || 'above'}` : 'any order'}
                        </button>
                      )}
                      <span className="tv-chain__spacer" />
                      <button type="button" className="tv-link-btn" aria-label={`remove ${s.name || 'step'}`} onClick={() => remove(i)}>remove</button>
                      {s.name.trim() && <button type="button" className="tv-link-btn" onClick={() => setOpenStep(null)}>done</button>}
                    </div>
                  </>
                )}
              </li>
              );
            })}
          </ol>

          <div className="tv-actions">
            {steps.length < ROUTINE_LIMITS.maxSteps && (
              <button type="button" className="tv-btn tv-btn--ghost" onClick={add}>
                <span>Add a step</span><span className="tv-btn__hint">+</span>
              </button>
            )}
            {steps.length < ROUTINE_LIMITS.maxSteps && (
              <button type="button" className="tv-btn tv-btn--quiet" onClick={() => setBuilding('add')}>
                <span>Suggest a step</span><span className="tv-btn__hint">with why</span>
              </button>
            )}
            <p className="tv-ui-s tv-chain__status" aria-live="polite">
              {status === 'error' ? (
                <>couldn't save · <button type="button" className="tv-inline-link" onClick={() => { unsaved.current = true; void save(); }}>try again</button></>
              ) : statusText}
              {hasBlank ? ' · unnamed steps wait until they have a name' : ''}
            </p>
          </div>
        </>
      )}
    </details>
  );
}
