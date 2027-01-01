// Adapter: today's persisted time_blocks → engine input.
//
// The plan builder lays out one full prep chain per anchor, so a day with two
// anchors has "Shower" twice. The engine's model is different: personal steps
// (shower, feed cat, brush) happen once a day — the activation chain — and
// only exit-gate steps belong to a specific anchor. This adapter converts.
//
// Travel, buffer, meal and recovery blocks are not steps. Travel becomes the
// anchor's travel time; the rest is free time, which the engine reports as
// slack instead of a block.

import type { TimeBlock } from '@/types/daily-plan';
import type { Anchor, AnchorKind, Step, Tier } from './types';
import { MARGIN_BY_ENERGY } from '@/lib/chains/margin';

const KINDS: AnchorKind[] = ['class', 'seminar', 'workshop', 'appointment', 'other'];
const isKind = (v: unknown): v is AnchorKind => KINDS.includes(v as AnchorKind);

export interface FromBlocksOptions {
  /** user_preferences.keystone_activity, e.g. "shower". Matched by name. */
  keystone?: string | null;
}

const toDate = (v: Date | string) => (v instanceof Date ? v : new Date(v));
const norm = (s: string) => s.trim().toLowerCase();

function roleOf(b: TimeBlock): string | undefined {
  return b.metadata?.role?.type ?? b.metadata?.commitment_envelope?.envelope_type;
}

/** The check at the door, in plain words (older plans stored "Exit Readiness Check"). */
export const GATE_NAME = 'Check you have everything';
export const GATE_WHY = 'Keys, phone, wallet, whatever you need there. A few seconds at the door saves going back.';

function isAnchorBlock(b: TimeBlock): boolean {
  return roleOf(b) === 'anchor' || b.metadata?.commitment_envelope?.envelope_type === 'anchor';
}

function isStepBlock(b: TimeBlock): boolean {
  // Travel and recovery carry role "chain-step" too, but they're not steps.
  const envelope = b.metadata?.commitment_envelope?.envelope_type;
  if (envelope && envelope !== 'prep') return false;
  if (b.activityType === 'travel' || b.activityType === 'buffer') return false;
  const role = roleOf(b);
  if (role === 'chain-step' || role === 'exit-gate' || role === 'prep') return true;
  // Wake-ramp blocks carry no chain role.
  return !role && b.activityType === 'routine';
}

/** One of the user's own chain steps, not the check at the door. */
export function isPersonalStepBlock(b: TimeBlock): boolean {
  const id = b.metadata?.template_step_id;
  return !!id && id !== 'leave' && roleOf(b) !== 'exit-gate' && isStepBlock(b);
}

function anchorKey(b: TimeBlock): string {
  return b.metadata?.anchor_id ?? b.activityId ?? b.id;
}

function minutesOf(b: TimeBlock): number {
  const m = Math.round((toDate(b.endTime).getTime() - toDate(b.startTime).getTime()) / 60_000);
  return Math.max(1, m);
}

