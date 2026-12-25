// Starter cards for building a chain.
//
// A chain isn't a list of good habits: each step is there because something
// has to be true before you walk out the door. So the builder asks that
// question and offers these cards, grouped by what they're for. Each card
// says why it helps and has a small version for short or hard days.
//
// Written by hand, kept short. Minutes are padded on purpose: time blindness
// makes everyone's estimates too small.

import type { Purpose, RoutineStep, RoutineTier } from "./routine";
import { PURPOSES } from "./routine";

export interface PurposeInfo {
  label: string;
  /** What the group is for, shown above its cards. */
  why: string;
}

export const PURPOSE_INFO: Record<Purpose, PurposeInfo> = {
  body: { label: "Body", why: "Fuel, water, meds. Everything else runs on these." },
  clean: { label: "Clean", why: "Feeling fresh makes facing people easier." },
  dressed: { label: "Dressed", why: "Ready to be seen, ready to go." },
  carry: { label: "Carry", why: "What you need with you, sorted before the rush." },
  head: { label: "Head", why: "Know what's coming, so it can't ambush you." },
};

export interface StarterCard {
  id: string;
  name: string;
  purpose: Purpose;
  why: string;
  minutes: number;
  tier: Exclude<RoutineTier, "keystone">;
  small?: { name: string; minutes: number };
  /** Where it sits in an ordinary morning (lower is earlier). */
  order: number;
  /** Linked (↳) when it lands straight after one of these. */
  after?: string[];
  /** Left out when this card is picked too: the other one already covers it. */
  coveredBy?: string;
}

export const STARTER_CARDS: StarterCard[] = [
  // body
  {
    id: "water",
    order: 10,
    name: "Drink a glass of water",
    purpose: "body",
    why: "You wake up dry. Ten seconds, and it's a win before anything else.",
    minutes: 2,
    tier: "essential",
  },
  {
    id: "meds",
    order: 15,
    name: "Take morning meds",
    purpose: "body",
    why: "Only if you take a dose in the morning. Other times go in Settings, and Today mentions them then.",
    minutes: 2,
    tier: "essential",
  },
  {
    id: "eat",
    order: 60,
    name: "Eat something",
    purpose: "body",
    why: "Running on empty makes every step after this one harder.",
    minutes: 15,
    tier: "essential",
    small: { name: "Something in hand: banana, toast, a bar", minutes: 3 },
  },
  {
    id: "outside",
    order: 75,
    name: "Step outside for a minute",
    purpose: "body",
    why: "Morning light helps set your body clock and lifts your mood a little.",
    minutes: 3,
    tier: "optional",
  },
  // clean
  {
    id: "shower",
    order: 30,
    name: "Shower",
    purpose: "clean",
    why: "Wakes you up properly. On a bad day, the small version does most of the job.",
    minutes: 20,
    tier: "essential",
    small: { name: "Wash face and pits", minutes: 4 },
  },
  {
    id: "face",
    order: 32,
    name: "Wash face",
    purpose: "clean",
    why: "Cold water on your face is the fastest way to feel awake.",
    coveredBy: "shower",
    minutes: 3,
    tier: "essential",
  },
  {
    id: "teeth",
    order: 40,
    name: "Brush teeth",
    purpose: "clean",
    why: "Two minutes, and you feel less grim around people.",
    minutes: 3,
    tier: "essential",
  },
  {
    id: "bed",
    order: 20,
    name: "Make the bed",
    purpose: "clean",
    why: "One finished thing early. Also makes it harder to get back in.",
    minutes: 2,
    tier: "optional",
    small: { name: "Pull the duvet straight", minutes: 1 },
  },
  // dressed
  {
    id: "dressed",
    order: 50,
    name: "Get dressed",
    purpose: "dressed",
    why: "Clothes tell your brain the day has started. Pyjamas say otherwise.",
    minutes: 10,
    tier: "essential",
    small: { name: "Yesterday's clothes, if they're fine", minutes: 3 },
    after: ["shower", "face", "teeth"],
  },
  {
    id: "hair",
    order: 55,
    name: "Hair and face, how you like it",
    purpose: "dressed",
    why: "Looking how you want to look makes walking in easier.",
    minutes: 10,
    tier: "optional",
    small: { name: "Quick brush", minutes: 2 },
    after: ["dressed"],
  },
  // carry
  {
    id: "bag",
    order: 90,
    name: "Pack your bag",
    purpose: "carry",
    why: "Done now, it's not a hunt at the door.",
    minutes: 5,
    tier: "essential",
    small: { name: "Phone, keys, wallet in one pocket", minutes: 1 },
  },
  {
    id: "lunch",
    order: 70,
    name: "Make something to take",
    purpose: "carry",
    why: "Future you, at 1pm, will be glad.",
    minutes: 10,
    tier: "optional",
    small: { name: "Grab something from the cupboard", minutes: 2 },
  },
  // head
  {
    id: "today",
    order: 80,
    name: "Look at today's plan",
    purpose: "head",
    why: "Knowing what's coming takes the dread out of it. One look, not a deep dive.",
    minutes: 2,
    tier: "essential",
  },
  {
    id: "messages",
    order: 85,
    name: "One pass of messages",
    purpose: "head",
    why: "Once, so it doesn't nag all morning. Then close it.",
    minutes: 10,
    tier: "optional",
    small: { name: "Only check for anything urgent", minutes: 2 },
  },
];

