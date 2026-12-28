import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RouteKey } from './nav';

// A guided walk through Today, Plan and Settings. Each step lights up the
// real thing it talks about; when the next step lives on another page, Next
// goes there and the tour carries on. Progress is kept on the device, so a
// reload resumes. "Skip the tour" or Escape end it in one tap; Settings can
// start it again. Rendered at the top of <body> so nothing paints over it.

export const TOUR_KEY = 'traverse.tour';

export interface TourStep {
  page: RouteKey;
  href: string;
  /** data-tour-target names, first one on screen wins. None on screen: a centred card. */
  targets: string[];
  title: string;
  text: string;
}

export const TOUR_STEPS: TourStep[] = [
  { page: 'today', href: '/today', targets: ['now'], title: 'What now',
    text: 'This is the whole idea: the next thing to do, and the one time that matters. Free time stays free.' },
  { page: 'today', href: '/today', targets: ['unstick'], title: 'Can’t get going?',
    text: 'Stuck? Tap this. It starts with your body (sit up, some water, another room) before anything else.' },
  { page: 'plan', href: '/plan', targets: ['add-anchor'], title: 'Anchors',
    text: 'An anchor is something that happens whether you’re ready or not: a lecture, a shift, the GP, a call. Add the day’s here.' },
  { page: 'plan', href: '/plan', targets: ['anchor-details', 'add-anchor'], title: 'Working back from it',
    text: 'Each anchor knows how you get there and how late is fine. traverse works back from it to tell you when to start and when to leave. Tick “every …” when adding one and it comes back each week.' },
  { page: 'plan', href: '/plan', targets: ['chain'], title: 'Your chain',
    text: 'The few things between bed and the door, in your order. The keystone is the one that makes the rest happen. Tap “edit” here to change it any time.' },
  { page: 'plan', href: '/plan', targets: ['chain-small-set', 'chain-small', 'chain'], title: 'Small versions',
    text: 'Short on time, Today offers the small version of a step (a quick wash instead of a shower) before dropping anything.' },
  { page: 'settings', href: '/settings', targets: ['rhythm'], title: 'Your rhythm',
    text: 'When you usually wake and how much sleep you need. It sets the morning and tonight’s suggested bedtime.' },
  { page: 'settings', href: '/settings', targets: ['meds'], title: 'Meds, weather, calendars',
    text: 'Meds at your own times, a line about the weather when you leave, calendars that bring anchors in. All optional.' },
  { page: 'settings', href: '/settings', targets: ['tell-us'], title: 'That’s it',
    text: 'Tell us what’s wrong, pass traverse on, or see this tour again from here.' },
];

type Stored = { done: true } | { step: number } | null;

function readStored(): Stored {
  try {
    const v = localStorage.getItem(TOUR_KEY);
    if (v === 'done') return { done: true };
    const m = v?.match(/^step:(\d+)$/);
    if (m && Number(m[1]) < TOUR_STEPS.length) return { step: Number(m[1]) };
  } catch { return { done: true }; }
  return null;
}
function store(v: 'done' | number) {
  try { localStorage.setItem(TOUR_KEY, v === 'done' ? 'done' : `step:${v}`); } catch { /* blocked: fine */ }
}

export function tourDone(): boolean {
  const s = readStored();
  return !!s && 'done' in s;
}
export function resetTour() {
  try { localStorage.removeItem(TOUR_KEY); } catch { /* blocked: fine */ }
}

/**
 * Which step to show on this page, if any. `?tour` (or `?tour=N`) asks for it;
 * otherwise an unfinished tour resumes on its own page, and a first visit to
 * Today starts it.
 */
export function startingStep(page: RouteKey, search: string, stored: Stored): number | null {
  const q = new URLSearchParams(search);
  if (q.has('tour')) {
    const n = Number(q.get('tour'));
    const step = Number.isInteger(n) && n >= 0 && n < TOUR_STEPS.length ? n : 0;
    return TOUR_STEPS[step].page === page ? step : null;
  }
  if (stored && 'done' in stored) return null;
  if (stored && 'step' in stored) return TOUR_STEPS[stored.step].page === page ? stored.step : null;
  return page === 'today' ? 0 : null;
}

