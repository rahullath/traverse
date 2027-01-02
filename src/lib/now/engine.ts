// The "now" engine.
//
// One pure function answers: given the clock, an optional state tap, today's
// anchors, the user's chain steps and their weekly intentions — what now?
//
// It never fills the day with blocks. It returns the next few steps, the one
// time that matters, free time as free time, a shortfall the user decides on,
// and (when there's room) an intention or two that fit.

import type {
  Anchor,
  AnchorView,
  EnergyState,
  Intention,
  LateView,
  NowInput,
  NowResult,
  Offer,
  Shortfall,
  Step,
  StepView,
  Suggestion,
  TimeOfDay,
} from './types';
import { coveredByChain, suggest } from './suggest';

const MIN = 60_000;
/** Don't offer an intention unless there's at least this much room. */
const MIN_OFFER_ROOM = 15;
/**
 * The chain is for getting going after waking. Past this long after waking
 * (or "I'm up") with nothing marked, it's probably done, or the moment has
 * passed: ask rather than list it.
 */
export const CHAIN_FRESH_MINUTES = 180;
/** Free time worth checking in on the space and the body. */
const RESET_ROOM = 30;
/** Keep this much margin between an offered intention and the prep start. */
const OFFER_MARGIN = 10;
/** Default wind-down hour when no sleep target is given. */
const DEFAULT_DAY_END_HOUR = 22;
const MAX_NEXT = 3;
const MAX_OFFERS = 2;

// ─── small helpers ────────────────────────────────────────────────────────────

const minutesBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / MIN;
const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * MIN);
const view = (s: Step): StepView => ({
  id: s.id,
  name: s.name,
  minutes: s.minutes,
  tier: s.tier,
  ...(s.why ? { why: s.why } : {}),
  ...(s.small && !s.shrunk ? { small: s.small } : {}),
  ...(s.shrunk ? { shrunk: true } : {}),
  ...(s.gate ? { gate: true } : {}),
});
const saves = (s: Step) => (s.small && !s.shrunk ? s.minutes - s.small.minutes : 0);
const isOpen = (s: Step) => !s.done && !s.skipped;
const sum = (steps: Step[]) => steps.reduce((t, s) => t + s.minutes, 0);

/**
 * Swap in the small version of the steps the user chose to shrink today.
 * The step stays in the chain (and counts as done when done); it just takes
 * the small version's name and minutes.
 */
export function withSmall(steps: Step[], ids: Iterable<string>): Step[] {
  const pick = new Set(ids);
  if (pick.size === 0) return steps;
  return steps.map(s =>
    pick.has(s.id) && s.small && !s.shrunk
      ? { ...s, name: s.small.name, minutes: s.small.minutes, shrunk: true }
      : s,
  );
}

