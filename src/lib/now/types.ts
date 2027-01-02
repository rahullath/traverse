// The "now" engine: types.
//
// Everything here is declared by the user (steps, anchors, intentions) or read
// from the clock. Nothing is inferred about the person. See
// docs/ARCHITECTURE_V3.md for the model.

/** How much a step matters when time is short. */
export type Tier = 'keystone' | 'essential' | 'optional';

/** One-tap, optional, never stored beyond the day. */
export type EnergyState = 'foggy' | 'overwhelmed' | 'avoiding' | 'low' | 'ready';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

export interface Step {
  id: string;
  name: string;
  minutes: number;
  tier: Tier;
  /**
   * Ids of steps that must come before this one ("shower before skincare").
   * Steps with no constraints float: the user can do them in any order.
   */
  after?: string[];
  /**
   * The anchor this step prepares for (e.g. "pack bag" for a class).
   * Undefined means it belongs to the day's activation chain, which is done
   * once, before whatever comes first.
   */
  anchorId?: string;
  done?: boolean;
  skipped?: boolean;
  /** Why the step is in the chain, in the user's (or the starter card's) words. */
  why?: string;
  /** The last check before leaving: it can be done, never skipped. */
  gate?: boolean;
  /** The smaller version for a short or hard day. Always fewer minutes. */
  small?: { name: string; minutes: number };
  /** The user chose the small version today: name and minutes are already the small ones. */
  shrunk?: boolean;
}

export interface Anchor {
  id: string;
  title: string;
  start: Date;
  end: Date;
  /** Door-to-door minutes. 0 for home / same place. */
  travelMinutes: number;
  /** How late is still acceptable. 0 = strict. */
  maxLateMinutes: number;
  /** Spare time the user asked for between the chain and leaving. */
  spareMinutes?: number;
  /** True for an anchor the user chose from their intentions today. */
  soft?: boolean;
  /** What kind of thing it is: decides what helps when you can't be on time. */
  kind?: AnchorKind;
}

export type AnchorKind = 'class' | 'seminar' | 'workshop' | 'appointment' | 'other';

/**
 * On time isn't possible (or the anchor has started and you're not there
 * yet): what leaving now looks like. The UI turns it into options that fit
 * the kind of anchor. Never a verdict.
 */
export interface LateView {
  anchorId: string;
  title: string;
  kind?: AnchorKind;
  start: Date;
  /** Leaving now, with only the leaving steps, you'd get there at: */
  arriveAt: Date;
  minutesLate: number;
  /** Within the lateness the user said is fine for this anchor. */
  withinGrace: boolean;
  maxLateMinutes: number;
  /** Minutes of it left when you'd arrive. */
  minutesLeft: number;
  /** No travel: a call or something at home. */
  atHome: boolean;
  /** The anchor has already started. */
  started: boolean;
}

/**
 * Something the user would like their week to hold: a project, a book, an
 * instrument, a film, the park, the laundry. Declared weekly, offered when a
 * gap or an open day has room for it.
 */
export interface Intention {
  id: string;
  title: string;
  kind?: 'making' | 'learning' | 'leisure' | 'chore' | 'social' | 'outdoors' | 'rest';
  minutes: number;
  energy: 'low' | 'medium' | 'high';
  where: 'home' | 'out';
  timeOfDay?: TimeOfDay[];
  timesPerWeek: number;
  doneThisWeek: number;
  /**
   * The first physical move, e.g. "book on the table" for reading. Starting
   * is the hard part; a concrete first step is what gets offered.
   */
  firstStep?: string;
}

export interface NowInput {
  now: Date;
  state?: EnergyState;
  anchors: Anchor[];
  steps: Step[];
  intentions?: Intention[];
  /** When the day should wind down (sleep target). Bounds open-day offers. */
  dayEnd?: Date;
  /** Today's planned wake time. Before it, nothing is asked of anyone. */
  wakeAt?: Date;
  /** When the user tapped "I'm up" today. */
  upAt?: Date;
  /** The user said they can't get going: favour the smallest, easiest things. */
  stuck?: boolean;
  /** Sunset today, if the user shared a rough location. */
  daylightEnd?: Date;
  /** Weather is on and it's wet or wild in the next two hours. */
  badOut?: boolean;
  /**
   * The user answered "you've been up a while, is the getting-ready part
   * done?" with "some of it": show the chain as it is, don't ask again.
   */
  chainAnswered?: boolean;
  /**
   * Today's answer to "how's your space, how do you feel?". Undefined means
   * not asked yet. Answers only change what's suggested in free time.
   */
  reset?: ResetAnswer;
  /**
   * Basics (eat, step outside, a reset…) the user said they did today, and
   * when. Eating comes back at the next meal; a one-off reset doesn't.
   */
  basicsDone?: Record<string, Date>;
  /** Basics the user said are not for them. Never suggested. */
  notForMe?: string[];
  /**
   * What kind of day the user said it is. Off days lean towards getting out;
   * a rest day offers only the basics. Undefined: an ordinary day.
   */
  dayKind?: 'work' | 'off' | 'rest';
}

