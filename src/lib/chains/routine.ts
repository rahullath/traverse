// The user's own chain: one ordered list of steps they edit in Plan.
//
// It replaces the per-anchor-type templates' personal steps. Each step has a
// tier (keystone / needed / optional) and can be linked to the step above it
// ("needs the one before"). Unlinked steps float: the order is the usual
// order, not a rule. Anchor-specific steps (the exit gate) still come from the
// template, so every anchor keeps its own leaving check.
//
// Stored in user_preferences.preferences.chain_routine (jsonb, no migration).

import type { ChainStep, ChainTemplate } from "./types";
import { CHAIN_TEMPLATES } from "./templates";

export type RoutineTier = "keystone" | "essential" | "optional";

/** What a step is for. Every step in a chain serves one of these. */
export type Purpose = "body" | "clean" | "dressed" | "carry" | "head";
export const PURPOSES: Purpose[] = ["body", "clean", "dressed", "carry", "head"];

export interface RoutineStep {
  id: string;
  name: string;
  minutes: number;
  tier: RoutineTier;
  /** True when this step must come after the step above it. */
  linked?: boolean;
  /** What it's for. */
  purpose?: Purpose;
  /** Why it's in the chain, in a sentence. */
  why?: string;
  /** The smaller version for short or hard days, e.g. "Wash face" for a shower. */
  small?: string;
  smallMinutes?: number;
}

export const ROUTINE_LIMITS = {
  maxSteps: 30,
  maxName: 60,
  maxMinutes: 240,
  maxWhy: 160,
} as const;

/** Template steps that belong to the anchor, not to the person. */
const ANCHOR_STEP_IDS = new Set(["exit-gate"]);
/** Template steps the routine makes redundant (travel says when you leave). */
const DROPPED_STEP_IDS = new Set(["leave"]);

const TIERS: RoutineTier[] = ["keystone", "essential", "optional"];

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "step"
  );
}

/**
 * Validate and normalise untrusted input. Returns null when the input is not a
 * usable routine; otherwise a clean copy (ids unique, one keystone at most,
 * the first step never linked).
 */
export function parseRoutine(raw: unknown): RoutineStep[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length > ROUTINE_LIMITS.maxSteps) return null;

  const out: RoutineStep[] = [];
  const seen = new Set<string>();
  let keystoneSeen = false;

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const r = entry as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name || name.length > ROUTINE_LIMITS.maxName) return null;
    const minutes = typeof r.minutes === "number" ? Math.round(r.minutes) : NaN;
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > ROUTINE_LIMITS.maxMinutes) return null;

    let tier: RoutineTier = TIERS.includes(r.tier as RoutineTier) ? (r.tier as RoutineTier) : "essential";
    if (tier === "keystone") {
      if (keystoneSeen) tier = "essential";
      keystoneSeen = true;
    }

    let id = typeof r.id === "string" && /^[a-z0-9-]{1,48}$/.test(r.id) ? r.id : slug(name);
    if (ANCHOR_STEP_IDS.has(id) || DROPPED_STEP_IDS.has(id)) id = `${id}-mine`;
    let n = 2;
    const base = id;
    while (seen.has(id)) id = `${base}-${n++}`;
    seen.add(id);

    const step: RoutineStep = { id, name, minutes, tier, linked: out.length > 0 && r.linked === true };
    if (PURPOSES.includes(r.purpose as Purpose)) step.purpose = r.purpose as Purpose;
    const why = typeof r.why === "string" ? r.why.trim() : "";
    if (why) step.why = why.slice(0, ROUTINE_LIMITS.maxWhy);
    // A small version only counts when it's actually smaller.
    const small = typeof r.small === "string" ? r.small.trim().slice(0, ROUTINE_LIMITS.maxName) : "";
    const smallMinutes = typeof r.smallMinutes === "number" ? Math.round(r.smallMinutes) : NaN;
    if (small && Number.isFinite(smallMinutes) && smallMinutes >= 0 && smallMinutes < minutes) {
      step.small = small;
      step.smallMinutes = smallMinutes;
    }
    out.push(step);
  }
  return out;
}

/** A starting point built from the class template and the keystone preference. */
export function defaultRoutine(keystone?: string | null): RoutineStep[] {
  const k = keystone?.trim().toLowerCase();
  let keystoneUsed = false;
  return CHAIN_TEMPLATES.class.steps
    .filter((s) => !ANCHOR_STEP_IDS.has(s.id) && !DROPPED_STEP_IDS.has(s.id))
    .map((s) => {
      const isKeystone = !keystoneUsed && !!k && s.name.toLowerCase().includes(k);
      if (isKeystone) keystoneUsed = true;
      return {
        id: s.id,
        name: s.name,
        minutes: s.duration_estimate,
        tier: isKeystone ? "keystone" : s.is_required ? "essential" : "optional",
      };
    });
}

/** Ids of the steps each step must come after. */
export function routineAfter(routine: RoutineStep[]): Map<string, string[]> {
  const after = new Map<string, string[]>();
  routine.forEach((s, i) => {
    if (s.linked && i > 0) after.set(s.id, [routine[i - 1].id]);
  });
  return after;
}

export function routineMinutes(routine: RoutineStep[]): number {
  return routine.reduce((t, s) => t + s.minutes, 0);
}

/**
 * Swap a template's personal steps for the user's routine, keeping the
 * anchor's own steps (exit gate) at the end.
 */
export function applyRoutine(template: ChainTemplate, routine: RoutineStep[]): ChainTemplate {
  const after = routineAfter(routine);
  const personal: ChainStep[] = routine.map((s) => ({
    id: s.id,
    name: s.name,
    duration_estimate: s.minutes,
    is_required: s.tier !== "optional",
    can_skip_when_late: s.tier === "optional",
    tier: s.tier,
    after: after.get(s.id),
    ...(s.why ? { why: s.why } : {}),
    ...(s.small != null && s.smallMinutes != null ? { small: s.small, small_minutes: s.smallMinutes } : {}),
  }));
  const anchorSteps = template.steps.filter((s) => ANCHOR_STEP_IDS.has(s.id));
  return { ...template, steps: [...personal, ...anchorSteps] };
}
