// A day is planned with the chain as it was then. If the user edits their
// chain afterwards, Today should show the edited one, not make them plan
// again: this swaps the planned steps for the current ones. What's already
// ticked stays ticked, and the chain still ends when it did.

import type { RoutineStep } from '@/lib/chains/routine';
import { routineAfter } from '@/lib/chains/routine';
import type { TimeBlock } from '@/types/daily-plan';
import { ROUTINE_STEP_PREFIX } from './from-routine';
import { isPersonalStepBlock } from './from-time-blocks';

const time = (v: Date | string) => new Date(v).getTime();
const norm = (s: string) => s.trim().toLowerCase();

export function withCurrentChain(
  blocks: TimeBlock[],
  chain: { steps: RoutineStep[]; updatedAt: string | null } | null,
  marks: { done?: string[]; skipped?: string[] } = {},
): TimeBlock[] {
  if (!chain?.updatedAt || chain.steps.length === 0) return blocks;
  const planned = blocks.filter(isPersonalStepBlock);
  if (planned.length === 0) return blocks;
  // Planned with this chain already (or we can't tell): nothing to swap.
  const plannedAt = Math.max(...planned.map(b => time(b.createdAt)));
  if (!(time(chain.updatedAt) > plannedAt)) return blocks;
  // Finished for the day: an edit now is for next time, not more to do today.
  if (planned.every(b => b.status === 'completed' || b.status === 'skipped')) return blocks;

  const after = routineAfter(chain.steps);
  const unused = new Set(planned);
  const matched = new Map<string, TimeBlock>();
  const take = (s: RoutineStep, same: (b: TimeBlock) => boolean) => {
    if (matched.has(s.id)) return;
    const b = [...unused].find(same);
    if (b) { matched.set(s.id, b); unused.delete(b); }
  };
  for (const s of chain.steps) take(s, b => b.metadata?.template_step_id === s.id);
  for (const s of chain.steps) take(s, b => norm(b.activityName) === norm(s.name));

  const model = planned[0];
  let end = Math.max(...planned.map(b => time(b.endTime)));
  const current: TimeBlock[] = [];
  for (const s of [...chain.steps].reverse()) {
    const old = matched.get(s.id);
    const id = old?.id ?? `${ROUTINE_STEP_PREFIX}${s.id}`;
    const start = end - Math.max(1, s.minutes) * 60_000;
    const status = old?.status
      ?? (marks.done?.includes(id) ? 'completed' : marks.skipped?.includes(id) ? 'skipped' : 'pending');
    current.unshift({
      ...(old ?? model),
      id,
      activityName: s.name,
      startTime: new Date(start),
      endTime: new Date(end),
      status,
      metadata: {
        ...(old ?? model).metadata,
        template_step_id: s.id,
        step_tier: s.tier,
        step_after: after.get(s.id),
        step_why: s.why,
        step_small: s.small,
        step_small_minutes: s.smallMinutes,
        triage: { ...(old ?? model).metadata?.triage, is_keystone: s.tier === 'keystone' },
      },
    } as TimeBlock);
    end = start;
  }

  const at = blocks.indexOf(planned[0]);
  const rest = blocks.filter(b => !planned.includes(b));
  return [...rest.slice(0, at), ...current, ...rest.slice(at)];
}
