// One thing to do with free time, as a first physical step.
//
// Behavioural activation: action comes before motivation, so what's offered
// is small, concrete and startable. Choice overload: one at a time, with
// "something else" to move down the list. Basics (food, outside, a desk or table)
// are there because they help almost anyone get unstuck, and so someone with
// no intentions written down still gets something real.

import type { EnergyState, Intention, ResetAnswer, Step, Suggestion, TimeOfDay } from './types';

const MIN = 60_000;
const MAX_SUGGESTIONS = 5;

/**
 * How many things are shown before "something else" stops. Going round the
 * list again is its own trap: after this it offers the smallest bit of the
 * first one, or to leave it.
 */
export const CHOICES_BEFORE_SMALLER = 3;
/** Minutes suggestions stay away after "leave it for now", or a small bit done. */
export const REST_MINUTES = 60;

interface Context {
  now: Date;
  /** Minutes of room: nothing longer is suggested. */
  room: number;
  state?: EnergyState;
  stuck?: boolean;
  daylightEnd?: Date;
  /** Wet or wild out soon: no park, and stepping outside drops back. */
  badOut?: boolean;
  timeOfDay: TimeOfDay;
  /** The user's own read on their space and themselves today. */
  reset?: ResetAnswer;
  /** Basics done today, and when. */
  basicsDone?: Record<string, Date>;
  /** Off days lean towards getting out; rest days offer only the basics. */
  dayKind?: 'work' | 'off' | 'rest';
  /** Basics the user doesn't want suggested, ever. */
  notForMe?: string[];
  /** Basics the user's own chain already holds. */
  inChain?: Set<string>;
}

/** What a rest day still offers: food, air, something restful, a wash if asked. */
const REST_DAY = new Set(['basic:eat', 'basic:outside', 'basic:film', 'basic:shower', 'basic:face']);
/** What an off day nudges up: reasons to go out, and people. */
const OFF_DAY_BOOST: Record<string, number> = { 'basic:park': 0.8, 'basic:outside': 0.5, 'basic:friend': 0.5 };

/** Minutes before a done basic is offered again. Absent: not again today. */
const COMES_BACK_AFTER: Record<string, number> = {
  'basic:eat': 180,
  'basic:outside': 180,
};

function recentlyDone(id: string, ctx: Context): boolean {
  const at = ctx.basicsDone?.[id];
  if (!at) return false;
  const again = COMES_BACK_AFTER[id];
  return again === undefined || (ctx.now.getTime() - at.getTime()) / MIN < again;
}

/** Words in a chain step's name that mean it already covers a basic. */
const CHAIN_WORDS: [string, RegExp][] = [
  ['basic:eat', /\b(eat|food|breakfast|brunch|lunch|meal|cereal|porridge|toast)\b/i],
  ['basic:outside', /\b(outside|fresh air|walk)\b/i],
  ['basic:shower', /\b(shower|bath)\b/i],
  ['basic:face', /\b(shower|bath|face)\b/i],
];

/**
 * Basics the chain already holds, so they aren't asked for twice: while the
 * step is open, and for the first hours of the day even once it's ticked
 * (breakfast at nine doesn't need "eat something" at ten).
 */
export function coveredByChain(steps: Step[], fresh: boolean): Set<string> {
  const held = steps.filter(s => fresh || (!s.done && !s.skipped));
  return new Set(
    CHAIN_WORDS.filter(([, re]) => held.some(s => re.test(s.name) || (s.small && re.test(s.small.name)))).map(([id]) => id),
  );
}

interface Scored extends Suggestion {
  score: number;
}

export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** The first move for an intention that didn't declare one. */
export function defaultFirstStep(i: Pick<Intention, 'where'>): string {
  return i.where === 'out' ? 'Shoes on.' : 'Get out what it needs and put it in front of you.';
}

function hourOf(d: Date): number {
  return d.getHours() + d.getMinutes() / 60;
}

function mealOf(now: Date): 'breakfast' | 'lunch' | 'dinner' | null {
  const h = hourOf(now);
  if (h >= 7 && h < 10.5) return 'breakfast';
  if (h >= 11.5 && h < 14) return 'lunch';
  if (h >= 17.5 && h < 20.5) return 'dinner';
  return null;
}

function lowEnough(state: EnergyState | undefined, stuck: boolean | undefined): boolean {
  return !!stuck || state === 'foggy' || state === 'low' || state === 'overwhelmed' || state === 'avoiding';
}

