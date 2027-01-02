// Today, driven by the now engine: one card for what's next, a chooser for
// what to skip, one thing at a time when there's room, "can't get going",
// and the week's intentions.
// Built on the tv/ primitives and classes — no new visual language.

import React, { useMemo, useState } from 'react';
import type { Dose } from '@/lib/meds';
import type { AnchorView, Intention, LateView, NotForMe, NowResult, ResetAnswer, StepView, StoredIntention, Suggestion } from '@/lib/now';
import { CHOICES_BEFORE_SMALLER, fmtDuration, UNSTICK_STEPS, inputFromTimeBlocks, fmtHours, type Tonight, type WakeTarget } from '@/lib/now';
import type { DayKind } from '@/lib/anchors/usual-week';
import type { TimeBlock } from '@/types/daily-plan';
import { formatTime, type TimeFormat } from '@/lib/copy/time';
import { Seg, HelpQuiet, TherapyQuiet } from '@/components/tv';

// ─── Step rows ────────────────────────────────────────────────────────────────

const smallSaves = (s: StepView) => (s.small ? s.minutes - s.small.minutes : 0);

function StepRow({ step, onDone, onSkip, onSmall }: { step: StepView; onDone: () => void; onSkip: () => void; onSmall?: () => void }) {
  return (
    <article className={['tv-block', step.tier === 'keystone' ? 'tv-block--keystone' : ''].filter(Boolean).join(' ')}>
      <div className="tv-block__time">{step.minutes}m</div>
      <div className="tv-block__gutter" />
      <div className="tv-block__body">
        <div className="tv-block__name">{step.name}</div>
        <div className="tv-block__meta">
          {step.shrunk ? 'small version · still counts' : step.gate ? 'before you go' : step.tier === 'keystone' ? 'keystone' : step.tier === 'optional' ? 'if there’s time' : 'chain'}
        </div>
        {step.why && !step.shrunk && <div className="tv-ui-s tv-now-small">{step.why}</div>}
      </div>
      <div className="tv-now-rowactions">
        <button className="tv-close" onClick={onDone}>done</button>
        {step.small && onSmall && (
          <button className="tv-close" onClick={onSmall} aria-label={`smaller: ${step.small.name}`} title={step.small.name}>smaller</button>
        )}
        {!step.gate && <button className="tv-close" onClick={onSkip}>skip</button>}
      </div>
    </article>
  );
}

// ─── Meds ─────────────────────────────────────────────────────────────────────
//
// A dose around its time, in the user's own words. "Taken" rests on the device
// for the day; nothing is counted.

/** One line about weather that changes how you leave. Nothing when it's fine. */
export function WeatherNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <section className="tv-card" aria-label="weather">
      <div className="tv-label">weather</div>
      <p className="tv-prose" style={{ margin: '4px 0 0' }}>{text}</p>
    </section>
  );
}

export function MedsNote({ doses, onTaken }: { doses: Dose[]; onTaken: (id: string) => void }) {
  if (!doses.length) return null;
  return (
    <section className="tv-card" aria-label="meds">
      <div className="tv-label">meds</div>
      {doses.map(d => (
        <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 }}>
          <p className="tv-prose" style={{ margin: 0 }}>Your meds, {d.label}.</p>
          <button className="tv-btn tv-btn--quiet" style={{ flex: '0 0 auto' }} onClick={() => onTaken(d.id)}>
            <span>Taken</span><span className="tv-btn__hint">✓</span>
          </button>
        </div>
      ))}
    </section>
  );
}

// ─── Going late ───────────────────────────────────────────────────────────────
//
// On time isn't possible, or it started and you're not there. What helps
// depends on what it is: an appointment would rather be told, a class still
// counts late, a call can be joined quietly. Never a verdict.

export function lateAdvice(late: LateView): string {
  if (late.withinGrace && late.minutesLate > 0) {
    return `That’s within the ${late.maxLateMinutes} min you said is fine for this. Go as you are.`;
  }
  switch (late.kind) {
    case 'appointment':
      return 'Message or call them now. Most places would rather move it than lose the slot, and some charge for missed ones.';
    case 'class':
    case 'seminar':
    case 'workshop':
      return late.minutesLeft >= 20
        ? `Going late still counts: about ${late.minutesLeft} min of it left when you’d get there.`
        : 'Ask someone for the notes, or see if there’s a recording.';
    default:
      if (late.atHome) {
        return late.minutesLeft >= 10
          ? 'Join late. On a call, you can slip in quietly.'
          : 'It’s nearly over. A quick message is enough if it matters.';
      }
      return late.minutesLeft >= 15
        ? 'Going late is often fine. A quick message saying you’re on your way helps.'
        : 'Let them know you can’t make it today. That’s allowed.';
  }
}

/**
 * A message ready to send, so telling them isn't another thing to compose.
 * Running late if there's still something to go to; otherwise, can't make it.
 */
export function lateMessage(late: Pick<LateView, 'minutesLate' | 'minutesLeft' | 'atHome' | 'kind'>): string {
  if (late.minutesLeft > 0 && !late.atHome) {
    const n = Math.max(5, Math.ceil(late.minutesLate / 5) * 5);
    return `Hi, sorry, I'm running about ${n} minutes late. I'm on my way.`;
  }
  if (late.minutesLeft > 0) return `Hi, sorry, I'm joining a few minutes late.`;
  return late.kind === 'appointment'
    ? `Hi, sorry, I can't make my appointment today. Could we find another time?`
    : `Hi, sorry, I can't make it today.`;
}

function SendMessage({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  if (!open) {
    return <button type="button" className="tv-link-btn" onClick={() => setOpen(true)}>a message you can send</button>;
  }
  return (
    <div className="tv-sendmsg">
      <p className="tv-ui-s" style={{ margin: 0 }}>“{text}”</p>
      <span style={{ display: 'inline-flex', gap: 14 }}>
        {canShare && <button type="button" className="tv-link-btn" onClick={() => navigator.share({ text }).catch(() => {})}>send</button>}
        <button type="button" className="tv-link-btn" onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {})}>
          {copied ? 'copied' : 'copy'}
        </button>
      </span>
    </div>
  );
}