/** A first chain is a short one. More can come once these stick. */
export const STARTER_SOFT_MAX = 6;

/** A step the user wrote themselves. */
export interface CustomPick {
  name: string;
  purpose: Purpose;
  minutes: number;
  small?: { name: string; minutes: number };
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "step"
  );
}

/** Turn a card into a routine step. */
export function stepFromCard(card: StarterCard, tier: RoutineTier = card.tier): RoutineStep {
  return {
    id: card.id,
    name: card.name,
    minutes: card.minutes,
    tier,
    purpose: card.purpose,
    why: card.why,
    ...(card.small ? { small: card.small.name, smallMinutes: card.small.minutes } : {}),
  };
}

/** Where a step you wrote yourself goes: after the cards for the same purpose. */
const PURPOSE_ORDER: Record<Purpose, number> = { body: 16, clean: 45, dressed: 58, carry: 91, head: 86 };

/**
 * Build a first chain from what was picked, in the order an ordinary morning
 * goes: water, wash, teeth, dressed, eat, bag by the door. A card another one
 * covers (a face wash when there's a shower) is left out. A step that lands
 * straight after one it belongs with is linked. At most one keystone.
 */
export function buildChain(
  cardIds: string[],
  custom: CustomPick[] = [],
  keystone?: string | null,
): RoutineStep[] {
  const picked = new Set(cardIds);
  const cards = STARTER_CARDS.filter((c) => picked.has(c.id) && !(c.coveredBy && picked.has(c.coveredBy)));

  const placed: { step: RoutineStep; order: number; after?: string[] }[] = [];
  const used = new Set<string>();
  for (const c of cards) {
    placed.push({ step: stepFromCard(c), order: c.order, after: c.after });
    used.add(c.id);
  }
  custom
    .filter((p) => p.name.trim())
    .forEach((p, i) => {
      let id = slug(p.name);
      let n = 2;
      while (used.has(id)) id = `${slug(p.name)}-${n++}`;
      used.add(id);
      placed.push({
        order: PURPOSE_ORDER[p.purpose] + i / 100,
        step: {
          id,
          name: p.name.trim(),
          minutes: p.minutes,
          tier: "essential",
          purpose: p.purpose,
          why: PURPOSE_INFO[p.purpose].why,
          ...(p.small && p.small.name.trim() && p.small.minutes < p.minutes
            ? { small: p.small.name.trim(), smallMinutes: p.small.minutes }
            : {}),
        },
      });
    });

  placed.sort((a, b) => a.order - b.order);
  const out = placed.map(({ step, after }, i) =>
    i > 0 && after?.includes(placed[i - 1].step.id) ? { ...step, linked: true } : step,
  );
  const k = keystone ? out.find((s) => s.id === keystone) : undefined;
  if (k) k.tier = "keystone";
  return out;
}

/** Cards not already in a chain, matched by id or by name. */
export function cardsNotIn(chain: RoutineStep[]): StarterCard[] {
  const ids = new Set(chain.map((s) => s.id));
  const names = new Set(chain.map((s) => s.name.trim().toLowerCase()));
  return STARTER_CARDS.filter((c) => !ids.has(c.id) && !names.has(c.name.toLowerCase()));
}
