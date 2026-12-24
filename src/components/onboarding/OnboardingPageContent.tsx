import React, { useRef, useState } from 'react';
import { Page, Button } from '@/components/tv';
import { SLEEP_CHOICES, hoursBefore } from '@/lib/rhythm';
import { DOSE_PRESETS, newDoseId } from '@/lib/meds';

// First run: three swipeable slides, then three questions. Each question
// changes something the app does; nothing is asked just to be asked.
// The chain (and its keystone) is built next, in Plan.

const SLIDES = [
  {
    title: 'Work back from what’s fixed.',
    prose: 'Tell it one thing that happens whether you’re ready or not: a class, a shift, an appointment, a call. traverse works back from it to a few small steps, and tells you when to start.',
  },
  {
    title: 'One next step, not a list.',
    prose: 'Today shows what to do now and the one time that matters. Free time stays free. Running late? It shows what still works.',
  },
  {
    title: 'Nothing to keep up.',
    prose: 'No streaks, no scores, no tracking. Skip a day and nothing breaks. Three quick questions, then your chain.',
  },
];

const WAKE_CHOICES = ['06:30', '07:30', '08:30', '10:00', '12:00'];
const SWIPE_PX = 50;

export interface Props {
  showIntro?: boolean;
  theme?: 'daylight' | 'lamp';
  density?: 'standard' | 'roomy';
  motion?: boolean;
  /** Where to go when done. */
  next?: string;
}

const hoursLabel = (h: number) => (Number.isInteger(h) ? `${h} hours` : `${Math.floor(h)}½ hours`);