function LateNote({ late, timeFormat, onThere, onAway, onNotGoing }: {
  late: LateView;
  timeFormat: TimeFormat;
  onThere?: (anchorId: string) => void;
  onAway?: (anchorId: string) => void;
  onNotGoing?: (anchorId: string) => void;
}) {
  const t = (d: Date) => formatTime(d, timeFormat);
  return (
    <div className="tv-now-late" role="group" aria-label="going late">
      <p className="tv-prose" style={{ margin: 0 }}>
        {late.minutesLeft > 0
          ? <>Leaving now, you’d get there around <strong>{t(late.arriveAt)}</strong>{late.minutesLate > 0 ? `, ${late.minutesLate} min in` : ''}.</>
          : <>Leaving now, you’d get there after it ends.</>}
      </p>
      <p className="tv-ui-s" style={{ margin: 0 }}>{lateAdvice(late)}</p>
      {((onAway && !late.atHome && late.minutesLeft > 0) || (late.started && onThere)) && (
        <div className="tv-actions">
          {onAway && !late.atHome && late.minutesLeft > 0 && (
            <button className="tv-btn tv-btn--primary" onClick={() => onAway(late.anchorId)}>
              <span>On my way</span><span className="tv-btn__hint">→</span>
            </button>
          )}
          {late.started && onThere && (
            <button className="tv-btn tv-btn--quiet" onClick={() => onThere(late.anchorId)}>
              <span>I’m there</span><span className="tv-btn__hint">✓</span>
            </button>
          )}
        </div>
      )}
      <div className="tv-now-links">
        {!late.withinGrace && <SendMessage text={lateMessage(late)} />}
        {onNotGoing && <button type="button" className="tv-link-btn" onClick={() => onNotGoing(late.anchorId)}>Not going today</button>}
      </div>
    </div>
  );
}

// ─── On the way ───────────────────────────────────────────────────────────────

/** When someone who left at `at` gets there, to the next whole minute like the late note. */
export const arrival = (anchor: AnchorView, at: Date) =>
  new Date(Math.ceil(at.getTime() / 60_000 + anchor.travelMinutes) * 60_000);

/** They've left. Nothing here needs them: where they're going, and when they get there. */
export function OnWayCard({ anchor, at, now, timeFormat, onBack }: {
  anchor: AnchorView;
  at: Date;
  now: Date;
  timeFormat: TimeFormat;
  onBack: () => void;
}) {
  const t = (d: Date) => formatTime(d, timeFormat);
  const arrive = arrival(anchor, at);
  const travelling = now < arrive;
  const lateBy = Math.floor(arrive.getTime() / 60_000) - Math.floor(anchor.start.getTime() / 60_000);
  return (
    <section className="tv-now" aria-label="what now" data-tour-target="now">
      <div className="tv-label">{travelling ? 'on your way' : 'next'} · {anchor.title} · {t(anchor.start)}</div>
      <h1 className="tv-display">{travelling ? <>On your way.</> : <>{anchor.title} at {t(anchor.start)}.</>}</h1>
      <p className="tv-prose" style={{ margin: 0 }}>
        {travelling ? <>You’ll get there around <strong>{t(arrive)}</strong>. Nothing else to do here.</> : <>Nothing else to hold until then.</>}
      </p>
      {travelling && (
        <div className="tv-now-links">
          {lateBy > 0 && (
            <SendMessage text={lateMessage({
              minutesLate: lateBy, atHome: false, kind: undefined,
              minutesLeft: Math.floor((anchor.end.getTime() - arrive.getTime()) / 60_000),
            })} />
          )}
          <button type="button" className="tv-link-btn" onClick={onBack}>not left yet</button>
        </div>
      )}
    </section>
  );
}

// ─── Finishing something first ────────────────────────────────────────────────
//
// Busy with something that never really ends (work on the phone, say): picking
// the end yourself is easier to keep than being told to stop.

function FinishFirst({ room, onPick }: { room: number; onPick: (minutes: number) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return <button type="button" className="tv-link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>finishing something first</button>;
  }
  return (
    <div className="tv-now-inline" role="group" aria-label="finish in">
      <span className="tv-ui-s">done in</span>
      {[10, 20, 30].filter(m => m <= room).map(m => (
        <button key={m} type="button" className="tv-close" onClick={() => onPick(m)}>{m} min</button>
      ))}
    </div>
  );
}

// ─── The card ─────────────────────────────────────────────────────────────────

