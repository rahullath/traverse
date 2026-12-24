import React, { useState, useEffect } from 'react';
import { ChainEditor } from './ChainEditor';
import { Page, Button, Card, TimingStrip, ErrorFallback, Seg, HelpQuiet } from '@/components/tv';
import { suggestAnchorType, defaultLateOk, LATE_OK_CHOICES } from '@/lib/anchors/suggest-type';
import type { AnchorType } from '@/lib/anchors/types';
import { ErrorBoundary } from '@/components/daily-plan/ErrorBoundary';
import type { Register } from '@/lib/copy/voice';
import { formatTime, type TimeFormat } from '@/lib/copy/time';
import { deriveBlockState, blockEnv, isKeystoneBlock } from '@/lib/daily-plan/block-render';
import type { DailyPlan, EnergyState, TimeBlock } from '@/types/daily-plan';
import { MARGIN_BY_ENERGY } from '@/lib/chains/margin';
import { CHAIN_FRESH_MINUTES } from '@/lib/now';

type Anchorless = 'choice' | 'suggest' | 'refuse';

export interface Props {
  voice: Register;
  theme?: 'daylight' | 'lamp';
  density?: 'standard' | 'roomy';
  motion?: boolean;
  timeFormat?: TimeFormat;
  anchorless: Anchorless;
  /** HH:MM from onboarding (`wake_window_start`), if set. */
  wakeDefault?: string;
  /** HH:MM from onboarding (`sleep_window_end`), if set. */
  sleepDefault?: string;
}

interface CalendarEventOption {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
}

interface TravelProfile {
  id: string;
  label: string;
  travel_minutes: number;
  departure_slots: string[];
  strict_by_default: boolean;
}

interface AnchorChoice {
  title: string;
  startISO: string;
  endISO: string;
  type: AnchorType;
}

const ANCHOR_TYPES: { value: AnchorType; label: string }[] = [
  { value: 'class', label: 'Class' },
  { value: 'seminar', label: 'Seminar' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'appointment', label: 'Appt' },
  { value: 'other', label: 'Other' },
];

const DURATIONS = [30, 60, 90, 120, 180];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

interface TravelChoice {
  label: string;
  totalMinutes: number;
  maxLateMinutes: number;
  departureSlots: string[];
  sameLocation: boolean;
}

function calculateDefaultWakeTime(preferred?: string): string {
  const now = new Date();
  if (now.getHours() < 12) return preferred && HHMM.test(preferred) ? preferred : '07:00';
  const roundedMinute = Math.floor(now.getMinutes() / 15) * 15;
  return `${String(now.getHours()).padStart(2, '0')}:${String(roundedMinute).padStart(2, '0')}`;
}

type PlanDay = 'today' | 'tomorrow';

/** Local midnight of the chosen day. */
function dayStart(day: PlanDay): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (day === 'tomorrow') d.setDate(d.getDate() + 1);
  return d;
}

function dayAt(day: PlanDay, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = dayStart(day);
  d.setHours(h, m, 0, 0);
  return d;
}