function findTarget(names: string[]): HTMLElement | null {
  for (const n of names) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-tour-target="${n}"]`))) {
      // Something folded away (the chain) is opened so it can be seen.
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
        if (!d.open) d.open = true;
      }
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

interface Box { top: number; left: number; width: number; height: number }

export function Tour({ page, theme }: { page: RouteKey; theme?: string }) {
  const [step, setStep] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  // The card's own height: the lit thing is scrolled into the room left beside it.
  const cardRef = useRef<HTMLElement | null>(null);

  // Decide after mount: the server never knows, so nothing flashes.
  useEffect(() => {
    const s = startingStep(page, window.location.search, readStored());
    if (s != null) { store(s); setStep(s); }
  }, [page]);

  const end = useCallback(() => { store('done'); setStep(null); }, []);

  const go = useCallback((next: number) => {
    store(next);
    const s = TOUR_STEPS[next];
    if (s.page === page) { setStep(next); return; }
    window.location.href = `${s.href}?tour=${next}`;
  }, [page]);

  // Find the thing being explained, bring it into view, and keep measuring:
  // pages load in pieces and people scroll.
  useLayoutEffect(() => {
    if (step == null) { setBox(null); return; }
    let scrolled = false;
    const started = Date.now();
    const measure = () => {
      const el = findTarget(TOUR_STEPS[step].targets);
      if (!el) { setBox(b => (b ? null : b)); return; }
      // Pages load in pieces, so keep bringing it into view for the first
      // moments while it's still off screen; after that, people scroll.
      const r1 = el.getBoundingClientRect();
      const offscreen = r1.bottom < 0 || r1.top > window.innerHeight;
      if (!scrolled || (offscreen && Date.now() - started < 2500)) {
        scrolled = true;
        // Put its top just under where the card sits, so the card never covers
        // the start of what it's explaining. Short things are simply centred.
        const cardH = cardRef.current?.offsetHeight ?? 320;
        const r0 = el.getBoundingClientRect();
        const room = window.innerHeight - cardH - 48;
        if (r0.height > room / 1.2 && typeof window.scrollBy === 'function') window.scrollBy({ top: r0.top - (cardH + 32), behavior: 'smooth' });
        else el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }
      const r = el.getBoundingClientRect();
      const pad = 6;
      setBox(b => {
        const n = { top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
        return b && Math.abs(b.top - n.top) < 1 && Math.abs(b.left - n.left) < 1 && Math.abs(b.height - n.height) < 1 && Math.abs(b.width - n.width) < 1 ? b : n;
      });
    };
    measure();
    const t = window.setInterval(measure, 250);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => { window.clearInterval(t); window.removeEventListener('scroll', measure, true); window.removeEventListener('resize', measure); };
  }, [step]);

  useEffect(() => {
    if (step == null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') end(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, end]);

  if (step == null) return null;
  const s = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;
  // The card sits away from what it points at: below it when the thing is
  // high on the screen, above it otherwise; centred when nothing is lit.
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardH = cardRef.current?.offsetHeight ?? 320;
  const place = !box
    ? 'middle'
    : box.top >= cardH + 24
      ? 'top'
      : box.top + box.height <= vh - cardH - 24
        ? 'bottom'
        : box.top + box.height / 2 < vh / 2 ? 'bottom' : 'top';

  return createPortal(
    <div className="tv-tour-layer" data-theme={theme} data-place={place}>
      {box
        ? <div className="tv-tour-ring" aria-hidden="true" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
        : <div className="tv-tour-scrim" aria-hidden="true" />}
      <div className="tv-tour-block" aria-hidden="true" />
      <aside ref={cardRef} className="tv-tour" role="dialog" aria-modal="true" aria-label="a quick tour">
        <div className="tv-label">tour · {step + 1} of {TOUR_STEPS.length}</div>
        <p className="tv-tour__title">{s.title}</p>
        <p className="tv-tour__text">{s.text}</p>
        <div className="tv-tour__actions">
          <button className="tv-tour__skip" onClick={end}>{last ? 'Close' : 'Skip the tour'}</button>
          <span className="tv-tour__nav">
            {step > 0 && <button className="tv-tour__back" onClick={() => go(step - 1)}>Back</button>}
            {last
              ? <button className="tv-tour__next" autoFocus onClick={() => { store('done'); window.location.href = '/plan'; }}>Add your first anchor</button>
              : <button className="tv-tour__next" autoFocus onClick={() => go(step + 1)}>Next</button>}
          </span>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
