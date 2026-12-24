// The user's routine → engine steps, for days with no generated plan.
// Done/skipped state comes from the device (see local-store), because there
// are no time_blocks to mark.

import type { RoutineStep } from '@/lib/chains/routine';
import { routineAfter } from '@/lib/chains/routine';
import type { Step } from './types';

export const ROUTINE_STEP_PREFIX = 'routine:';

export function stepsFromRoutine(
  routine: RoutineStep[],
  marks: { done?: string[]; skipped?: string[] } = {},
): Step[] {
  const after = routineAfter(routine);
  const done = new Set(marks.done ?? []);
  const skipped = new Set(marks.skipped ?? []);
  const id = (s: string) => `${ROUTINE_STEP_PREFIX}${s}`;
  return routine.map(s => ({
    id: id(s.id),
    name: s.name,
    minutes: Math.max(1, s.minutes),
    tier: s.tier,
    after: after.get(s.id)?.map(id),
    done: done.has(id(s.id)),
    skipped: skipped.has(id(s.id)),
    ...(s.why ? { why: s.why } : {}),
    ...(s.small != null && s.smallMinutes != null && s.smallMinutes < s.minutes
      ? { small: { name: s.small, minutes: Math.max(1, s.smallMinutes) } }
      : {}),
  }));
}