function basics(ctx: Context): Scored[] {
  const out: Scored[] = [];
  const low = lowEnough(ctx.state, ctx.stuck);

  const meal = mealOf(ctx.now);
  out.push({
    id: 'basic:eat',
    title: 'Eat something',
    firstStep: 'Go to the kitchen and get one thing out.',
    tiny: 'Eat one thing that needs no cooking. A biscuit counts.',
    minutes: 15,
    reason: meal ? `around ${meal === 'breakfast' ? 'breakfast' : meal === 'lunch' ? 'lunchtime' : 'dinnertime'}` : '',
    score: meal ? 3 : 0.5,
  });

  const lightLeft = ctx.daylightEnd ? (ctx.daylightEnd.getTime() - ctx.now.getTime()) / MIN : null;
  const canGoOut = lightLeft === null ? hourOf(ctx.now) < 20 : lightLeft >= 15;
  if (canGoOut) {
    const fading = lightLeft !== null && lightLeft <= 180;
    out.push({
      id: 'basic:outside',
      title: 'Step outside',
      firstStep: 'Shoes on. Just to the end of the street.',
      tiny: 'Open the front door and stand there for a minute.',
      minutes: 10,
      reason: ctx.badOut ? 'even a doorstep counts in this weather' : lightLeft !== null ? `about ${fmtMinutes(Math.floor(lightLeft / 5) * 5)} of light left` : '',
      score: ctx.badOut ? 0.4 : 1 + (fading ? 1.5 : 0) + (low ? 1 : 0),
    });
  }

  const messy = ctx.reset?.space === 'messy';
  const grimy = ctx.reset?.body === 'grimy';

  // The chores that, left alone, make you feel like a mess, and once done
  // make you feel human. Only offered when the user says the space feels
  // messy: if it feels fine, it is fine.
  if (messy) {
    out.push({
      id: 'basic:rubbish',
      title: 'Take the rubbish out',
      firstStep: 'Tie up the bag and carry it to the bin.',
      tiny: 'Tie up the bag. It can wait by the door.',
      minutes: 5,
      reason: 'you said the space feels messy',
      score: 4.5,
    });
    out.push({
      id: 'basic:room',
      title: 'Ten-minute reset',
      firstStep: 'Get a bag. Rubbish goes in first, then dishes to the sink.',
      tiny: 'Put one piece of rubbish in the bin.',
      minutes: 10,
      reason: 'just the room you’re in',
      score: 4.2,
    });
  }
  out.push({
    id: 'basic:surface',
    title: 'Clear your desk or table',
    firstStep: 'Or whichever spot you’ll use next. Put five things back where they live.',
    tiny: 'Put one thing back where it lives.',
    minutes: 10,
    reason: 'small, and you’ll see it every time you sit there',
    score: (messy ? 3.5 : 0.5) + (low ? 0.5 : 0),
  });

  if (grimy) {
    // A tidy room, then a shower, is a good order: you come out fresh into it.
    out.push({
      id: 'basic:shower',
      title: 'Shower',
      firstStep: 'Turn the water on and let it warm up.',
      tiny: 'Go and stand in the bathroom. You can decide there.',
      minutes: 20,
      reason: messy ? 'after the reset, so you come out fresh into it' : 'you said you feel grimy',
      score: (messy ? 4 : 4.6) - (low ? 1 : 0),
    });
    out.push({
      id: 'basic:face',
      title: 'Wash your face',
      firstStep: 'Cold water, both hands, three splashes.',
      tiny: 'Wipe your face with something damp.',
      minutes: 3,
      reason: 'if a shower is too much right now',
      score: (messy ? 3.8 : 4.4) + (low ? 0.5 : 0),
    });
  }

  // Real free time is for living, not only for chores: a park while it's
  // light, a film in the evening, a friend. Only when there's room for them,
  // and kept back when the user is stuck: then the body-first things help more.
  const h = hourOf(ctx.now);
  const overwhelmed = ctx.state === 'overwhelmed';
  const stuck = !!ctx.stuck;
  if (!overwhelmed && !ctx.badOut && (lightLeft !== null ? lightLeft >= 90 : h >= 9 && h < 17)) {
    out.push({
      id: 'basic:park',
      title: 'Go to a park',
      firstStep: 'Shoes, keys, phone. Head for the nearest bit of green.',
      tiny: 'Put your shoes on. You can decide at the door.',
      minutes: 60,
      reason: 'while it’s light',
      score: stuck ? 0.3 : low ? 1.2 : 2,
    });
  }
  out.push({
    id: 'basic:film',
    title: 'Watch a film',
    firstStep: 'Give yourself two minutes to pick one, or put on an old favourite.',
    tiny: 'Put something on and watch ten minutes.',
    minutes: 110,
    reason: h >= 18 ? 'the evening’s yours' : 'rest counts too',
    // Not a two-hour film started close to bed.
    score: stuck ? 0.3 : h >= 18 && h < 21.5 ? 2.4 : low && h < 21.5 ? 1.4 : 0.2,
  });
  // Company is an evening thing here: earlier, it mostly sends someone who
  // can't get going back to their phone.
  if (h >= 17) {
    const late = h >= 21.5;
    out.push({
      id: 'basic:friend',
      title: late ? 'Message a friend' : 'Call or message a friend',
      firstStep: 'Open your messages and pick one person. “Hey, how are you?” is enough.',
      tiny: 'Send one person one emoji.',
      minutes: 15,
      reason: 'a few minutes with someone',
      score: stuck ? 0.3 : overwhelmed ? 0.8 : 1.7,
    });
  }

  return out;
}