function matchesKeystone(name: string, keystone?: string | null): boolean {
  if (!keystone) return false;
  const k = norm(keystone);
  return k.length > 0 && norm(name).includes(k);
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

export function inputFromTimeBlocks(
  blocks: TimeBlock[],
  options: FromBlocksOptions = {},
): { anchors: Anchor[]; steps: Step[] } {
  const sorted = [...blocks].sort(
    (a, b) => toDate(a.startTime).getTime() - toDate(b.startTime).getTime() || a.sequenceOrder - b.sequenceOrder,
  );

  // Anchors, with travel taken from the chain's timing signals or travel block.
  const anchors: Anchor[] = [];
  for (const b of sorted) {
    if (!isAnchorBlock(b) || b.status === 'skipped') continue;
    const id = anchorKey(b);
    if (anchors.some(a => a.id === id)) continue;
    const travelBlock = sorted.find(
      t => t.metadata?.commitment_envelope?.envelope_type === 'travel_there' && anchorKey(t) === id,
    );
    const travel = b.metadata?.timing_signals?.travel_duration_minutes ?? (travelBlock ? minutesOf(travelBlock) : 0);
    const maxLate =
      b.metadata?.timing_signals?.max_late_minutes ??
      b.metadata?.anchor_constraints?.max_late_minutes ??
      b.metadata?.max_late_minutes ??
      0;
    anchors.push({
      id,
      title: b.metadata?.anchor_title ?? b.activityName,
      start: toDate(b.startTime),
      end: toDate(b.endTime),
      travelMinutes: Math.max(0, travel),
      maxLateMinutes: Math.max(0, maxLate),
      ...(isKind(b.metadata?.anchor_type) ? { kind: b.metadata!.anchor_type as AnchorKind } : {}),
      ...(b.metadata?.anchor_soft === true ? { soft: true } : {}),
    });
  }
  // The chain runs once, before the first anchor, and keeps the spare time the
  // user asked for on Plan. Read it from the plan, so both screens agree.
  const first = anchors[0];
  if (first) {
    const leave = new Date(first.start.getTime() - first.travelMinutes * 60_000);
    first.spareMinutes = Math.min(MARGIN_BY_ENERGY.low, spareBeforeLeaving(sorted.filter(isStepBlock), leave));
  }
  const anchorIds = new Set(anchors.map(a => a.id));

  // Steps. Personal steps are kept once per day (first occurrence, and done if
  // any occurrence is done). Exit-gate steps stay tied to their anchor.
  const steps: Step[] = [];
  const personalByName = new Map<string, Step>();
  const gateIdsByAnchor = new Map<string, string[]>();
  const blockIdByTemplateId = new Map<string, string>();
  const pendingAfter = new Map<Step, string[]>();

  for (const b of sorted) {
    if (!isStepBlock(b)) continue;
    // "Leave house" was a 0-minute step; leaving is the leave-by time itself.
    if (b.metadata?.template_step_id === 'leave' || /^leave (the )?house$/i.test(b.activityName.trim())) continue;
    const role = roleOf(b);
    const done = b.status === 'completed';
    const skipped = b.status === 'skipped';
    const declared = b.metadata?.step_tier;
    const keystone =
      declared === 'keystone' ||
      (!declared && (b.metadata?.triage?.is_keystone === true || matchesKeystone(b.activityName, options.keystone)));
    const tier: Tier = keystone
      ? 'keystone'
      : declared
        ? declared
        : role === 'exit-gate' || b.metadata?.role?.required || b.activityType === 'routine'
          ? 'essential'
          : 'optional';

    if (role === 'exit-gate') {
      const aId = anchorKey(b);
      if (!anchorIds.has(aId)) continue; // anchor skipped or gone
      const generic = /exit readiness/i.test(b.activityName);
      steps.push({
        id: b.id,
        name: generic ? GATE_NAME : b.activityName,
        minutes: minutesOf(b),
        tier,
        anchorId: aId,
        done,
        skipped,
        gate: true,
        why: GATE_WHY,
      });
      gateIdsByAnchor.set(aId, [...(gateIdsByAnchor.get(aId) ?? []), b.id]);
      continue;
    }

    const key = norm(b.activityName);
    const existing = personalByName.get(key);
    if (existing) {
      // A later chain's copy of a step already in the day's activation chain.
      if (done) existing.done = true;
      continue;
    }
    const step: Step = { id: b.id, name: b.activityName, minutes: minutesOf(b), tier, done, skipped };
    const why = b.metadata?.step_why;
    if (why) step.why = why;
    const small = b.metadata?.step_small;
    const smallMinutes = b.metadata?.step_small_minutes;
    if (small && typeof smallMinutes === 'number' && smallMinutes < step.minutes) {
      step.small = { name: small, minutes: Math.max(1, smallMinutes) };
    }
    personalByName.set(key, step);
    steps.push(step);
    const templateId = b.metadata?.template_step_id;
    if (templateId) blockIdByTemplateId.set(templateId, b.id);
    if (b.metadata?.step_after?.length) pendingAfter.set(step, b.metadata.step_after);
  }

  // Order rules from the routine ("needs the one above"), resolved to step ids.
  for (const [step, templateIds] of pendingAfter) {
    const ids = templateIds.map(t => blockIdByTemplateId.get(t)).filter((id): id is string => !!id);
    if (ids.length) step.after = ids;
  }

  // Leaving comes last: an anchor's exit gate waits for the activation chain.
  const personalIds = steps.filter(s => !s.anchorId).map(s => s.id);
  for (const s of steps) {
    if (s.anchorId) s.after = personalIds;
  }


  return { anchors, steps };
}