export function timeOfDay(d: Date): TimeOfDay {
  const h = d.getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

/**
 * Steps the user can start right now, in their declared order. A step whose
 * `after` constraints still point at an open step waits; everything else is
 * free to be flipped around.
 */
export function availableSteps(steps: Step[]): Step[] {
  const openIds = new Set(steps.filter(isOpen).map(s => s.id));
  return steps.filter(s => isOpen(s) && !(s.after ?? []).some(id => openIds.has(id)));
}

/** Steps that prepare for `anchor`. Activation steps count only for the first. */
function prepFor(anchor: Anchor, steps: Step[], isFirst: boolean): Step[] {
  return steps.filter(s => isOpen(s) && (s.anchorId === anchor.id || (isFirst && !s.anchorId)));
}

function anchorView(anchor: Anchor, prep: Step[]): AnchorView {
  const leaveBy = addMinutes(anchor.start, -anchor.travelMinutes);
  // Spare time is for the chain. Once that's done, only leaving is left.
  const spareMinutes = prep.some(s => !s.anchorId) ? anchor.spareMinutes ?? 0 : 0;
  return {
    id: anchor.id,
    title: anchor.title,
    start: anchor.start,
    end: anchor.end,
    leaveBy,
    startBy: addMinutes(leaveBy, -sum(prep) - spareMinutes),
    spareMinutes,
    latestLeave: addMinutes(anchor.start, anchor.maxLateMinutes - anchor.travelMinutes),
    travelMinutes: anchor.travelMinutes,
    soft: !!anchor.soft,
  };
}

// ─── late: on time isn't possible, so what does going late look like? ──────

function lateView(now: Date, anchor: Anchor, steps: Step[]): LateView {
  const leaving = sum(steps.filter(s => s.anchorId === anchor.id && isOpen(s)));
  // To the next whole minute, so the time and "12 min in" always agree.
  const arriveAt = new Date(Math.ceil(addMinutes(now, leaving + anchor.travelMinutes).getTime() / MIN) * MIN);
  const minutesLate = Math.max(0, Math.ceil(minutesBetween(anchor.start, arriveAt)));
  return {
    anchorId: anchor.id,
    title: anchor.title,
    kind: anchor.kind,
    start: anchor.start,
    arriveAt,
    minutesLate,
    withinGrace: minutesLate <= anchor.maxLateMinutes,
    maxLateMinutes: anchor.maxLateMinutes,
    minutesLeft: Math.max(0, Math.floor(minutesBetween(arriveAt, anchor.end))),
    atHome: anchor.travelMinutes === 0,
    started: anchor.start <= now,
  };
}

// ─── shortfall: the user chooses what goes ───────────────────────────────────

export function computeShortfall(now: Date, prep: Step[], latestLeave: Date): Shortfall | null {
  const available = minutesBetween(now, latestLeave);
  const required = sum(prep);
  const short = Math.ceil(required - available);
  if (short <= 0) return null;

  const optional = prep.filter(s => s.tier === 'optional').sort((a, b) => b.minutes - a.minutes);
  const essential = prep.filter(s => s.tier === 'essential').sort((a, b) => b.minutes - a.minutes);

  const suggestedDrops: StepView[] = [];
  let covered = 0;
  for (const s of optional) {
    if (covered >= short) break;
    suggestedDrops.push(view(s));
    covered += s.minutes;
  }

  const shrinkable = prep.filter(s => saves(s) > 0).sort((a, b) => saves(b) - saves(a));

  return {
    minutesShort: short,
    suggestedDrops,
    locked: essential.map(view),
    shrinkable: shrinkable.map(view),
    fixableWithOptional: sum(optional) >= short,
    fixableAtAll: sum(optional) + sum(essential) >= short,
  };
}

// ─── offers: give an intention room when there is room ──────────────────────

function energyAllowed(state: EnergyState | undefined, i: Intention): boolean {
  switch (state) {
    case 'overwhelmed':
      return i.energy === 'low' && i.minutes <= 30;
    case 'foggy':
    case 'low':
      return i.energy === 'low';
    case 'avoiding':
      return i.energy !== 'high';
    default:
      return true;
  }
}

function describe(i: Intention, room: number, tod: TimeOfDay, state?: EnergyState): string {
  const parts: string[] = [];
  const left = i.timesPerWeek - i.doneThisWeek;
  // Only worth saying when it's a squeeze.
  if (room <= i.minutes * 2) parts.push(`fits the ${fmtDuration(room)} you have`);
  if (i.timeOfDay?.includes(tod)) parts.push(`a ${tod} thing for you`);
  if (state && state !== 'ready' && i.energy === 'low') parts.push('low effort');
  if (left > 0 && i.timesPerWeek > 1) parts.push(`${left} of ${i.timesPerWeek} left this week`);
  return parts.join(' · ');
}

export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function pickOffers(
  intentions: Intention[],
  room: number,
  now: Date,
  state?: EnergyState,
): Offer[] {
  if (room < MIN_OFFER_ROOM) return [];
  const tod = timeOfDay(now);
  const preferSmall = state === 'avoiding' || state === 'overwhelmed';

  const scored = intentions
    .filter(i => i.doneThisWeek < i.timesPerWeek && i.minutes <= room && energyAllowed(state, i))
    .map(i => {
      let score = (2 * (i.timesPerWeek - i.doneThisWeek)) / Math.max(1, i.timesPerWeek);
      if (!i.timeOfDay || i.timeOfDay.length === 0) score += 0.5;
      else if (i.timeOfDay.includes(tod)) score += 1;
      else score -= 1;
      if (preferSmall && i.minutes <= 30) score += 1;
      return { i, score };
    })
    .sort((a, b) => b.score - a.score || a.i.minutes - b.i.minutes);

  // Two different kinds of thing beat two flavours of the same thing.
  const picked: Intention[] = [];
  for (const { i } of scored) {
    if (picked.length >= MAX_OFFERS) break;
    if (picked.length === 1 && picked[0].kind && picked[0].kind === i.kind) {
      if (scored.some(o => !picked.includes(o.i) && o.i !== i && o.i.kind !== picked[0].kind)) continue;
    }
    picked.push(i);
  }
  return picked.map(i => ({ intention: i, reason: describe(i, room, tod, state) }));
}

// ─── the engine ───────────────────────────────────────────────────────────────

export function whatNow(input: NowInput): NowResult {
  const { now, state, steps } = input;
  const intentions = input.intentions ?? [];
  const anchors = [...input.anchors].sort((a, b) => a.start.getTime() - b.start.getTime());

  // Facts about the day that don't depend on the phase.
  const own = steps.filter(s => !s.anchorId);
  const chainDone = own.length > 0 && own.every(s => !isOpen(s));
  const anyMarked = steps.some(s => s.done || s.skipped);
  const beforeWake = !!input.wakeAt && now < input.wakeAt && !input.upAt && !anyMarked;
  const dayStart = input.upAt ?? input.wakeAt;
  const ownOpen = own.some(isOpen);
  const ownTouched = own.some(s => s.done || s.skipped);
  const askChain =
    !beforeWake && ownOpen && !ownTouched && !input.chainAnswered &&
    !!dayStart && minutesBetween(dayStart, now) >= CHAIN_FRESH_MINUTES;
  // The chain belongs to waking up, so it comes before free time, however far
  // off the anchor is. Steps that are only "if there's time" don't hold it up.
  const startStep = (() => {
    if (beforeWake || askChain || input.dayKind === 'rest') return null;
    if (!own.some(s => isOpen(s) && s.tier !== 'optional')) return null;
    const ready = availableSteps(own);
    return ready.find(s => s.tier !== 'optional') ?? ready[0] ?? null;
  })();
  const startWith = startStep ? { step: view(startStep), started: ownTouched } : null;
  // Until it's done, other ideas are noise. But only in the first hours after
  // waking: a step that was never ticked must not hide them all day. Saying
  // it's partly done, or being stuck, lets them back in too.
  const fresh = !!dayStart && minutesBetween(dayStart, now) < CHAIN_FRESH_MINUTES;
  const chainFirst = !!startWith && fresh && !input.stuck && !input.chainAnswered;
  // Only once the chain is out of the way (it covers the body already).
  const canAskReset = (room: number) =>
    !beforeWake && !input.stuck && !input.reset && !ownOpen && room >= RESET_ROOM;
  const suggestionsFor = (room: number): Suggestion[] =>
    room < MIN_OFFER_ROOM || chainFirst
      ? []
      : suggest(intentions, {
          now,
          room,
          state,
          stuck: input.stuck,
          daylightEnd: input.daylightEnd,
          badOut: input.badOut,
          timeOfDay: timeOfDay(now),
          reset: input.reset,
          basicsDone: input.basicsDone,
          dayKind: input.dayKind,
          notForMe: input.notForMe,
          inChain: coveredByChain(own, fresh),
        });
  const day = { chainDone, beforeWake, askChain, startWith };

  const current = anchors.find(a => a.start <= now && now < a.end) ?? null;
  const upcoming = anchors.filter(a => a.start > now);

  // Inside an anchor: nothing to do but be there. Unless its leaving steps
  // are still open: then the user may still be at home (overslept, say), and
  // "nothing else to hold" would be wrong. Show what going late looks like.
  if (current) {
    const notThereYet = !current.soft && steps.some(s => s.anchorId === current.id && isOpen(s));
    return {
      phase: 'at-anchor',
      next: [],
      prep: [],
      keystonePending: false,
      anchor: anchorView(current, []),
      later: upcoming.map(a => anchorView(a, prepFor(a, steps, false))),
      slackMinutes: null,
      shortfall: null,
      late: notThereYet ? lateView(now, current, steps) : null,
      offers: [],
      roomMinutes: 0,
      ...day,
      askChain: false,
      startWith: null,
      askReset: false,
      suggestions: [],
    };
  }

  // Something is coming: work toward it.
  if (upcoming.length > 0) {
    const target = upcoming[0];
    const prep = prepFor(target, steps, true);
    const av = anchorView(target, prep);
    const slack = Math.floor(minutesBetween(now, av.startBy));
    const shortfall = computeShortfall(now, prep, av.latestLeave);
    const room = slack - OFFER_MARGIN;
    return {
      phase: 'toward-anchor',
      next: availableSteps(prep).slice(0, MAX_NEXT).map(view),
      prep: prep.map(view),
      keystonePending: prep.some(s => s.tier === 'keystone'),
      anchor: av,
      later: upcoming.slice(1).map(a => anchorView(a, prepFor(a, steps, false))),
      slackMinutes: slack,
      shortfall,
      // Even with everything but the keystone gone, it won't be on time.
      // A soft anchor (something to get out for) is never "late".
      late: shortfall && !shortfall.fixableAtAll && !target.soft ? lateView(now, target, steps) : null,
      offers: input.dayKind === 'rest' ? [] : pickOffers(intentions, room, now, state),
      roomMinutes: Math.max(0, room),
      ...day,
      askReset: canAskReset(room) && shortfallFree(now, prep, av.latestLeave),
      suggestions: shortfallFree(now, prep, av.latestLeave) ? suggestionsFor(room) : [],
    };
  }

  // Open day (or the rest of it): the activation chain still helps, and an
  // intention can give the day a purpose — choosing one turns it into a soft
  // anchor, which gives the chain something to point at.
  const activation = steps.filter(s => isOpen(s) && !s.anchorId);
  const dayEnd = input.dayEnd ?? defaultDayEnd(now);
  const room = Math.floor(minutesBetween(now, dayEnd) - sum(activation));
  return {
    phase: 'open',
    next: availableSteps(activation).slice(0, MAX_NEXT).map(view),
    prep: activation.map(view),
    keystonePending: activation.some(s => s.tier === 'keystone'),
    anchor: null,
    later: [],
    slackMinutes: null,
    shortfall: null,
    late: null,
    offers: input.dayKind === 'rest' ? [] : pickOffers(intentions, room, now, state),
    roomMinutes: Math.max(0, room),
    ...day,
    askReset: canAskReset(room),
    suggestions: suggestionsFor(room),
  };
}

function shortfallFree(now: Date, prep: Step[], latestLeave: Date): boolean {
  return computeShortfall(now, prep, latestLeave) === null;
}

function defaultDayEnd(now: Date): Date {
  const d = new Date(now);
  d.setHours(DEFAULT_DAY_END_HOUR, 0, 0, 0);
  return d;
}

/**
 * Turn a chosen intention into a soft anchor so the chain has something to
 * point at. `start` is when the user wants to begin it.
 */
export function anchorFromIntention(i: Intention, start: Date, travelMinutes = 0): Anchor {
  return {
    id: `intention:${i.id}`,
    title: i.title,
    start,
    end: addMinutes(start, i.minutes),
    travelMinutes: i.where === 'out' ? travelMinutes : 0,
    maxLateMinutes: 30,
    soft: true,
  };
}
