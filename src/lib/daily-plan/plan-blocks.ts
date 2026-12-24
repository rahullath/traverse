// Pure parts of plan building: which chain blocks to persist, how to read
// chain preferences, and how to carry done/skipped across a regeneration.
// No Supabase here, so it is cheap to import and to test.

import type { CreateTimeBlock, TimeBlock } from "../../types/daily-plan";
import type { ChainGenerator } from "../chains/chain-generator";
import type { ExecutionChain } from "../chains/types";
import type {
  ChainCustomStep,
  ChainStepOverrides,
} from "../chains/step-customization";
import { parseRoutine, type RoutineStep } from "../chains/routine";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asUuid(id: string | null | undefined): string | undefined {
  return id && UUID_RE.test(id) ? id : undefined;
}

export function roundUpTo5Minutes(date: Date): Date {
  const d = new Date(date);
  const rem = d.getMinutes() % 5;
  if (rem !== 0) d.setMinutes(d.getMinutes() + (5 - rem));
  d.setSeconds(0, 0);
  return d;
}

export interface ChainPreferences {
  routine: RoutineStep[] | null;
  overrides?: ChainStepOverrides;
  customSteps: ChainCustomStep[];
}

/** Read the chain-related preferences from a `user_preferences.preferences` blob. */
export function parseChainPreferences(raw: unknown): ChainPreferences {
  const prefs =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  let overrides: ChainStepOverrides | undefined;
  const rawOverrides = prefs.chain_step_overrides;
  if (
    rawOverrides &&
    typeof rawOverrides === "object" &&
    !Array.isArray(rawOverrides)
  ) {
    const parsed: ChainStepOverrides = {};
    for (const [stepId, v] of Object.entries(
      rawOverrides as Record<string, unknown>,
    )) {
      if (!v || typeof v !== "object" || Array.isArray(v)) continue;
      const e = v as Record<string, unknown>;
      parsed[stepId] = {
        name: typeof e.name === "string" ? e.name : undefined,
        duration_estimate:
          typeof e.duration_estimate === "number"
            ? e.duration_estimate
            : undefined,
        disabled: e.disabled === true,
      };
    }
    if (Object.keys(parsed).length > 0) overrides = parsed;
  }

  const customSteps: ChainCustomStep[] = [];
  for (const v of Array.isArray(prefs.chain_custom_steps)
    ? prefs.chain_custom_steps
    : []) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id : "";
    const name = typeof r.name === "string" ? r.name : "";
    if (!id || !name) continue;
    customSteps.push({
      id,
      name,
      duration_estimate:
        typeof r.duration_estimate === "number" ? r.duration_estimate : 1,
      is_required: r.is_required !== false,
      can_skip_when_late: r.can_skip_when_late === true,
      insert_after_id:
        typeof r.insert_after_id === "string" ? r.insert_after_id : undefined,
    });
  }

  return { routine: parseRoutine(prefs.chain_routine), overrides, customSteps };
}

/**
 * Chain blocks to persist. A no-calendar fallback chain keeps only its steps:
 * the synthetic anchor and travel around it are not real. Recovery blocks are
 * never kept.
 */
export function chainBlocksForPlan(
  chains: ExecutionChain[],
  planId: string,
  generator: ChainGenerator,
): CreateTimeBlock[] {
  const rows: CreateTimeBlock[] = [];
  for (const chain of chains) {
    const fallback = chain.metadata?.no_calendar_fallback === true;
    for (const block of generator.convertChainToTimeBlocks(chain, planId)) {
      const envelope = block.metadata?.commitment_envelope?.envelope_type;
      // Recovery is free time, and free time isn't a block.
      if (envelope === "recovery" || block.metadata?.role?.type === "recovery") continue;
      if (
        fallback &&
        (envelope === "travel_there" ||
          envelope === "anchor" ||
          envelope === "travel_back")
      ) {
        continue;
      }

      const start = new Date(block.startTime);
      let end = new Date(block.endTime);
      let metadata = block.metadata as Record<string, any> | undefined;
      if (end.getTime() <= start.getTime()) {
        // Never persist an empty or inverted block.
        metadata = {
          ...(metadata || {}),
          auto_adjusted_invalid_time_range: true,
          original_end_time: end.toISOString(),
        };
        end = new Date(start.getTime() + 60_000);
      }

      rows.push({
        plan_id: planId,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        activity_type: block.activityType,
        activity_name: block.activityName,
        activity_id: asUuid(block.activityId),
        is_fixed: block.isFixed,
        sequence_order: rows.length + 1,
        status: block.status,
        skip_reason: block.skipReason,
        metadata,
      });
    }
  }
  return rows;
}

/** Identity of a block that survives regeneration: same step, same anchor. */
function stepKey(b: TimeBlock): string {
  const m = (b.metadata ?? {}) as Record<string, any>;
  const role = m.role?.type ?? m.commitment_envelope?.envelope_type ?? "";
  const step = m.template_step_id ?? b.activityName.trim().toLowerCase();
  // Personal steps happen once a day whichever chain they sit in; exit gates
  // and anchors belong to their anchor.
  const anchor =
    role === "chain-step" ? "" : (m.anchor_id ?? m.role?.anchor_id ?? "");
  return `${role}|${step}|${anchor}`;
}

/**
 * Statuses to carry from an old plan's done/skipped blocks to a regenerated
 * plan's blocks, matched by step rather than by start time.
 */
export function carryOverStatus(
  oldBlocks: TimeBlock[],
  newBlocks: TimeBlock[],
): Array<{ id: string; status: "completed" | "skipped" }> {
  const decided = new Map<string, "completed" | "skipped">();
  for (const b of oldBlocks) {
    if (b.status === "completed" || b.status === "skipped") {
      decided.set(stepKey(b), b.status);
    }
  }
  const out: Array<{ id: string; status: "completed" | "skipped" }> = [];
  for (const b of newBlocks) {
    const status = decided.get(stepKey(b));
    if (status && b.status !== status) out.push({ id: b.id, status });
  }
  return out;
}