function fromIntentions(intentions: Intention[], ctx: Context): Scored[] {
  const low = lowEnough(ctx.state, ctx.stuck);
  return intentions
    .filter(i => i.doneThisWeek < i.timesPerWeek)
    .filter(i => !(ctx.state === 'overwhelmed' && (i.energy !== 'low' || i.minutes > 30)))
    .map(i => {
      let score = 2 + (i.timesPerWeek - i.doneThisWeek) / Math.max(1, i.timesPerWeek);
      if (i.timeOfDay?.length) score += i.timeOfDay.includes(ctx.timeOfDay) ? 1 : -1;
      if (low && i.energy !== 'low') score -= i.energy === 'high' ? 3 : 1.5;
      if (ctx.stuck && i.minutes > 30) score -= 1;
      if (i.where === 'out' && ctx.badOut) score -= 1.5;
      if (i.where === 'out' && ctx.daylightEnd && ctx.daylightEnd.getTime() - ctx.now.getTime() < 15 * MIN) score -= 2;
      const left = i.timesPerWeek - i.doneThisWeek;
      return {
        id: `intention:${i.id}`,
        intentionId: i.id,
        title: i.title,
        firstStep: i.firstStep?.trim() || defaultFirstStep(i),
        tiny: i.firstStep?.trim() || defaultFirstStep(i),
        minutes: i.minutes,
        reason: i.timesPerWeek > 1 && left > 0 ? `${left} of ${i.timesPerWeek} left this week` : '',
        score,
      };
    });
}

/** Best first. Nothing that doesn't fit the room. */
export function suggest(intentions: Intention[], ctx: Context): Suggestion[] {
  // What the user said about their space and body comes first: it's what
  // they told us matters right now.
  const said = !!(ctx.reset?.space === 'messy' || ctx.reset?.body === 'grimy');
  const rest = ctx.dayKind === 'rest';
  const off = ctx.dayKind === 'off';
  const intents = rest
    ? []
    : fromIntentions(intentions, ctx).map(s => {
        const capped = said ? { ...s, score: Math.min(s.score, 3.4) } : s;
        return off && intentions.find(i => `intention:${i.id}` === s.id)?.where === 'out' ? { ...capped, score: capped.score + 0.5 } : capped;
      });
  const base = basics(ctx)
    .filter(b => !recentlyDone(b.id, ctx))
    .filter(b => !ctx.notForMe?.includes(b.id) && !ctx.inChain?.has(b.id))
    .filter(b => !rest || REST_DAY.has(b.id))
    .map(b => (off && OFF_DAY_BOOST[b.id] ? { ...b, score: b.score + OFF_DAY_BOOST[b.id] } : b));
  return [...intents, ...base]
    .filter(s => s.minutes <= ctx.room)
    .sort((a, b) => b.score - a.score || a.minutes - b.minutes)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ score: _, ...s }) => s);
}

/**
 * Getting out of bed or off the phone comes before any task: change the body
 * and the room first. Shown one at a time when the user says they're stuck.
 */
export const UNSTICK_STEPS = [
  'Sit up. Both feet on the floor.',
  'Stand up and get a glass of water.',
  'Go to another room, or open a window or the door.',
] as const;
