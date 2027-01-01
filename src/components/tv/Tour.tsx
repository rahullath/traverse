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
    text: 'The next thing to do, and the one time that matters. That’s the whole idea.' },
  { page: 'today', href: '/today', targets: ['unstick'], title: 'Can’t get going?',
    text: 'Tap this when you’re stuck. It starts with your body: sit up, some water, another room.' },
  { page: 'plan', href: '/plan', targets: ['add-anchor'], title: 'Anchors',
    text: 'An anchor is something that happens whether you’re ready or not: a lecture, a shift, the GP. traverse works back from it to tell you when to start. It can repeat on the days you choose.' },
  { page: 'plan', href: '/plan', targets: ['chain'], title: 'Your chain',
    text: 'The few things between bed and the door. The keystone gets the rest going. On short days, Today offers smaller versions before dropping anything.' },
  { page: 'settings', href: '/settings', targets: ['rhythm'], title: 'Your rhythm',
    text: 'When you usually wake and how much sleep you need. Today uses it to suggest a bedtime.' },
  { page: 'settings', href: '/settings', targets: ['meds'], title: 'Extras',
    text: 'Meds, weather and calendars. All optional.' },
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

/** Space around the lit thing, and between it, the card and the screen's edge. */
const PAD = 10;
const GAP = 16;

interface Box { top: number; left: number; width: number; height: number }

export function Tour({ page, theme }: { page: RouteKey; theme?: string }) {
  const [step, setStep] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  // The card: the lit thing is scrolled into the room above it.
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

  // Find the thing being explained, bring it into the room above the card,
  // and keep measuring: pages load in pieces and people scroll.
  useLayoutEffect(() => {
    if (step == null) { setBox(null); return; }
    // Pages load in pieces and push things down, so keep putting it in place
    // for a moment after it first appears, unless the person scrolls.
    let settleUntil = 0;
    let theirs = false;
    const taken = () => { theirs = true; };
    const measure = () => {
      // The card is always at the bottom; what's above it is where things show.
      const floor = (cardRef.current?.getBoundingClientRect().top || window.innerHeight) - GAP;
      const el = findTarget(TOUR_STEPS[step].targets);
      if (!el) { setBox(b => (b ? null : b)); return; }
      const r0 = el.getBoundingClientRect();
      if (!settleUntil) settleUntil = Date.now() + 2000;
      if (!theirs && Date.now() < settleUntil) {
        const by = r0.top - Math.max(GAP + PAD, (floor - r0.height) / 2);
        if (Math.abs(by) > 2) window.scrollBy?.({ top: by, behavior: 'instant' as ScrollBehavior });
      }
      // Light only what's in view, so the outline always has four sides.
      const r = el.getBoundingClientRect();
      const top = Math.max(GAP, r.top - PAD);
      const left = Math.max(GAP / 2, r.left - PAD);
      const n = {
        top, left,
        width: Math.min(document.documentElement.clientWidth || window.innerWidth, r.right + PAD + GAP / 2) - GAP / 2 - left,
        height: Math.min(floor, r.bottom + PAD) - top,
      };
      if (n.height < 24) { setBox(b => (b ? null : b)); return; }
      setBox(b => (b && Math.abs(b.top - n.top) < 1 && Math.abs(b.left - n.left) < 1 && Math.abs(b.height - n.height) < 1 && Math.abs(b.width - n.width) < 1 ? b : n));
    };
    // Room to scroll the last things on a page clear of the card.
    const pad = document.body.style.paddingBottom;
    document.body.style.paddingBottom = `${(cardRef.current?.offsetHeight ?? 220) + 48}px`;
    measure();
    cardRef.current?.focus({ preventScroll: true });
    const t = window.setInterval(measure, 100);
    window.addEventListener('wheel', taken, { passive: true });
    window.addEventListener('touchmove', taken, { passive: true });
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      document.body.style.paddingBottom = pad;
      window.clearInterval(t);
      window.removeEventListener('wheel', taken);
      window.removeEventListener('touchmove', taken);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [step]);

  useEffect(() => {
    if (step == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end();
      else if (e.key === 'ArrowRight' && step < TOUR_STEPS.length - 1) go(step + 1);
      else if (e.key === 'ArrowLeft' && step > 0) go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, end, go]);

  if (step == null) return null;
  const s = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;

  return createPortal(
    <div className="tv-tour-layer" data-theme={theme}>
      {box
        ? <div className="tv-tour-ring" aria-hidden="true" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
        : <div className="tv-tour-scrim" aria-hidden="true" />}
      <div className="tv-tour-block" aria-hidden="true" />
      <aside ref={cardRef} tabIndex={-1} className="tv-tour" role="dialog" aria-modal="true" aria-label="a quick tour">
        <div className="tv-label">{step + 1} of {TOUR_STEPS.length}</div>
        <p className="tv-tour__title">{s.title}</p>
        <p className="tv-tour__text">{s.text}</p>
        <div className="tv-tour__actions">
          <button className="tv-tour__skip" onClick={end}>{last ? 'Close' : 'Skip'}</button>
          <span className="tv-tour__nav">
            {step > 0 && <button className="tv-tour__back" onClick={() => go(step - 1)}>Back</button>}
            {last
              ? <button className="tv-tour__next" onClick={() => { store('done'); window.location.href = '/plan'; }}>Add your first anchor</button>
              : <button className="tv-tour__next" onClick={() => go(step + 1)}>Next</button>}
          </span>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