/** The chosen day as YYYY-MM-DD in the user's own timezone. */
function dayParam(day: PlanDay): string {
  const d = dayStart(day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Evenings plan tomorrow by default; mornings and afternoons plan today. */
function defaultDay(): PlanDay {
  return new Date().getHours() >= 17 ? 'tomorrow' : 'today';
}

interface PlannedAnchor extends AnchorChoice {
  key: string;
  travel: TravelChoice | null;
  /** Minutes late that's still fine. Guessed from the type until the user picks. */
  lateOk: number;
  lateSet?: boolean;
}

const lateLabel = (m: number) => (m === 0 ? 'be on time' : `${m} min late is ok`);

/**
 * Type and lateness, pre-filled, on the anchor's own row. Nothing to do
 * unless the guess is wrong.
 */
function AnchorDetails({ a, onType, onLate }: { a: PlannedAnchor; onType: (t: AnchorType) => void; onLate: (m: number) => void }) {
  const small: React.CSSProperties = { ...fieldStyle, padding: '2px 4px', fontSize: 12, color: 'var(--ink-soft, var(--ink))' };
  return (
    <span className="tv-plan-anchors__meta">
      <select aria-label={`${a.title}: what kind`} value={a.type} onChange={e => onType(e.target.value as AnchorType)} style={small}>
        {ANCHOR_TYPES.map(t => <option key={t.value} value={t.value}>{t.value === 'appointment' ? 'appointment' : t.label.toLowerCase()}</option>)}
      </select>
      <select aria-label={`${a.title}: how late is ok`} value={a.lateOk} onChange={e => onLate(Number(e.target.value))} style={small}>
        {LATE_OK_CHOICES.map(m => <option key={m} value={m}>{lateLabel(m)}</option>)}
      </select>
    </span>
  );
}

let anchorSeq = 0;
const anchorKey = () => `a${Date.now().toString(36)}${(anchorSeq++).toString(36)}`;

const fieldStyle: React.CSSProperties = { border: '1px solid var(--rule-strong)', padding: '6px 8px', background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--mono)', fontSize: 13 };

// ─── Main ───────────────────────────────────────────────────────────────────

export default function PlanPage(props: Props) {
  return (
    <ErrorBoundary
      fallback={(_error, reset) => (
        <Page theme={props.theme} density={props.density} motion={props.motion} active="plan">
          <ErrorFallback
            message="Building the chain hit an error while rendering. Nothing you've saved was lost."
            onRetry={reset}
            retryLabel="Try again"
            onSecondary={() => { window.location.href = '/today'; }}
            secondaryLabel="Back to today"
          />
        </Page>
      )}
    >
      <PlanPageContent {...props} />
    </ErrorBoundary>
  );
}

function PlanPageContent({ voice, theme, density, motion = true, timeFormat = 'clock', anchorless, wakeDefault, sleepDefault }: Props) {
  const [mode, setMode] = useState<'wizard' | 'empty'>('wizard');
  const [step, setStep] = useState(0);
  const [day, setDay] = useState<PlanDay>(defaultDay);
  const [anchors, setAnchors] = useState<PlannedAnchor[]>([]);
  const [travelIdx, setTravelIdx] = useState(0);
  // Changing one anchor's travel from the result: go straight back to it.
  const [editingTravel, setEditingTravel] = useState(false);
  const [energy, setEnergy] = useState<EnergyState | null>(null);

  const [events, setEvents] = useState<CalendarEventOption[]>([]);
  const [profiles, setProfiles] = useState<TravelProfile[]>([]);

  const [customTitle, setCustomTitle] = useState('');
  const [customTime, setCustomTime] = useState(() => (defaultDay() === 'tomorrow' ? '10:00' : minutesFromNow(120)));
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [customDuration, setCustomDuration] = useState(60);

  const [wake, setWake] = useState(() => (defaultDay() === 'tomorrow'
    ? (wakeDefault && HHMM.test(wakeDefault) ? wakeDefault : '07:00')
    : calculateDefaultWakeTime(wakeDefault)));
  const [sleep, setSleep] = useState(() => (sleepDefault && HHMM.test(sleepDefault) ? sleepDefault : '23:00'));

  const [addingProfile, setAddingProfile] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftMinutes, setDraftMinutes] = useState(20);

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [plan, setPlan] = useState<DailyPlan | null>(null);

  const dayLabel = day === 'today' ? 'today' : 'tomorrow';

  // Calendar events for the chosen day that are still ahead.
  useEffect(() => {
    const start = dayStart(day);
    const end = new Date(start); end.setHours(23, 59, 59, 999);
    let live = true;
    const loadEvents = () =>
      fetch(`/api/calendar/events?start_date=${start.toISOString()}&end_date=${end.toISOString()}`)
        .then(r => r.ok ? r.json() : { events: [] })
        .then(d => {
          if (!live) return;
          const now = Date.now();
          setEvents(((d.events ?? []) as CalendarEventOption[]).filter(ev => +new Date(ev.start_time) > now));
        })
        .catch(() => {});
    loadEvents();
    return () => { live = false; };
  }, [day]);

  useEffect(() => {
    // Pull fresh events from linked calendars once, in the background.
    fetch('/api/calendar/sync', { method: 'POST' }).catch(() => {});
    fetch('/api/location-travel-profiles')
      .then(r => r.ok ? r.json() : { profiles: [] })
      .then(d => setProfiles(d.profiles ?? []))
      .catch(() => {});
  }, []);

  const pickDay = (d: PlanDay) => {
    if (d === day) return;
    setDay(d);
    // Anchors belong to a day: switching days starts the list over.
    setAnchors([]);
    setAnchorError(null);
    setPlan(null);
    if (d === 'tomorrow') {
      setCustomTime('10:00');
      setWake(w => (wakeDefault && HHMM.test(wakeDefault) ? wakeDefault : w < '05:00' || w > '11:00' ? '07:00' : w));
    } else {
      setCustomTime(minutesFromNow(120));
      setWake(calculateDefaultWakeTime(wakeDefault));
    }
  };

  const addAnchor = (a: AnchorChoice) => {
    setAnchors(list => {
      if (list.some(x => x.title === a.title && x.startISO === a.startISO)) return list;
      return [...list, { ...a, key: anchorKey(), travel: null, lateOk: defaultLateOk(a.type) }].sort((x, y) => +new Date(x.startISO) - +new Date(y.startISO));
    });
    setPlan(null);
  };
  const removeAnchor = (key: string) => { setAnchors(list => list.filter(x => x.key !== key)); setPlan(null); };
  // Changing the type moves the lateness guess with it, unless the user set it.
  const setAnchorType = (key: string, t: AnchorType) => {
    setAnchors(list => list.map(a => (a.key === key ? { ...a, type: t, lateOk: a.lateSet ? a.lateOk : defaultLateOk(t) } : a)));
    setPlan(null);
  };
  const setLateOk = (key: string, m: number) => {
    setAnchors(list => list.map(a => (a.key === key ? { ...a, lateOk: m, lateSet: true } : a)));
    setPlan(null);
  };

  const addCustom = () => {
    if (!customTitle.trim()) { setAnchorError('Give it a name first. Anything works.'); return; }
    const start = dayAt(day, customTime);
    if (start.getTime() <= Date.now()) {
      setAnchorError("That time has passed today. Pick a later time, or plan tomorrow.");
      return;
    }
    setAnchorError(null);
    const end = new Date(start.getTime() + customDuration * 60000);
    addAnchor({ title: customTitle.trim(), startISO: start.toISOString(), endISO: end.toISOString(), type: suggestAnchorType(customTitle) });
    setCustomTitle('');
  };

  const next = () => setStep(s => Math.min(s + 1, 3));
  const back = () => {
    if (step === 2 && travelIdx > 0) { setTravelIdx(i => i - 1); return; }
    if (step === 3 && anchors.length > 0) { setTravelIdx(anchors.length - 1); setStep(2); return; }
    if (step === 3 && anchors.length === 0) { setStep(0); return; }
    setStep(s => Math.max(s - 1, 0));
  };

  /** Travel is asked once per anchor; after the last one, build. */
  const chooseTravel = (t: TravelChoice) => {
    setAnchors(list => list.map((a, i) => (i === travelIdx ? { ...a, travel: t } : a)));
    setPlan(null);
    if (editingTravel) { setEditingTravel(false); setStep(3); return; }
    if (travelIdx < anchors.length - 1) setTravelIdx(i => i + 1);
    else next();
  };

  const addProfile = async () => {
    if (!draftLabel.trim()) return;
    const res = await fetch('/api/location-travel-profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: draftLabel.trim(), travel_minutes: draftMinutes }),
    }).catch(() => null);
    setDraftLabel(''); setDraftMinutes(20); setAddingProfile(false);
    if (res?.ok) {
      const { profile } = await res.json();
      setProfiles(p => [...p, profile]);
      chooseTravel({
        label: profile.label,
        totalMinutes: profile.travel_minutes,
        maxLateMinutes: profile.strict_by_default ? 0 : 5,
        departureSlots: profile.departure_slots ?? [],
        sameLocation: false,
      });
    }
  };

  const generate = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const wakeTime = dayAt(day, HHMM.test(wake) ? wake : '07:00');
      let sleepTime = dayAt(day, HHMM.test(sleep) ? sleep : '23:00');
      if (sleepTime <= wakeTime) sleepTime = new Date(sleepTime.getTime() + 24 * 60 * 60000);

      const energyState: EnergyState = energy ?? 'medium';

      const manualAnchors = anchors.map(a => ({
        title: a.title,
        start_time: a.startISO,
        end_time: a.endISO,
        // "Same location" means no travel: don't save it as a travel profile.
        location: a.travel?.sameLocation ? null : a.travel?.label ?? null,
        location_label: a.travel?.sameLocation ? null : a.travel?.label ?? null,
        max_late_minutes: a.lateOk,
        location_travel_minutes: a.travel?.sameLocation ? 0 : (a.travel?.totalMinutes ?? 0),
        departure_slots: a.travel?.departureSlots ?? [],
        anchor_type: a.type,
        must_attend: true,
        notes: null,
      }));

      const res = await fetch('/api/daily-plan/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: dayParam(day),
          wakeTime: wakeTime.toISOString(),
          sleepTime: sleepTime.toISOString(),
          energyState,
          manualAnchors,
          replaceManualAnchors: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setGenError(errData.details || errData.error || 'Could not build the chain. Try again.');
        setGenerating(false);
        return;
      }
      const data = await res.json();
      setPlan(data.plan ?? null);
    } catch {
      setGenError('Could not build the chain. Try again.');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (step === 3 && !plan && !generating && !genError) generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const daySwitch = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span className="tv-ui-s">planning</span>
      <Seg value={day} options={[{ value: 'today', label: 'today' }, { value: 'tomorrow', label: 'tomorrow' }]} onChange={v => pickDay(v as PlanDay)} />
    </div>
  );

  if (mode === 'empty') {
    return (
      <Page theme={theme} density={density} motion={motion} active="plan">
        <header className="tv-head">
          <div className="tv-head__date">no fixed anchor · {dayLabel}</div>
          <div className="tv-head__clock">{formatTime(new Date(), timeFormat)}</div>
        </header>
        <EmptyContent
          variant={anchorless}
          onPickAnchor={(a) => {
            if (a) { setCustomTitle(a.title); setCustomTime(a.time); }
            setAnchorError(null);
            setMode('wizard');
            setStep(0);
          }}
          onGentleStart={() => {
            // No anchor: the server builds a gentle home "free activation" chain.
            setAnchors([]);
            setEnergy(e => e ?? 'low');
            setPlan(null);
            setGenError(null);
            setMode('wizard');
            setStep(3);
          }}
        />
      </Page>
    );
  }

  const travelFor = anchors[travelIdx];
  const noTravelButton = (online: boolean) => (
    <button
      className={`tv-btn${online ? ' tv-btn--primary' : ''}`}
      onClick={() => chooseTravel({ label: 'No travel', totalMinutes: 0, maxLateMinutes: 0, departureSlots: [], sameLocation: true })}
    >
      <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>At home or online, no travel</span>
      <span className="tv-btn__hint">{online ? 'looks like a call' : 'no trip'}</span>
    </button>
  );

  return (
    <Page theme={theme} density={density} motion={motion} active="plan">
      <header className="tv-head">
        <div className="tv-head__date">build a chain · {dayLabel}</div>
        <div className="tv-head__clock">step {step + 1} of 4</div>
      </header>

      {step === 0 && (
        // Your chain comes first: for someone new it opens on suggestions to
        // tap; once built it's one collapsed line.
        <ChainEditor />
      )}

      {step === 0 && (
        <PlanStep
          label="anchors · what's fixed"
          title={day === 'today' ? 'What is fixed for the rest of today?' : 'What is fixed tomorrow?'}
          caption="A class, a shift, an appointment, a friend coming over. Things that happen whether you act or not. Add as many as the day has."
        >
          <details className="tv-explain">
            <summary>What’s an anchor?</summary>
            <p>Something fixed in time that you have to be ready for: it starts whether you are or not. traverse works back from each one to tell you when to start getting ready and when to leave. Everything else in the day stays free.</p>
          </details>
          {daySwitch}

          {anchors.length > 0 && (
            <ol className="tv-plan-anchors" aria-label={`anchors for ${dayLabel}`} data-tour-target="anchor-details">
              {anchors.map(a => (
                <li key={a.key}>
                  <span className="tv-mono tv-plan-anchors__time">{formatTime(a.startISO, timeFormat)}</span>
                  <span className="tv-plan-anchors__body">
                    <span className="tv-serif tv-plan-anchors__title">{a.title}</span>
                    <AnchorDetails a={a} onType={t => setAnchorType(a.key, t)} onLate={m => setLateOk(a.key, m)} />
                  </span>
                  <button type="button" className="tv-close" aria-label={`remove ${a.title}`} onClick={() => removeAnchor(a.key)}>×</button>
                </li>
              ))}
            </ol>
          )}

          {events.filter(ev => !anchors.some(a => a.title === ev.title && +new Date(a.startISO) === +new Date(ev.start_time))).map(ev => (
            <button key={ev.id} className="tv-btn" onClick={() => {
              addAnchor({ title: ev.title, startISO: ev.start_time, endISO: ev.end_time, type: suggestAnchorType(ev.title) });
            }}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>+ {ev.title} · {formatTime(ev.start_time, timeFormat)}</span>
              <span className="tv-btn__hint">from calendar</span>
            </button>
          ))}

          <div className="tv-card" data-tour-target="add-anchor">
            <div className="tv-label">{anchors.length ? 'add another' : 'type one'}</div>
            <input
              className="tv-ui"
              placeholder="What, e.g. Linguistics lecture"
              aria-label="anchor name"
              value={customTitle}
              onChange={e => setCustomTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addCustom(); }}
              style={{ ...fieldStyle, padding: '10px 12px', fontFamily: 'var(--serif)', fontSize: 15, width: '100%', boxSizing: 'border-box', marginBottom: 8 }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="tv-ui-s">at</span>
              <input type="time" aria-label="anchor time" value={customTime} onChange={e => setCustomTime(e.target.value)} style={fieldStyle} />
              <span className="tv-ui-s">for</span>
              <select aria-label="anchor duration" value={customDuration} onChange={e => setCustomDuration(Number(e.target.value))} style={fieldStyle}>
                {DURATIONS.map(d => <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60}${d % 60 ? '.5' : ''} h`}</option>)}
              </select>
            </div>
            <div className="tv-actions">
              {anchorError && <p className="tv-prose" role="alert" style={{ margin: '8px 0 0', fontSize: 15 }}>{anchorError}</p>}
              <Button hint="+" onClick={addCustom}>Add this anchor</Button>
            </div>
          </div>

          {anchors.length > 0 && (
            <Button variant="primary" hint="→" onClick={() => { setTravelIdx(0); next(); }}>
              {anchors.length === 1 ? 'Continue with this anchor' : `Continue with ${anchors.length} anchors`}
            </Button>
          )}
          <button className="tv-btn tv-btn--quiet" onClick={() => setMode('empty')}>
            <span>Nothing fixed {dayLabel}</span>
            <span className="tv-btn__hint">go to anchor-less</span>
          </button>
        </PlanStep>
      )}

      {step === 1 && (
        <PlanStep
          label="ramp · how much time you need"
          title={day === 'today' ? 'And how is the energy?' : 'How do you expect to feel tomorrow?'}
          caption="This sets the spare time between finishing the chain and leaving, in case things take longer. Nothing else."
        >
          {([
            { k: 'high', label: 'Clear and ready.', meta: `${MARGIN_BY_ENERGY.high} min spare` },
            { k: 'medium', label: 'A bit foggy.', meta: `${MARGIN_BY_ENERGY.medium} min spare` },
            { k: 'low', label: 'Running on empty.', meta: `${MARGIN_BY_ENERGY.low} min spare` },
          ] as const).map(o => (
            <button key={o.k} className="tv-btn" onClick={() => { setEnergy(o.k); next(); }}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{o.label}</span>
              <span className="tv-btn__hint">{o.meta}</span>
            </button>
          ))}
        </PlanStep>
      )}

      {step === 2 && travelFor && (
        <PlanStep
          label={`travel · ${anchors.length > 1 ? `${travelIdx + 1} of ${anchors.length}` : 'reusable location profile'}`}
          title={`How do you get to ${travelFor.title}?`}
          caption={`${formatTime(new Date(travelFor.startISO), timeFormat)}. Pick a saved place, or add one (reusable in Settings → Travel). Calls and things at home need no travel.`}
        >
          {looksOnline(travelFor.title) && noTravelButton(true)}
          {profiles.map(p => (
            <button key={p.id} className="tv-btn" onClick={() => chooseTravel({ label: p.label, totalMinutes: p.travel_minutes, maxLateMinutes: p.strict_by_default ? 0 : 5, departureSlots: p.departure_slots, sameLocation: false })}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{p.label}</span>
              <span className="tv-btn__hint">{p.travel_minutes} min</span>
            </button>
          ))}
          {!looksOnline(travelFor.title) && noTravelButton(false)}
          {!addingProfile ? (
            <button className="tv-btn tv-btn--quiet" onClick={() => setAddingProfile(true)}>
              <span>+ add a location profile</span>
              <span className="tv-btn__hint">label · travel</span>
            </button>
          ) : (
            <div className="tv-card">
              <div className="tv-label">new profile</div>
              <input
                className="tv-ui"
                placeholder="Label, e.g. Home → Library"
                value={draftLabel}
                onChange={e => setDraftLabel(e.target.value)}
                style={{ ...fieldStyle, padding: '10px 12px', fontFamily: 'var(--serif)', fontSize: 15, width: '100%', boxSizing: 'border-box', marginBottom: 8 }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="tv-ui-s">total travel (min)</span>
                <input type="number" value={draftMinutes} onChange={e => setDraftMinutes(Number(e.target.value))} style={{ ...fieldStyle, width: 64 }} />
              </div>
              <div className="tv-actions">
                <Button variant="primary" hint="strict by default" onClick={addProfile}>Save profile</Button>
                <Button variant="ghost" onClick={() => setAddingProfile(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </PlanStep>
      )}

      {step === 3 && (
        <PlanResult
          anchors={anchors}
          day={day}
          wake={wake}
          sleep={sleep}
          onWake={setWake}
          onSleep={setSleep}
          onChangeTravel={i => { setTravelIdx(i); setEditingTravel(true); setStep(2); }}
          plan={plan}
          generating={generating}
          error={genError}
          timeFormat={timeFormat}
          onRetry={generate}
          onOpen={() => { window.location.href = '/today'; }}
          onBack={back}
        />
      )}

      {step > 0 && step < 3 && (
        <button className="tv-btn tv-btn--ghost" onClick={back}>
          <span>← back one step</span>
          <span className="tv-btn__hint" />
        </button>
      )}
    </Page>
  );
}

/**
 * Minutes between the end of the chain and leaving (or the anchor starting):
 * the margin the first chain keeps in case things take longer.
 */
export function spareBeforeLeaving(blocks: TimeBlock[], leave: Date): number {
  const chainEnd = blocks
    .filter(b => b.activityType !== 'travel' && b.metadata?.role?.type !== 'anchor' && +new Date(b.endTime) <= +leave)
    .reduce((latest, b) => Math.max(latest, +new Date(b.endTime)), 0);
  return chainEnd ? Math.max(0, Math.round((+leave - chainEnd) / 60_000)) : 0;
}

/** Calls and video meetings need no travel: offer that first. */
export function looksOnline(title: string): boolean {
  return /\b(teams|zoom|meet|google meet|call|online|webinar|video|phone|skype|facetime|virtual)\b/i.test(title);
}

// ─── Sub-components ─────────────────────────────────────────────────────────

const timeInputStyle = fieldStyle;

function PlanStep({ label, title, caption, children }: {
  label: string; title: string; caption: string; children: React.ReactNode;
}) {
  return (
    <div className="tv-prompt" style={{ borderTop: 'none', paddingTop: 0 }}>
      <div className="tv-label">{label}</div>
      <h2 className="tv-prompt__title" style={{ fontSize: 26 }}>{title}</h2>
      <p className="tv-prompt__caption">{caption}</p>
      <div className="tv-actions">{children}</div>
    </div>
  );
}

export function PlanResult({ anchors, day, wake, sleep, onWake, onSleep, onChangeTravel, plan, generating, error, timeFormat, onRetry, onOpen, onBack }: {
  anchors: PlannedAnchor[];
  onChangeTravel: (index: number) => void;
  day: PlanDay;
  wake: string;
  sleep: string;
  onWake: (v: string) => void;
  onSleep: (v: string) => void;
  plan: DailyPlan | null;
  generating: boolean;
  error: string | null;
  timeFormat: TimeFormat;
  onRetry: () => void;
  onOpen: () => void;
  onBack: () => void;
}) {
  if (generating) {
    return <p className="tv-prose" style={{ fontStyle: 'italic', color: 'var(--ink-mute)' }}>building the chain…</p>;
  }
  if (error) {
    return (
      <div className="tv-error">
        <div className="tv-label">something went wrong</div>
        <p className="tv-prose" style={{ margin: 0 }}>{error}</p>
        <div className="tv-actions">
          <Button variant="primary" hint="retry" onClick={onRetry}>Try again</Button>
          <Button variant="ghost" onClick={onBack}>Change something</Button>
        </div>
      </div>
    );
  }
  // In time order; recovery is free time, not a block (older plans had it).
  const blocks = [...(plan?.timeBlocks ?? [])]
    .filter(b => b.metadata?.role?.type !== 'recovery')
    .sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime) || a.sequenceOrder - b.sequenceOrder);
  const now = new Date();
  const anchorBlock = blocks.find(b => b.metadata?.role?.type === 'anchor');
  const timing = anchorBlock?.metadata?.timing_signals;
  const marginMinutes = timing ? spareBeforeLeaving(blocks, new Date(timing.ready_to_leave_by)) : 0;
  // The chain is for after waking. When it's planned hours after the wake
  // time (an afternoon anchor), clock times like "brush teeth 15:13" are
  // absurd: show it as one block that runs once you're up, done by a time.
  const wakeAt = HHMM.test(wake) ? dayAt(day, wake) : null;
  const personal = blocks.filter(b => blockEnv(b) === 'your chain');
  const whenUp = !!wakeAt && personal.length > 0 &&
    (+new Date(personal[0].startTime) - +wakeAt) / 60_000 >= CHAIN_FRESH_MINUTES;
  const chainEnd = personal.length ? new Date(personal[personal.length - 1].endTime) : null;
  const chainMinutes = personal.reduce((t, b) => t + Math.round((+new Date(b.endTime) - +new Date(b.startTime)) / 60_000), 0);

  return (
    <div className="tv-prompt" style={{ borderTop: 'none', paddingTop: 0 }}>
      <div className="tv-label">chain · written down</div>
      <h2 className="tv-prompt__title" style={{ fontSize: 26 }}>
        Here is {day === 'today' ? 'your' : "tomorrow's"} {anchors.length ? 'chain' : 'day'}. <em style={{ fontStyle: 'italic', color: 'var(--ink-soft)' }}>Copy it down if you like.</em>
      </h2>

      {timing && (
        <TimingStrip
          startBy={formatTime(whenUp && chainEnd ? chainEnd : timing.suggested_start_by, timeFormat)}
          startLabel={whenUp ? 'chain done by' : undefined}
          leaveBy={timing.travel_duration_minutes > 0 ? formatTime(timing.ready_to_leave_by, timeFormat) : null}
          anchorAt={formatTime(timing.anchor_at, timeFormat)}
          note={[
            timing.travel_duration_minutes > 0 ? `${timing.travel_duration_minutes} min travel` : 'no travel',
            whenUp ? 'chain any time after you’re up' : null,
            marginMinutes > 0 ? `${marginMinutes} min spare before ${timing.travel_duration_minutes > 0 ? 'leaving' : 'it starts'}, in case things take longer` : null,
          ].filter(Boolean).join(' · ')}
        />
      )}

      {anchors.length > 0 && (
        <section className="tv-plan-anchors" aria-label="travel per anchor" style={{ marginBottom: 8 }}>
          {anchors.map((a, i) => (
            <div key={a.key} className="tv-setting">
              <div className="tv-setting__label">
                <span className="tv-setting__name">{a.title}</span>
                <span className="tv-setting__hint">
                  {formatTime(new Date(a.startISO), timeFormat)} · {a.travel && !a.travel.sameLocation ? `${a.travel.label} · ${a.travel.totalMinutes} min` : 'no travel'}
                </span>
              </div>
              <button className="tv-close" aria-label={`change travel for ${a.title}`} onClick={() => onChangeTravel(i)}>change</button>
            </div>
          ))}
        </section>
      )}

      <section style={{ display: 'flex', flexDirection: 'column' }}>
        {blocks.map(b => {
          if (whenUp && blockEnv(b) === 'your chain') {
            if (b !== personal[0]) return null;
            return (
              <article key="chain-when-up" className={`tv-block tv-block--${deriveBlockState(b, now)}`} aria-label="your chain, once you're up">
                <div className="tv-block__time">{formatTime(wakeAt!, timeFormat)}</div>
                <div className="tv-block__gutter">·</div>
                <div className="tv-block__body">
                  <div className="tv-block__name">Your chain, once you’re up</div>
                  <div className="tv-block__meta">
                    {personal.length} steps · ~{chainMinutes} min · done by {formatTime(chainEnd!, timeFormat)}
                  </div>
                  <div className="tv-ui-s" style={{ marginTop: 4 }}>{personal.map(p => p.activityName).join(' · ')}</div>
                </div>
              </article>
            );
          }
          const bState = deriveBlockState(b, now);
          const isAnchor = b.metadata?.role?.type === 'anchor';
          const isKeystone = isKeystoneBlock(b);
          const isGate = b.metadata?.role?.type === 'exit-gate';
          return (
            <article key={b.id} className={`tv-block tv-block--${bState} ${isKeystone ? 'tv-block--keystone' : ''}`}>
              <div className="tv-block__time">{formatTime(b.startTime, timeFormat)}</div>
              <div className="tv-block__gutter">{isAnchor ? '◇' : isGate ? '⊓' : isKeystone ? '·' : ' '}</div>
              <div className="tv-block__body">
                <div className="tv-block__name" style={isAnchor ? { fontStyle: 'italic' } : undefined}>{b.activityName}</div>
                <div className="tv-block__meta">{blockEnv(b)}{isKeystone ? '  ·  keystone' : ''}{isGate ? '  ·  exit gate' : ''}</div>
              </div>
            </article>
          );
        })}
      </section>

      <Card variant="quote">
        <div className="tv-label">implementation intention</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          <em>When the first step happens, the rest follows from that one if-then.</em>
        </p>
      </Card>

      <details className="tv-card">
        <summary className="tv-label" style={{ cursor: 'pointer' }}>adjust · day bounds</summary>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <span className="tv-ui-s">woke</span>
          <input type="time" aria-label="wake time" value={wake} onChange={e => onWake(e.target.value)} style={timeInputStyle} />
          <span className="tv-ui-s">sleep</span>
          <input type="time" aria-label="sleep time" value={sleep} onChange={e => onSleep(e.target.value)} style={timeInputStyle} />
        </div>
        <div className="tv-actions">
          <Button hint="rebuild" onClick={onRetry}>Rebuild the chain</Button>
        </div>
      </details>

      <div className="tv-actions">
        {day === 'today'
          ? <Button variant="primary" hint="→ live" onClick={onOpen}>Open this in Today</Button>
          : <Button variant="primary" hint="ready" onClick={onOpen}>Done. It'll be on Today tomorrow</Button>}
        <Button hint="back" onClick={onBack}>Change something</Button>
      </div>

      <p className="tv-foot-note">
        Screenshot this. The app does not need to remember it for you, and won't unless you sign in.
      </p>
    </div>
  );
}

export interface SoftAnchor {
  title: string;
  /** HH:MM, today */
  time: string;
}

/** Next HH:MM at least `minAhead` minutes from now, rounded up to 15 min. */
function minutesFromNow(minAhead: number): string {
  const d = new Date(Date.now() + minAhead * 60000);
  const m = Math.ceil(d.getMinutes() / 15) * 15;
  d.setMinutes(m, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** First of the given HH:MM slots still ≥ minAhead minutes away, else now + fallback. */
function nextSlot(slots: string[], minAhead: number, fallbackAhead: number): string {
  const limit = Date.now() + minAhead * 60000;
  const hit = slots.find(t => dayAt('today', t).getTime() >= limit);
  return hit ?? minutesFromNow(fallbackAhead);
}

const ZEITGEBERS: { label: string; meta: string; anchor: () => SoftAnchor }[] = [
  { label: 'Sunlight on your face.', meta: 'environmental · ~5 min', anchor: () => ({ title: 'Step outside into daylight', time: minutesFromNow(30) }) },
  { label: 'The next time you eat.', meta: 'bodily · next meal', anchor: () => ({ title: 'Eat something', time: nextSlot(['08:30', '13:00', '19:00'], 45, 60) }) },
  { label: 'The first message you reply to.', meta: 'social · cue', anchor: () => ({ title: 'Reply to one message', time: minutesFromNow(30) }) },
  { label: 'Someone else is around.', meta: 'social · ambient', anchor: () => ({ title: 'Be in the same room as someone', time: minutesFromNow(60) }) },
  { label: 'Feeding a pet, if you have one.', meta: 'bodily · routine', anchor: () => ({ title: 'Feed the pet', time: nextSlot(['08:00', '18:00'], 30, 60) }) },
  { label: 'Sunset.', meta: 'environmental · soft close', anchor: () => ({ title: 'Watch the light go', time: nextSlot(['18:30'], 30, 90) }) },
];

export function EmptyContent({ variant, onPickAnchor, onGentleStart }: {
  variant: Anchorless;
  onPickAnchor: (a: SoftAnchor | null) => void;
  onGentleStart: () => void;
}) {
  const [view, setView] = useState<Anchorless>(variant);
  if (view === 'refuse') return <EmptyRefuse onSuggest={() => setView('suggest')} onGentleStart={onGentleStart} />;
  if (view === 'choice') return <EmptyChoice onSuggest={() => setView('suggest')} onRest={() => setView('refuse')} />;
  return <EmptySuggest onPickAnchor={onPickAnchor} onGentleStart={onGentleStart} />;
}

function EmptySuggest({ onPickAnchor, onGentleStart }: { onPickAnchor: (a: SoftAnchor | null) => void; onGentleStart: () => void }) {
  return (
    <>
      <div className="tv-label">social zeitgebers · pick one to build from</div>
      <h1 className="tv-display">
        Nothing is fixed today. <em>What's the next thing that happens whether you act or not?</em>
      </h1>
      <p className="tv-prose">
        Time-blind brains are weaker at clock-time and stronger at events. Pick one. You can adjust the time on the next screen, and the chain is built backward from it.
      </p>
      <div className="tv-actions">
        {ZEITGEBERS.map(z => (
          <button key={z.label} className="tv-btn" onClick={() => onPickAnchor(z.anchor())}>
            <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{z.label}</span>
            <span className="tv-btn__hint">{z.meta}</span>
          </button>
        ))}
        <button className="tv-btn tv-btn--quiet" onClick={() => onPickAnchor(null)}>
          <span>Something else, I'll type it</span>
          <span className="tv-btn__hint">custom</span>
        </button>
        <button className="tv-btn tv-btn--quiet" onClick={onGentleStart}>
          <span>No anchor at all, just a gentle start</span>
          <span className="tv-btn__hint">home chain</span>
        </button>
      </div>
    </>
  );
}

function EmptyRefuse({ onSuggest, onGentleStart }: { onSuggest: () => void; onGentleStart: () => void }) {
  return (
    <>
      <div className="tv-label">no plan</div>
      <h1 className="tv-display">Rest is also valid.</h1>
      <p className="tv-prose">
        Behavioural activation, the clinical evidence base behind every chain in this app, doesn't require a productive day. It requires <strong>one small concrete action</strong> aligned with what you care about. Today, that's allowed to be tiny.
      </p>
      <Card>
        <div className="tv-label">smallest possible</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          <em>Shower. Open a window. Step outside for two minutes. Reply to one message.</em>
        </p>
        <p className="tv-prose" style={{ margin: 0, fontSize: 15 }}>Pick one of these or none at all. Then close the app.</p>
      </Card>
      <div className="tv-actions">
        <Button variant="primary" hint="enough" onClick={() => { window.location.href = '/today'; }}>Close the app</Button>
        <Button hint="home chain" onClick={onGentleStart}>A gentle start, no anchor</Button>
        <Button variant="quiet" hint="switch" onClick={onSuggest}>Show me a zeitgeber instead</Button>
      </div>
      <HelpQuiet />
      <p className="tv-foot-note">The app stores nothing about this. There is no streak to break.</p>
    </>
  );
}

function EmptyChoice({ onSuggest, onRest }: { onSuggest: () => void; onRest: () => void }) {
  return (
    <>
      <div className="tv-label">no fixed anchor</div>
      <h1 className="tv-display">Two ways today can go.</h1>
      <p className="tv-prose">You don't have to plan to be having a day. Pick whichever sounds more possible right now.</p>
      <Card style={{ marginTop: 4 }}>
        <div className="tv-label">option · one</div>
        <p className="tv-serif" style={{ fontSize: 20, margin: 0, lineHeight: 1.25 }}>
          Find a soft anchor (a meal, the sunset, a friend) and build a small chain backward from it.
        </p>
        <Button variant="primary" onClick={onSuggest}>Find an anchor</Button>
      </Card>
      <Card style={{ marginTop: 4 }}>
        <div className="tv-label">option · two</div>
        <p className="tv-serif" style={{ fontSize: 20, margin: 0, lineHeight: 1.25 }}>
          Today is a rest day on purpose. One small act, then close the app.
        </p>
        <Button onClick={onRest}>Rest day</Button>
      </Card>
      <p className="tv-foot-note">Either is a complete day. Neither is failure.</p>
    </>
  );
}