export function NowCard({
  result,
  timeFormat,
  onDone,
  onSkip,
  onOpenChooser,
  onSmall,
  onChainAnswer,
  onThere,
  onNotGoing,
  wakeAt,
  upAt,
  onUp,
  finish,
  onFinish,
  onAway,
}: {
  /** Left for this anchor. */
  onAway?: (anchorId: string) => void;
  /** Finishing something first: until when, and the step that comes after. */
  finish?: { by: Date; step: string };
  onFinish?: (minutes: number | null) => void;
  result: NowResult;
  timeFormat: TimeFormat;
  onDone: (id: string) => void;
  onSkip: (id: string) => void;
  /** Do the small version of a step today. */
  onSmall?: (id: string) => void;
  /** "You've been up a while": done already, partly, or just got up. */
  onChainAnswer?: (answer: 'done' | 'some' | 'just-up') => void;
  /** It started and the user is there: the leaving steps are done. */
  onThere?: (anchorId: string) => void;
  /** Not going to this anchor today. */
  onNotGoing?: (anchorId: string) => void;
  onOpenChooser: () => void;
  wakeAt?: Date;
  upAt?: Date;
  onUp?: () => void;
}) {
  const t = (d: Date) => formatTime(d, timeFormat);
  const chainLeft = result.prep.length > 0;
  const { anchor, slackMinutes: slack } = result;
  // While we're asking whether the chain is done, its minutes aren't real yet.
  const asking = result.askChain && !!onChainAnswer;
  const shortfall = asking ? null : result.shortfall;
  const keystone = result.prep.find(s => s.tier === 'keystone');

  let label = '';
  let display: React.ReactNode = null;
  let prose: React.ReactNode = null;

  if (result.phase === 'at-anchor' && anchor && result.late) {
    label = `now · ${anchor.title} · started ${t(anchor.start)}`;
    display = <>{anchor.title} started at {t(anchor.start)}.</>;
    prose = <>If you’re there, nothing else to hold. If you’re not, that happens. Here’s what going late looks like.</>;
  } else if (result.phase === 'at-anchor' && anchor) {
    label = 'now';
    display = <>At {anchor.title}.</>;
    prose = <>Until {t(anchor.end)}. Nothing else to hold right now.</>;
  } else if (result.beforeWake && wakeAt) {
    label = `before your wake time · ${t(wakeAt)}`;
    display = <>Not up yet.</>;
    prose = <>Nothing is asked of you before {t(wakeAt)}. If you’re up, say so and the chain is here.</>;
  } else if (asking) {
    if (result.phase === 'toward-anchor' && anchor) {
      label = `${anchor.soft ? 'chosen' : 'next'} · ${anchor.title} · ${t(anchor.start)}`;
      display = anchor.travelMinutes > 0 ? <>Leave by {t(anchor.leaveBy)}.</> : <>{anchor.title} at {t(anchor.start)}.</>;
    } else {
      label = 'open day';
      display = <>Nothing fixed today.</>;
    }
    prose = <>You’ve been up a while. Is the getting-ready part done already?</>;
  } else if (result.phase === 'toward-anchor' && anchor && slack !== null && !chainLeft && slack >= 0) {
    const travel = anchor.travelMinutes > 0;
    label = `${anchor.soft ? 'chosen' : 'next'} · ${anchor.title} · ${t(anchor.start)} · chain done`;
    if (slack > 20) {
      display = <>Chain done. <em>Free</em> for {fmtDuration(slack)}.</>;
      prose = travel
        ? <>Leave by <strong>{t(anchor.leaveBy)}</strong> for {anchor.title}. Until then the time is yours.</>
        : <>{anchor.title} at <strong>{t(anchor.start)}</strong>. Until then the time is yours.</>;
    } else {
      display = travel ? <>Chain done. Leave by {t(anchor.leaveBy)}.</> : <>Chain done. {anchor.title} at {t(anchor.start)}.</>;
      prose = <>{slack === 0 ? 'That’s now.' : `${slack} min from now.`} Nothing else to get ready.</>;
    }
  } else if (result.phase === 'toward-anchor' && anchor && slack !== null) {
    const travel = anchor.travelMinutes > 0;
    label = `${anchor.soft ? 'chosen' : 'next'} · ${anchor.title} · ${t(anchor.start)}`;
    if (shortfall && result.late && !result.late.withinGrace) {
      display = <>{anchor.title} at {t(anchor.start)}.</>;
      // Only when there's something left to cut.
      prose = result.prep.some(s => !s.gate)
        ? <>There isn’t time for all of it. <button className="tv-inline-link" onClick={onOpenChooser}>Shrink or skip what’s left →</button></>
        : null;
    } else if (shortfall) {
      display = travel ? <>Leave by {t(anchor.leaveBy)}.</> : <>{anchor.title} at {t(anchor.start)}.</>;
      prose = (
        <>
          The chain needs <strong>{shortfall.minutesShort} min</strong> more than there is. Time physics, not you.{' '}
          {shortfall.shrinkable.length > 0 && (
            <>Small versions save up to {shortfall.shrinkable.reduce((t, s) => t + smallSaves(s), 0)} min.{' '}</>
          )}
          <button className="tv-inline-link" onClick={onOpenChooser}>
            {shortfall.shrinkable.length > 0 ? 'Choose what to shrink or skip →' : 'Choose what to skip →'}
          </button>
        </>
      );
    } else if (slack > 20 && result.startWith) {
      // Getting ready first. Leading with hours of free time makes it easy to
      // put off until the last minute.
      const { step, started } = result.startWith;
      display = started ? <>Next: {step.name}.</> : <>Start with {step.name}.</>;
      prose = (
        <>
          {fmtDuration(step.minutes)}. Once you’re ready, you’re free until{' '}
          {travel ? <>you leave at <strong>{t(anchor.leaveBy)}</strong></> : <>{anchor.title} at <strong>{t(anchor.start)}</strong></>}.
          {' '}<span className="tv-ui-s">Starting by {t(anchor.startBy)} still works.</span>
        </>
      );
    } else if (slack > 20) {
      display = <><em>Free</em> for {fmtDuration(slack)}.</>;
      prose = (
        <>
          Start the chain by <strong>{t(anchor.startBy)}</strong>
          {travel ? <> to leave by <strong>{t(anchor.leaveBy)}</strong></> : null}. Or start now. It doesn’t have to wait.
          {anchor.spareMinutes > 0 && <> There’s {anchor.spareMinutes} min spare in that.</>}
        </>
      );
    } else if (slack >= 0) {
      display = travel ? <>Leave by {t(anchor.leaveBy)}.</> : <>Start by {t(anchor.startBy)}.</>;
      prose = <>Start the chain by <strong>{t(anchor.startBy)}</strong>, {slack === 0 ? 'that’s now' : `${slack} min from now`}.</>;
    } else if (slack + anchor.spareMinutes >= 0) {
      const last = new Date(anchor.startBy.getTime() + anchor.spareMinutes * 60_000);
      display = <>Start by {t(last)}.</>;
      prose = <>You’re using the spare time, which is what it’s for. Starting by <strong>{t(last)}</strong> still gets you {travel ? 'out' : 'there'} on time.</>;
    } else {
      display = travel ? <>Leave by {t(anchor.leaveBy)}.</> : <>{anchor.title} at {t(anchor.start)}.</>;
      prose = <>A few minutes behind, still fine until <strong>{t(anchor.latestLeave)}</strong>.</>;
    }
  } else if (result.chainDone) {
    label = 'open day · chain done';
    display = <>Chain done.</>;
    prose = result.suggestions.length
      ? <>Nothing’s fixed today. If you want the day to move, here’s one thing.</>
      : <>Nothing’s fixed today, and the day’s nearly done. Winding down counts.</>;
  } else if (result.startWith && !result.suggestions.length) {
    label = 'open day';
    display = keystone ? <>Nothing fixed today. <em>{keystone.name} first?</em></> : <>Nothing fixed today.</>;
    prose = <>No rush. Once you’re ready, the day is yours.</>;
  } else {
    label = 'open day';
    display = keystone ? <>Nothing fixed today. <em>{keystone.name} first?</em></> : <>Nothing fixed today.</>;
    prose = <>Nothing has to happen. If you’d like the day to have a shape, here’s one thing.</>;
  }
  // The user picked their own stopping point: hold to that, then the step.
  const first = result.startWith?.step;
  const canFinish = !!first && !!onFinish && !asking && !shortfall && (result.phase === 'open' || (slack ?? 0) > 20);
  const picked = canFinish && finish?.step === first!.id ? finish.by : null;
  const finishing = !!picked && !!finish && new Date() < picked;
  if (picked && finishing) {
    display = <>Finish up by {t(picked)}.</>;
    prose = <>Then <strong>{first!.name}</strong>, {fmtDuration(first!.minutes)}. traverse can’t reach you in another app, so set an alarm for {t(picked)} if that helps.</>;
  } else if (picked) {
    display = <>Time for {first!.name}.</>;
  }
  // Ready, and it's about time to go (the late note has its own button).
  const lateShown = !!result.late && !asking && (result.late.started || !result.late.withinGrace);
  const canLeave = !!onAway && !asking && !lateShown && result.phase === 'toward-anchor' && !!anchor &&
    anchor.travelMinutes > 0 && !result.prep.some(s => !s.gate) && (slack ?? 0) <= 20;
  if (upAt && !result.beforeWake) label = `${label} · up since ${t(upAt)}`;

  return (
    <section className="tv-now" aria-label="what now" data-tour-target="now">
      <div className="tv-label">{label}</div>
      <h1 className="tv-display">{display}</h1>
      {prose && <p className="tv-prose" style={{ margin: 0 }}>{prose}</p>}
      {onUp && (
        <div className="tv-now-inline">
          <button className="tv-btn tv-btn--quiet tv-inline-btn" onClick={onUp}>
            <span>I’m up</span><span className="tv-btn__hint">{formatTime(new Date(), timeFormat)}</span>
          </button>
        </div>
      )}
      {canFinish && onFinish && (finishing
        ? <button className="tv-link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => onFinish(null)}>ready now</button>
        : !picked && <FinishFirst room={result.phase === 'open' ? 30 : slack ?? 0} onPick={onFinish} />)}
      {lateShown && result.late && (
        <LateNote late={result.late} timeFormat={timeFormat} onThere={onThere} onAway={onAway} onNotGoing={onNotGoing} />
      )}
      {canLeave && (
        <div className="tv-actions">
          <button className="tv-btn tv-btn--quiet" onClick={() => onAway!(anchor!.id)}>
            <span>On my way</span><span className="tv-btn__hint">→</span>
          </button>
        </div>
      )}
      {asking && (
        <div className="tv-now-steps" role="group" aria-label="is the getting-ready part done">
          <p className="tv-ui-s" style={{ margin: '0 0 8px' }}>
            {result.prep.filter(s => !/^(exit gate|ready for)/i.test(s.name) && s.tier !== 'optional').slice(0, 4).map(s => s.name.toLowerCase()).join(', ')}
            {result.prep.length > 4 ? '…' : ''}
          </p>
          <div className="tv-actions">
            <button className="tv-btn tv-btn--primary" onClick={() => onChainAnswer!('done')}>
              <span>Already done</span><span className="tv-btn__hint">✓</span>
            </button>
            <button className="tv-btn tv-btn--quiet" onClick={() => onChainAnswer!('some')}>
              <span>Some of it</span><span className="tv-btn__hint">tick what’s done</span>
            </button>
            <button className="tv-btn tv-btn--quiet" onClick={() => onChainAnswer!('just-up')}>
              <span>I’ve only just got up</span><span className="tv-btn__hint">start it now</span>
            </button>
          </div>
        </div>
      )}
      {!asking && result.next.length > 0 && !result.beforeWake && (
        <div className="tv-now-steps">
          <div className="tv-label" style={{ paddingBottom: 4 }}>next</div>
          {result.next.map(s => (
            <StepRow key={s.id} step={s} onDone={() => onDone(s.id)} onSkip={() => onSkip(s.id)}
              onSmall={onSmall ? () => onSmall(s.id) : undefined} />
          ))}
          {result.prep.length > result.next.length && (
            <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
              then {result.prep.length - result.next.length} more · order is a suggestion, flip what you like
            </p>
          )}
          <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
            <a className="tv-inline-link" href="/plan#chain">edit my chain</a>
          </p>
        </div>
      )}
      {result.later.length > 0 && (
        <div className="tv-now-later">
          <div className="tv-label">later</div>
          {result.later.map(a => (
            <p key={a.id} className="tv-ui" style={{ margin: 0 }}>
              {a.title} · {t(a.start)}
              <span className="tv-ui-s"> · {a.travelMinutes > 0 ? `leave ${t(a.leaveBy)}` : 'no travel'}</span>
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Choose what to skip ──────────────────────────────────────────────────────

export function SkipChooser({
  result,
  timeFormat,
  onSkip,
  onNotGoing,
  onAway,
  onClose,
}: {
  /** Leaving now, as they are. Absent when there's no trip. */
  onAway?: () => void;
  result: NowResult;
  timeFormat: TimeFormat;
  /** Steps to skip, and steps to do the small version of. */
  onSkip: (ids: string[], smallIds?: string[]) => void;
  onNotGoing: () => void;
  onClose: () => void;
}) {
  const shortfall = result.shortfall;
  const shrinkable = shortfall?.shrinkable ?? result.prep.filter(s => smallSaves(s) > 0);
  // Small versions first: they keep the step. Skips are only pre-ticked for
  // whatever the small versions can't cover.
  const [initialSmall, initialSkip] = useMemo(() => {
    const short = shortfall?.minutesShort ?? 0;
    const small = new Set<string>();
    let covered = 0;
    for (const s of [...shrinkable].sort((a, b) => smallSaves(b) - smallSaves(a))) {
      if (covered >= short) break;
      small.add(s.id);
      covered += smallSaves(s);
    }
    const skip = new Set<string>();
    for (const s of shortfall?.suggestedDrops ?? []) {
      if (covered >= short) break;
      if (small.has(s.id)) continue;
      skip.add(s.id);
      covered += s.minutes;
    }
    return [small, skip];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [shrinking, setShrinking] = useState<Set<string>>(initialSmall);
  const [picked, setPicked] = useState<Set<string>>(initialSkip);
  const skipping = result.prep.filter(s => picked.has(s.id)).reduce((t, s) => t + s.minutes, 0);
  const saving = shrinkable.filter(s => shrinking.has(s.id) && !picked.has(s.id)).reduce((t, s) => t + smallSaves(s), 0);
  const short = shortfall?.minutesShort ?? 0;
  const stillShort = Math.max(0, short - skipping - saving);
  const smallIds = [...shrinking].filter(id => !picked.has(id));
  const toggleSmall = (id: string) =>
    setShrinking(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggle = (id: string) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // One row per step. A tap moves it along: its small version first (the
  // step still counts), then skip, then back. Steps without a small version
  // go straight to skip.
  const cycle = (s: StepView) => {
    const small = shrinking.has(s.id) && !picked.has(s.id);
    if (picked.has(s.id)) { toggle(s.id); if (shrinking.has(s.id)) toggleSmall(s.id); return; }
    if (s.small && !small) { toggleSmall(s.id); return; }
    toggle(s.id);
  };
  const Row = ({ s }: { s: StepView }) => {
    const skip = picked.has(s.id);
    const small = !skip && shrinking.has(s.id) && !!s.small;
    return (
      <button
        className={`tv-btn tv-btn--quiet tv-now-pick${skip || small ? ' tv-now-pick--on' : ''}`}
        aria-pressed={skip || small}
        aria-label={`${s.name}: ${skip ? 'skipping' : small ? `small version, ${s.small!.name}` : 'keeping'}`}
        onClick={() => cycle(s)}
      >
        <span>
          <span className="tv-now-pick__box" aria-hidden="true">{skip ? '×' : small ? '↓' : ''}</span>
          {skip ? <s>{s.name}</s> : small ? <>{s.small!.name} <span className="tv-ui-s">instead of {s.name.toLowerCase()}</span></> : s.name}
        </span>
        <span className="tv-btn__hint">
          {skip ? `skip · ${s.minutes}m back` : small ? `${s.small!.minutes}m · saves ${smallSaves(s)}m` : `${s.minutes}m${s.tier === 'keystone' ? ' · keystone' : ''}${s.small ? ' · tap for smaller' : ''}`}
        </span>
      </button>
    );
  };
  const steps = result.prep.filter(s => !s.gate);
  const essentialSkipped = !shortfall && steps.some(s => picked.has(s.id) && s.tier !== 'optional');

  return (
    <div className="tv-prompt" role="dialog" aria-label="choose what to skip">
      <div className="tv-prompt__header">
        <div className="tv-label">
          {shortfall && result.anchor ? `${short} min short · leave by ${formatTime(result.anchor.latestLeave, timeFormat)}` : 'what can go'}
        </div>
        <button className="tv-close" onClick={onClose}>back</button>
      </div>
      <h2 className="tv-prompt__title">{shrinkable.length ? 'What can be smaller, or go, today?' : 'What’s okay to skip today?'}</h2>
      <p className="tv-prompt__caption">
        {shortfall
          ? 'Small versions are picked first, because the step still counts. Tap a step to change it.'
          : 'There’s time for all of it today. Tap a step for its small version, tap again to skip it.'}
      </p>

      <section className="tv-actions">
        {steps.map(s => <Row key={s.id} s={s} />)}
      </section>
      {essentialSkipped && (
        <p className="tv-ui-s" style={{ margin: 0 }}>
          There’s time for these. Skipping is still fine if today needs it; leaving the house stays.
        </p>
      )}

      <p className="tv-ui-s" style={{ margin: 0 }}>
        {saving > 0 ? `saving ${saving} min with small versions · ` : ''}skipping {skipping} min
        {shortfall ? (stillShort > 0 ? ` · still ${stillShort} min short` : ' · that’s enough') : ''}
      </p>

      <div className="tv-actions">
        <button
          className="tv-btn tv-btn--primary"
          disabled={picked.size === 0 && smallIds.length === 0}
          onClick={() => onSkip(result.prep.filter(s => picked.has(s.id)).map(s => s.id), smallIds)}
        >
          <span>
            {picked.size === 0
              ? `Do the small version${smallIds.length === 1 ? '' : 's'}`
              : smallIds.length === 0
                ? `Skip ${picked.size === 1 ? 'this' : 'these'}`
                : `Shrink ${smallIds.length}, skip ${picked.size}`}
          </span>
          <span className="tv-btn__hint">{picked.size + smallIds.length}</span>
        </button>
        {shortfall && (
          <>
            {onAway ? (
              <button className="tv-btn tv-btn--quiet" onClick={onAway}>
                <span>Go as I am</span><span className="tv-btn__hint">on my way</span>
              </button>
            ) : (
              <button className="tv-btn tv-btn--quiet" onClick={onClose}>
                <span>Keep it all, a bit late</span><span className="tv-btn__hint">fine</span>
              </button>
            )}
            <button className="tv-btn tv-btn--quiet" onClick={onNotGoing}>
              <span>Not going today</span><span className="tv-btn__hint">skip anchor</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─── One thing ────────────────────────────────────────────────────────────────
//
// One suggestion at a time, as its first physical step, with "something else"
// to move down the list. A menu is another decision; a stuck person needs one.
// The list doesn't go round: after a few, it offers the smallest bit of the
// first thing (often the one being avoided), or to leave it for an hour.

export function NextThing({
  result,
  chosen,
  stuck,
  canAddDaylight,
  onAddDaylight,
  onDoing,
  onDoneChosen,
  onClearChosen,
  onReset,
  onDoneBasic,
  resting = false,
  onRest,
  onNotForMe,
}: {
  /** Never suggest this one again. */
  onNotForMe?: (s: Suggestion) => void;
  /** "Leave it for now" was tapped within the hour. */
  resting?: boolean;
  /** Keep suggestions away for a while (true), or bring them back. */
  onRest: (rest: boolean) => void;
  /** Answer today's space/body check (asked here when the engine wants it). */
  onReset?: (a: ResetAnswer) => void;
  /** A basic (eat, step outside…) is done: it rests until it's useful again. */
  onDoneBasic?: (id: string) => void;
  result: NowResult;
  chosen: Intention | null;
  stuck: boolean;
  canAddDaylight: boolean;
  onAddDaylight: () => void;
  onDoing: (s: Suggestion) => void;
  onDoneChosen: () => void;
  onClearChosen: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [going, setGoing] = useState<Suggestion | null>(null);
  const [smaller, setSmaller] = useState<Suggestion | null>(null);
  const [tinyGoing, setTinyGoing] = useState<Suggestion | null>(null);
  const over = () => { setSmaller(null); setTinyGoing(null); setIndex(0); };
  const list = result.suggestions;
  const current = list.length ? list[index % list.length] : null;

  if (chosen) {
    return (
      <section className="tv-card tv-card--quote" aria-label="chosen for today">
        <div className="tv-label">today · your pick</div>
        <p className="tv-prose" style={{ margin: 0 }}><strong>{chosen.title}</strong> · {fmtDuration(chosen.minutes)}</p>
        <div className="tv-now-inline">
          <button className="tv-close" onClick={onDoneChosen}>did it</button>
          <button className="tv-close" onClick={onClearChosen}>not today</button>
        </div>
      </section>
    );
  }

  if (going) {
    return (
      <section className="tv-card tv-card--quote" aria-label="going">
        <div className="tv-label">{going.title.toLowerCase()}</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          <strong>{going.firstStep}</strong> Put the phone down. traverse will be here when you’re back.
        </p>
        <div className="tv-now-inline">
          {onDoneBasic && (
            <button className="tv-close" onClick={() => { onDoneBasic(going.id); setGoing(null); setIndex(0); }}>done</button>
          )}
          <button className="tv-close" onClick={() => setGoing(null)}>back</button>
        </div>
      </section>
    );
  }

  if (tinyGoing) {
    return (
      <section className="tv-card tv-card--quote" aria-label="going">
        <div className="tv-label">{tinyGoing.title.toLowerCase()} · just a bit</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          <strong>{tinyGoing.tiny}</strong> That’s the whole thing. Carry on only if it feels easy.
        </p>
        <div className="tv-now-inline">
          <button className="tv-close" onClick={() => { onRest(true); over(); }}>did that bit</button>
          {!tinyGoing.intentionId && onDoneBasic && (
            <button className="tv-close" onClick={() => { onDoneBasic(tinyGoing.id); onRest(true); over(); }}>did all of it</button>
          )}
          <button className="tv-close" onClick={() => setTinyGoing(null)}>back</button>
        </div>
      </section>
    );
  }

  // One question at a time: while Today asks whether getting ready is done,
  // the free time it would offer isn't known yet.
  if (result.askChain && !stuck) return null;
  if (resting && !stuck) {
    if (!current) return null;
    return (
      <p className="tv-ui-s" style={{ margin: 0 }}>
        Nothing to pick right now.{' '}
        <button className="tv-inline-link" onClick={() => onRest(false)}>show me one thing</button>
      </p>
    );
  }
  if (result.askReset && !stuck && onReset) return <ResetCheck onAnswer={onReset} />;

  if (!current) return null;

  if (smaller) {
    return (
      <section className="tv-now-offers" aria-label="one thing">
        <div className="tv-label">{smaller.title.toLowerCase()} · just a bit</div>
        <h2 className="tv-prompt__title" style={{ margin: 0 }}>{smaller.tiny}</h2>
        <p className="tv-prose" style={{ margin: 0 }}>
          When nothing on the list feels right, starting is usually the hard part. Only this bit, then stop if you like.
        </p>
        <div className="tv-actions">
          <button className="tv-btn tv-btn--primary" onClick={() => { setTinyGoing(smaller); if (stuck) onDoing({ ...smaller, intentionId: undefined }); }}>
            <span>Just that bit</span><span className="tv-btn__hint">now</span>
          </button>
          <button className="tv-btn tv-btn--quiet" onClick={() => { onRest(true); over(); }}>
            <span>Leave it for now</span><span className="tv-btn__hint">that’s fine</span>
          </button>
        </div>
      </section>
    );
  }

  const last = index + 1 >= Math.min(CHOICES_BEFORE_SMALLER, list.length);

  return (
    <section className="tv-now-offers" aria-label="one thing">
      <div className="tv-label">
        {stuck ? 'now, one thing' : `one thing · ${fmtDuration(result.roomMinutes)} free`}
        {current.reason ? ` · ${current.reason}` : ''}
      </div>
      <h2 className="tv-prompt__title" style={{ margin: 0 }}>{current.title}</h2>
      <p className="tv-prose" style={{ margin: 0 }}>
        First: <strong>{current.firstStep}</strong> <span className="tv-ui-s">· about {fmtDuration(current.minutes)}</span>
      </p>
      <div className="tv-actions">
        <button
          className="tv-btn tv-btn--primary"
          onClick={() => {
            onDoing(current);
            if (!current.intentionId) setGoing(current);
          }}
        >
          <span>Doing it</span><span className="tv-btn__hint">now</span>
        </button>
        <button className="tv-btn tv-btn--quiet" onClick={() => (last ? setSmaller(list[0]) : setIndex(i => i + 1))}>
          <span>{list.length > 1 ? 'Something else' : 'Too much right now'}</span><span className="tv-btn__hint">{last ? 'smaller' : ''}</span>
        </button>
      </div>
      {!current.intentionId && onDoneBasic && (
        <div className="tv-now-inline">
          <button className="tv-close" onClick={() => { onDoneBasic(current.id); setIndex(0); }}>already did it</button>
          {onNotForMe && <button className="tv-close" onClick={() => onNotForMe(current)}>not for me</button>}
        </div>
      )}
      <p className="tv-ui-s" style={{ margin: 0 }}>
        or nothing. free time is allowed to stay free.
        {canAddDaylight && (
          <>
            {' '}
            <button className="tv-inline-link" onClick={onAddDaylight}>use rough location for daylight</button>
            {' '}(stays on this phone)
          </>
        )}
      </p>
    </section>
  );
}

// ─── Space and body ───────────────────────────────────────────────────────────
//
// Free time, chain out of the way: one quick check in the user's own terms.
// If the room feels fine, it is fine: nothing gets suggested for the sake of
// cleaning. If it feels like a mess, or they feel grimy, the next thing
// offered is the small reset that makes you feel human again.

export function ResetCheck({ onAnswer }: { onAnswer: (a: ResetAnswer) => void }) {
  const [space, setSpace] = useState<ResetAnswer['space']>();
  const [body, setBody] = useState<ResetAnswer['body']>();
  const pick = (next: ResetAnswer) => {
    if (next.space && next.body) onAnswer(next);
  };
  const Choice = ({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) => (
    <button className={`tv-btn tv-btn--quiet tv-now-pick${on ? ' tv-now-pick--on' : ''}`} aria-pressed={on} onClick={onClick}>
      <span>{children}</span>
    </button>
  );
  return (
    <section className="tv-now-offers" aria-label="space and body">
      <div className="tv-label">free time · quick check</div>
      <h2 className="tv-prompt__title" style={{ margin: 0 }}>How’s your space, and how do you feel?</h2>
      <p className="tv-ui-s" style={{ margin: 0 }}>Your call. If it feels fine, it’s fine.</p>
      <div className="tv-now-reset">
        <span className="tv-ui-s">the room you’re in</span>
        <div className="tv-now-reset__pair">
          <Choice on={space === 'fine'} onClick={() => { setSpace('fine'); pick({ space: 'fine', body }); }}>Feels fine</Choice>
          <Choice on={space === 'messy'} onClick={() => { setSpace('messy'); pick({ space: 'messy', body }); }}>A bit of a mess</Choice>
        </div>
        <span className="tv-ui-s">you</span>
        <div className="tv-now-reset__pair">
          <Choice on={body === 'fresh'} onClick={() => { setBody('fresh'); pick({ space, body: 'fresh' }); }}>Feel fresh</Choice>
          <Choice on={body === 'grimy'} onClick={() => { setBody('grimy'); pick({ space, body: 'grimy' }); }}>Feel grimy</Choice>
        </div>
      </div>
      <button className="tv-close" style={{ alignSelf: 'flex-start' }} onClick={() => onAnswer({})}>not now</button>
    </section>
  );
}

// ─── Can't get going ──────────────────────────────────────────────────────────
//
// Body and room first, then one thing. One step on screen at a time.

export function Unstick({
  step,
  onNext,
  onSkipAll,
  onClose,
}: {
  step: number;
  onNext: () => void;
  onSkipAll: () => void;
  onClose: () => void;
}) {
  const text = UNSTICK_STEPS[Math.min(step, UNSTICK_STEPS.length - 1)];
  return (
    <section className="tv-now" aria-label="getting going">
      <div className="tv-prompt__header">
        <div className="tv-label">getting going · {step + 1} of {UNSTICK_STEPS.length}</div>
        <button className="tv-close" onClick={onClose}>close</button>
      </div>
      <h1 className="tv-display">{text}</h1>
      <p className="tv-prose" style={{ margin: 0 }}>
        {step === 0
          ? 'Stuck isn’t laziness. Moving the body first makes the next thing easier to start.'
          : 'That’s it. No hurry.'}
      </p>
      <div className="tv-actions">
        <button className="tv-btn tv-btn--primary" onClick={onNext}>
          <span>Done</span><span className="tv-btn__hint">next</span>
        </button>
        <button className="tv-btn tv-btn--ghost" onClick={onSkipAll}>
          <span>I’m already up, just give me one thing</span><span className="tv-btn__hint">→</span>
        </button>
      </div>
      <TherapyQuiet />
      <HelpQuiet />
    </section>
  );
}

// ─── This week's intentions ───────────────────────────────────────────────────

const SIZES = [
  { value: '15', label: '15m' },
  { value: '30', label: '30m' },
  { value: '60', label: '1h' },
  { value: '120', label: '2h+' },
];
const EFFORT = [
  { value: 'low', label: 'easy' },
  { value: 'medium', label: 'some' },
  { value: 'high', label: 'a lot' },
];
const WHERE = [
  { value: 'home', label: 'home' },
  { value: 'out', label: 'out' },
];
const WHEN = [
  { value: 'any', label: 'any' },
  { value: 'morning', label: 'morn' },
  { value: 'afternoon', label: 'aft' },
  { value: 'evening', label: 'eve' },
];
const TIMES = [
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
  { value: '3', label: '3×' },
  { value: '5', label: '5×' },
];

export function IntentionsEditor({
  intentions,
  onSave,
  onRemove,
  startOpen = false,
  hidden = [],
  onBringBack,
}: {
  /** Suggestions the user said are not for them. */
  hidden?: NotForMe[];
  onBringBack?: (s: NotForMe) => void;
  intentions: Intention[];
  onSave: (i: StoredIntention) => void;
  onRemove: (id: string) => void;
  startOpen?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [energy, setEnergy] = useState('low');
  const [where, setWhere] = useState('home');
  const [when, setWhen] = useState('any');
  const [times, setTimes] = useState('2');
  const [firstStep, setFirstStep] = useState('');

  const summary = useMemo(
    () => (intentions.length === 0 ? 'nothing yet' : `${intentions.length} thing${intentions.length === 1 ? '' : 's'}`),
    [intentions.length],
  );

  const save = () => {
    const name = title.trim();
    if (!name) return;
    onSave({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: name,
      minutes: Number(minutes),
      energy: energy as Intention['energy'],
      where: where as Intention['where'],
      timeOfDay: when === 'any' ? undefined : [when as 'morning' | 'afternoon' | 'evening'],
      timesPerWeek: Number(times),
      firstStep: firstStep.trim() || undefined,
    });
    setTitle('');
    setFirstStep('');
    setAdding(false);
  };

  return (
    <details className="tv-now-week" open={startOpen || undefined}>
      <summary className="tv-label">this week · what would you like your time to hold? · {summary}</summary>
      <p className="tv-prompt__caption" style={{ margin: '8px 0' }}>
        A project, a book, an instrument, a film, the park, the laundry. traverse offers one when there’s room. Stays on this device.
      </p>
      {intentions.map(i => (
        <div key={i.id} className="tv-setting">
          <div className="tv-setting__label">
            <span className="tv-setting__name">{i.title}</span>
            <span className="tv-setting__hint">
              {fmtDuration(i.minutes)} · {i.where} · {i.doneThisWeek}/{i.timesPerWeek} this week
              {i.firstStep ? ` · first: ${i.firstStep}` : ''}
            </span>
          </div>
          <button className="tv-close" onClick={() => onRemove(i.id)}>remove</button>
        </div>
      ))}
      {adding ? (
        <div className="tv-form tv-now-form">
          <label className="tv-field">
            <span className="tv-field__label">what</span>
            <input
              className="tv-field__input"
              value={title}
              placeholder="e.g. guitar, laundry, the park"
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') save(); }}
              autoFocus
            />
          </label>
          <label className="tv-field">
            <span className="tv-field__label">first step · optional</span>
            <input
              className="tv-field__input"
              value={firstStep}
              placeholder={where === 'out' ? 'e.g. shoes on' : 'e.g. book on the table'}
              onChange={e => setFirstStep(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') save(); }}
            />
          </label>
          <div className="tv-now-segrow"><span className="tv-label">about</span><Seg value={minutes} options={SIZES} onChange={setMinutes} /></div>
          <div className="tv-now-segrow"><span className="tv-label">effort</span><Seg value={energy} options={EFFORT} onChange={setEnergy} /></div>
          <div className="tv-now-segrow"><span className="tv-label">where</span><Seg value={where} options={WHERE} onChange={setWhere} /></div>
          <div className="tv-now-segrow"><span className="tv-label">best</span><Seg value={when} options={WHEN} onChange={setWhen} /></div>
          <div className="tv-now-segrow"><span className="tv-label">per week</span><Seg value={times} options={TIMES} onChange={setTimes} /></div>
          <div className="tv-now-inline">
            <button className="tv-btn tv-btn--primary tv-inline-btn" onClick={save} disabled={!title.trim()}>
              <span>Add</span>
            </button>
            <button className="tv-close" onClick={() => setAdding(false)}>cancel</button>
          </div>
        </div>
      ) : (
        <button className="tv-btn tv-btn--ghost" onClick={() => setAdding(true)}>
          <span>Add something</span><span className="tv-btn__hint">+</span>
        </button>
      )}
      {onBringBack && hidden.map(s => (
        <div key={s.id} className="tv-setting">
          <div className="tv-setting__label">
            <span className="tv-setting__name">{s.title}</span>
            <span className="tv-setting__hint">not for you · never suggested</span>
          </div>
          <button className="tv-close" onClick={() => onBringBack(s)} aria-label={`bring back: ${s.title}`}>bring back</button>
        </div>
      ))}
    </details>
  );
}

// ─── Tomorrow ─────────────────────────────────────────────────────────────────
//
// A plan made for tomorrow is visible tonight: when the chain starts and what
// is fixed. Nothing to do about it now.

// ─── Tonight ──────────────────────────────────────────────────────────────────
//
// When to sleep, always looking forward from now. Before the time it says
// what that time gives you; after it, what's still possible. Never late,
// never missed.

export function TonightCard({ night, target, timeFormat, rhythmSet = true, meds = [] }: {
  night: Tonight;
  target: WakeTarget;
  timeFormat: TimeFormat;
  /** False until the user has set their rhythm: offer it, once, quietly. */
  rhythmSet?: boolean;
  /** Evening doses still to come tonight. */
  meds?: Dose[];
}) {
  const t = (d: Date) => formatTime(d, timeFormat);
  const wake = <strong>{t(target.at)}</strong>;
  const yours = target.source === 'plan' ? 'as planned' : 'your usual';
  // Why this wake time, in one sentence.
  const lead =
    target.mode === 'usual' ? <>Your usual wake time is {wake}.</>
    : target.mode === 'room' ? <>Up around {wake}, {yours}. {target.title} needs you up by {t(target.needBy!)}, so there’s room.</>
    : target.mode === 'earlier' ? <>Up by {wake} for {target.title}, earlier than usual.</>
    : <>Up by {wake} for {target.title}.</>;
  let line: React.ReactNode;
  let small: React.ReactNode = null;
  switch (night.phase) {
    case 'later':
      line = <>Asleep around <strong>{t(night.bedtime)}</strong> gives you {fmtHours(night.hours)}.</>;
      small = <>Winding down from about {t(night.windDownAt)} makes it easier. Only if you want to.</>;
      break;
    case 'wind-down':
      line = <>A good time to start winding down: asleep around <strong>{t(night.bedtime)}</strong> gives you {fmtHours(night.hours)}.</>;
      small = <>First: phone on charge, lights low.</>;
      break;
    case 'still-enough':
      line = <>Asleep in the next half hour still gives you {fmtHours(night.hoursIfNow)}.</>;
      small = <>First: phone on charge, lights low.</>;
      break;
    case 'short':
      line = <>Asleep soon still gives you {fmtHours(night.hoursIfNow)}.</>;
      small = <>Tomorrow, the small versions are there if you need them.</>;
      break;
    default:
      line = <>Any sleep helps.</>;
      small = <>Tomorrow, take the small versions and go easy.</>;
  }
  return (
    <section className="tv-card" aria-label="tonight">
      <div className="tv-label">tonight</div>
      <p className="tv-prose" style={{ margin: 0 }}>{lead} {line}</p>
      {small && <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>{small}</p>}
      {meds.length > 0 && (
        <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
          Later: meds {meds.map(d => d.label).join(' and ')}.
        </p>
      )}
      {!rhythmSet && (
        <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
          <a className="tv-inline-link" href="/settings#rhythm">Set your usual wake time and how much sleep you need</a>
        </p>
      )}
    </section>
  );
}

/**
 * When a plan needs you up, and for what: its chain start, else an hour
 * before leaving for the first anchor. Null when it has no anchors.
 */
export function needFor(blocks: TimeBlock[]): { by: Date; latest: Date; title: string } | null {
  const { anchors } = inputFromTimeBlocks(blocks);
  if (!anchors.length) return null;
  const first = anchors[0];
  const chain = blocks
    .filter(b => b.metadata?.role?.type !== 'anchor' && b.activityType !== 'travel' && b.metadata?.role?.type !== 'recovery')
    .map(b => new Date(b.startTime).getTime());
  const by = chain.length
    ? new Date(Math.min(...chain))
    : new Date(first.start.getTime() - (first.travelMinutes + 60) * 60_000);
  return { by, latest: new Date(by.getTime() + (chain.length ? first.spareMinutes ?? 0 : 0) * 60_000), title: first.title };
}

/**
 * Nothing is fixed tomorrow: say so, and how the morning starts, so the
 * evening isn't left guessing. Nothing to fill in.
 */
export function OpenTomorrowCard({ kind, firstStep, planLink }: {
  kind: DayKind;
  /** The first step of the user's own chain, if they have one. */
  firstStep?: string;
  /** Leave the link out where there's already a "Plan tomorrow" button. */
  planLink: boolean;
}) {
  return (
    <section className="tv-card" aria-label="tomorrow">
      <div className="tv-label">tomorrow</div>
      <p className="tv-prose" style={{ margin: 0 }}>
        {kind === 'rest' ? 'A rest day. Nothing to get ready for.'
          : firstStep ? <>Nothing fixed. When you’re up, start with <strong>{firstStep}</strong>. Today will show the rest, one step at a time.</>
          : 'Nothing fixed. Today will be here when you’re up.'}
      </p>
      {planLink && (
        <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
          <a className="tv-inline-link" href="/plan">Something on? Add it</a>
        </p>
      )}
    </section>
  );
}

export function TomorrowCard({ blocks, timeFormat, wakeAt }: { blocks: TimeBlock[]; timeFormat: TimeFormat; wakeAt?: Date | null }) {
  const t = (d: Date) => formatTime(d, timeFormat);
  const { anchors } = inputFromTimeBlocks(blocks);
  const planned = blocks
    .filter(b => b.metadata?.role?.type !== 'anchor' && b.activityType !== 'travel' && b.metadata?.role?.type !== 'recovery')
    .reduce<Date | null>((first, b) => {
      const d = new Date(b.startTime);
      return !first || d < first ? d : first;
    }, null);
  // Waking inside the chain's spare time still works: start then, not before.
  const latest = planned ? planned.getTime() + (anchors[0]?.spareMinutes ?? 0) * 60_000 : 0;
  const chainStart = planned && wakeAt && planned < wakeAt && wakeAt.getTime() <= latest ? wakeAt : planned;
  if (!anchors.length && !chainStart) return null;
  return (
    <section className="tv-card" aria-label="tomorrow">
      <div className="tv-label">tomorrow</div>
      {chainStart && (
        <p className="tv-prose" style={{ margin: 0 }}>
          The chain starts around <strong>{t(chainStart)}</strong>.
        </p>
      )}
      {anchors.map(a => (
        <p key={a.id} className="tv-ui" style={{ margin: 0 }}>
          {a.title} · {t(a.start)}
          <span className="tv-ui-s">
            {' · '}
            {a.travelMinutes > 0 ? `leave ${t(new Date(a.start.getTime() - a.travelMinutes * 60_000))}` : 'no travel'}
          </span>
        </p>
      ))}
      {anchors.some(a => !a.soft && a.travelMinutes > 0) && (
        // Dread grows on what's unclear. One plain line, nothing to tick.
        <p className="tv-ui-s" style={{ margin: '6px 0 0' }}>
          If anything about it is unclear, sort it tonight: where it is, how you’ll get there, what to bring. Put what you need by the door.
        </p>
      )}
    </section>
  );
}
