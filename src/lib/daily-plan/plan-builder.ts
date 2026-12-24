// Plan builder: anchors + chains, nothing else.
//
// A plan is the day's anchors and the chain of steps toward each one. It does
// not fill the rest of the day with focus blocks, meals, buffers or "rest" —
// free time is free time, and the now engine (src/lib/now) decides what to
// show at any moment. See docs/ARCHITECTURE_V3.md.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Location } from "../../types/uk-student-travel";
import type {
  CreateDailyPlan,
  DailyPlan,
  PlanInput,
} from "../../types/daily-plan";
import {
  createDailyPlan,
  createTimeBlocks,
  getDailyPlanByDateWithBlocks,
} from "./database";
import { attachTimingSignalsToTimeBlocks } from "./time-signals";
import { AnchorService } from "../anchors/anchor-service";
import { ChainGenerator } from "../chains/chain-generator";
import {
  chainBlocksForPlan,
  parseChainPreferences,
  roundUpTo5Minutes,
  type ChainPreferences,
} from "./plan-blocks";
import { fetchActiveTravelProfiles } from "../travel/location-travel-profiles";
import { marginFor } from "../chains/margin";

export { carryOverStatus, chainBlocksForPlan, parseChainPreferences } from "./plan-blocks";

export class PlanBuilderService {
  private anchorService = new AnchorService();
  private chainGenerator = new ChainGenerator();

  constructor(private supabase: SupabaseClient<any, any, any>) {}

  private async loadChainPreferences(
    userId: string,
  ): Promise<ChainPreferences> {
    const { data, error } = await this.supabase
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.warn(
        "[Plan Builder] Couldn't load chain preferences, using defaults:",
        error.message,
      );
    }
    return parseChainPreferences(error ? null : data?.preferences);
  }

  async generateDailyPlan(
    input: PlanInput,
    currentLocation: Location,
  ): Promise<DailyPlan> {
    const planStart = new Date(
      Math.max(
        input.wakeTime.getTime(),
        roundUpTo5Minutes(new Date()).getTime(),
      ),
    );

    const [anchors, prefs, locationTravelProfiles] = await Promise.all([
      this.anchorService.getAnchorsForDate(
        input.date,
        input.userId,
        this.supabase,
        { calendar: input.useCalendar !== false },
      ),
      this.loadChainPreferences(input.userId),
      fetchActiveTravelProfiles(this.supabase, input.userId),
    ]);

    const chains = await this.chainGenerator.generateChainsForDate(anchors, {
      userId: input.userId,
      date: input.date,
      wakeTime: input.wakeTime,
      sleepTime: input.sleepTime,
      planStart,
      currentTime: planStart,
      allowNoAnchorFallback: true,
      chainStepOverrides: prefs.overrides,
      chainCustomSteps: prefs.customSteps,
      chainRoutine: prefs.routine,
      locationTravelProfiles,
      marginMinutes: marginFor(input.energyState),
      config: { currentLocation },
    });

    const planData: CreateDailyPlan = {
      user_id: input.userId,
      plan_date: input.date.toISOString().split("T")[0],
      wake_time: input.wakeTime.toISOString(),
      sleep_time: input.sleepTime.toISOString(),
      energy_state: input.energyState,
      status: "active",
      generated_after_now: planStart.getTime() > input.wakeTime.getTime(),
      plan_start: planStart.toISOString(),
    };
    const plan = await createDailyPlan(this.supabase, planData);

    const rows = chainBlocksForPlan(chains, plan.id, this.chainGenerator);
    const created = rows.length
      ? await createTimeBlocks(this.supabase, rows)
      : [];

    const complete = await getDailyPlanByDateWithBlocks(
      this.supabase,
      input.userId,
      input.date,
    );
    if (!complete) throw new Error("Failed to fetch created plan");

    // Link in-memory chain steps to their persisted blocks.
    const blockIdByStep = new Map<string, string>();
    for (const b of created) {
      const stepId = (b.metadata as any)?.step_id ?? (b.metadata as any)?.stepId;
      if (typeof stepId === "string") blockIdByStep.set(stepId, b.id);
    }
    for (const chain of chains) {
      for (const step of chain.steps) {
        const id = blockIdByStep.get(step.step_id);
        if (id) step.metadata = { ...(step.metadata || {}), time_block_id: id };
      }
    }

    (complete as any).chains = chains;
    complete.timeBlocks = attachTimingSignalsToTimeBlocks(
      complete.timeBlocks || [],
    );
    return complete;
  }
}

export function createPlanBuilderService(
  supabase: SupabaseClient<any, any, any>,
): PlanBuilderService {
  return new PlanBuilderService(supabase);
}