/** How the room and the person feel, in the user's own judgement. */
export interface ResetAnswer {
  space?: 'fine' | 'messy';
  body?: 'fresh' | 'grimy';
}

/**
 * One thing to do now, as its first physical step. Either one of the user's
 * intentions or a basic (eat, step outside, clear a desk or table) that helps
 * almost anyone get moving.
 */
export interface Suggestion {
  id: string;
  title: string;
  firstStep: string;
  /** The least of it: offered when everything on the list gets passed over. */
  tiny: string;
  minutes: number;
  /** Why this one now, in plain words. May be empty. */
  reason: string;
  intentionId?: string;
}

export interface StepView {
  id: string;
  name: string;
  minutes: number;
  tier: Tier;
  why?: string;
  small?: { name: string; minutes: number };
  shrunk?: boolean;
  gate?: boolean;
}

export interface AnchorView {
  id: string;
  title: string;
  start: Date;
  end: Date;
  /** Leave by this to arrive on time. Equals start when there's no travel. */
  leaveBy: Date;
  /** Start the remaining prep by this to leave on time, spare time included. */
  startBy: Date;
  /** Spare time inside startBy. Starting this much later still works. */
  spareMinutes: number;
  /** Latest acceptable departure (uses max-late). */
  latestLeave: Date;
  travelMinutes: number;
  soft: boolean;
}

export interface Shortfall {
  /** Minutes over, measured against the latest acceptable departure. */
  minutesShort: number;
  /** Optional steps the user could drop, largest first. A suggestion only. */
  suggestedDrops: StepView[];
  /** Essentials: only dropped if the user explicitly unlocks them. */
  locked: StepView[];
  /**
   * Steps with a smaller version, most minutes saved first. Doing the small
   * version keeps the step and the day intact; offered before skipping.
   */
  shrinkable: StepView[];
  /** True if dropping every optional step makes it work. */
  fixableWithOptional: boolean;
  /** True if dropping everything except the keystone makes it work. */
  fixableAtAll: boolean;
}

export interface Offer {
  intention: Intention;
  /** Why this one, in plain words, for the UI to show. */
  reason: string;
}

export type Phase =
  /** Something is coming up and there's prep to do or time to wait. */
  | 'toward-anchor'
  /** Inside an anchor right now. */
  | 'at-anchor'
  /** No anchors left today. */
  | 'open';

export interface NowResult {
  phase: Phase;
  /** The next one to three steps the user can do now, order respected. */
  next: StepView[];
  /** Every open step still between now and the anchor, in order. */
  prep: StepView[];
  /** Whether the keystone is still waiting. */
  keystonePending: boolean;
  /** The anchor that matters right now (current or next). */
  anchor: AnchorView | null;
  /** The anchor after that, if any: shown as a collapsed card. */
  later: AnchorView[];
  /**
   * Free minutes before the prep has to start. Null when there's no anchor.
   * Never filled with fake rest; the UI shows it as free time.
   */
  slackMinutes: number | null;
  shortfall: Shortfall | null;
  /**
   * On time isn't possible any more, or the anchor started and its leaving
   * steps are still open: what going late looks like.
   */
  late: LateView | null;
  /**
   * Getting ready comes before free time: the step to begin (or carry on)
   * with, while the chain is open. Null once it's out of the way.
   */
  startWith: { step: StepView; started: boolean } | null;
  /** Up to two intentions that fit the time, state and time of day. */
  offers: Offer[];
  /** Minutes of room the offers were picked against. */
  roomMinutes: number;
  /**
   * The day's own steps (the activation chain) exist and are all done or
   * skipped. Not the same as "no chain": a finished chain is worth saying.
   */
  chainDone: boolean;
  /** It's before the user's wake time and they haven't said they're up. */
  beforeWake: boolean;
  /**
   * The user has been up for hours and hasn't touched the chain: ask whether
   * the getting-ready part is done already, instead of asking them to brush
   * their teeth at 3pm because an anchor is coming.
   */
  askChain: boolean;
  /** There's real free time and today's space/body check hasn't been answered. */
  askReset: boolean;
  /**
   * Things to do with free time, best first. The UI shows one at a time,
   * with "something else" to move down the list. Empty when there's no room.
   */
  suggestions: Suggestion[];
}