export default function OnboardingPageContent({ showIntro = true, theme, density, motion = true, next = '/plan' }: Props) {
  const [stage, setStage] = useState<'intro' | 'wake' | 'sleep' | 'meds'>(showIntro ? 'intro' : 'wake');
  const [slide, setSlide] = useState(0);
  const [wake, setWake] = useState('08:30');
  const [otherWake, setOtherWake] = useState(false);
  const [hours, setHours] = useState(8);
  const [meds, setMeds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const touchX = useRef<number | null>(null);

  const lastSlide = slide === SLIDES.length - 1;
  const goSlide = (i: number) => {
    if (i >= SLIDES.length) { setStage('wake'); return; }
    setSlide(Math.max(0, i));
  };

  const finish = async (doses: string[]) => {
    setSubmitting(true);
    const rhythm = { wake, hours };
    const chosen = DOSE_PRESETS.filter(p => doses.includes(p.label)).map(p => ({ id: newDoseId(), label: p.label, at: p.at }));
    const post = (url: string, method: string, body: unknown) =>
      fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    // Creates the preferences row and marks onboarding done…
    await post('/api/user/complete-onboarding', 'POST', {
      wake_window_start: wake,
      sleep_window_end: hoursBefore(wake, hours),
    });
    // …then the answers, validated like any Settings change.
    await post('/api/auth/preferences', 'PUT', { rhythm, ...(chosen.length ? { meds: chosen } : {}) });
    window.location.href = next;
  };

  if (stage === 'intro') {
    const s = SLIDES[slide];
    return (
      <Page theme={theme} density={density} motion={motion} nav={false}>
        <header className="tv-head">
          <div className="tv-head__date">traverse · first run</div>
          <div className="tv-head__clock">{slide + 1} / {SLIDES.length}</div>
        </header>
        <section
          className="tv-slide"
          aria-roledescription="slide"
          aria-label={`${slide + 1} of ${SLIDES.length}`}
          onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={e => {
            if (touchX.current == null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (dx < -SWIPE_PX) goSlide(slide + 1);
            else if (dx > SWIPE_PX) goSlide(slide - 1);
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowRight') goSlide(slide + 1);
            if (e.key === 'ArrowLeft') goSlide(slide - 1);
          }}
          tabIndex={0}
        >
          <h1 className="tv-display" style={{ fontSize: 32 }}>{s.title}</h1>
          <p className="tv-prose">{s.prose}</p>
        </section>
        <div className="tv-pager-dots tv-pager-dots--tap" role="tablist" aria-label="slides">
          {SLIDES.map((_, k) => (
            <button key={k} role="tab" aria-selected={k === slide} aria-current={k === slide ? 'true' : 'false'}
              aria-label={`slide ${k + 1}`} onClick={() => setSlide(k)}><span /></button>
          ))}
        </div>
        <div className="tv-actions">
          <Button variant="primary" hint="→" onClick={() => goSlide(slide + 1)}>
            {lastSlide ? 'Three quick questions' : 'Continue'}
          </Button>
          {!lastSlide && (
            <Button variant="ghost" hint="skip" onClick={() => setStage('wake')}>Skip the intro</Button>
          )}
          {lastSlide && (
            <Button variant="ghost" hint="→" onClick={() => { window.location.href = '/clinical'; }}>Why it works</Button>
          )}
        </div>
      </Page>
    );
  }

  const step = stage === 'wake' ? 1 : stage === 'sleep' ? 2 : 3;
  const back = () => setStage(stage === 'meds' ? 'sleep' : stage === 'sleep' ? 'wake' : 'intro');

  return (
    <Page theme={theme} density={density} motion={motion} nav={false}>
      <header className="tv-head">
        <div className="tv-head__date">traverse · before your first plan</div>
        <div className="tv-head__clock">{step} / 3</div>
      </header>

      {stage === 'wake' && (
        <div className="tv-prompt" style={{ borderTop: 'none', paddingTop: 0 }}>
          <h2 className="tv-prompt__title" style={{ fontSize: 26 }}>When do you usually wake up?</h2>
          <p className="tv-prompt__caption">Roughly, on an ordinary day. A plan can still ask for earlier, and you can change this in Settings.</p>
          <div className="tv-actions">
            {WAKE_CHOICES.map(w => (
              <button key={w} className="tv-btn" onClick={() => { setWake(w); setStage('sleep'); }}>
                <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>Around {w}</span>
                <span className="tv-btn__hint">→</span>
              </button>
            ))}
            {!otherWake ? (
              <button className="tv-btn tv-btn--quiet" onClick={() => setOtherWake(true)}>
                <span>Another time</span><span className="tv-btn__hint">pick</span>
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input type="time" aria-label="wake time" className="tv-field__input" value={wake} onChange={e => setWake(e.target.value)} />
                <Button variant="primary" hint="→" onClick={() => setStage('sleep')}>That’s it</Button>
              </div>
            )}
          </div>
        </div>
      )}

      {stage === 'sleep' && (
        <div className="tv-prompt" style={{ borderTop: 'none', paddingTop: 0 }}>
          <h2 className="tv-prompt__title" style={{ fontSize: 26 }}>How much sleep do you need to feel okay?</h2>
          <p className="tv-prompt__caption">Most adults do best on 7 or more hours. Not sure? 8 is a good start. Today uses it to suggest a bedtime, never to score you.</p>
          <div className="tv-actions">
            {SLEEP_CHOICES.map(h => (
              <button key={h} className="tv-btn" onClick={() => { setHours(h); setStage('meds'); }}>
                <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{hoursLabel(h)}</span>
                <span className="tv-btn__hint">asleep around {hoursBefore(wake, h)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {stage === 'meds' && (
        <div className="tv-prompt" style={{ borderTop: 'none', paddingTop: 0 }}>
          <h2 className="tv-prompt__title" style={{ fontSize: 26 }}>Do you take any meds?</h2>
          <p className="tv-prompt__caption">If you do, pick when. Today mentions them around then. Only you see it, and nothing is counted. Exact times can be changed in Settings.</p>
          <div className="tv-actions" role="group" aria-label="when you take meds">
            {DOSE_PRESETS.map(p => {
              const on = meds.includes(p.label);
              return (
                <button key={p.label} className={`tv-btn${on ? ' tv-btn--primary' : ''}`} aria-pressed={on}
                  onClick={() => setMeds(m => (on ? m.filter(x => x !== p.label) : [...m, p.label]))}>
                  <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{p.label[0].toUpperCase() + p.label.slice(1)}</span>
                  <span className="tv-btn__hint">{on ? '✓' : `around ${p.at}`}</span>
                </button>
              );
            })}
          </div>
          <div className="tv-actions">
            {meds.length > 0 ? (
              <Button variant="primary" hint="→ your chain" onClick={() => finish(meds)} disabled={submitting}>Done</Button>
            ) : (
              <Button variant="primary" hint="→ your chain" onClick={() => finish([])} disabled={submitting}>No meds</Button>
            )}
          </div>
        </div>
      )}

      <button className="tv-btn tv-btn--ghost" onClick={back}>
        <span>← back</span>
      </button>
    </Page>
  );
}
