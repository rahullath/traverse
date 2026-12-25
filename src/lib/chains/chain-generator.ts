// Chain-Based Execution Engine (V2) - Chain Generator

import { v4 as uuidv4 } from "uuid";
import type {
  ExecutionChain,
  ChainStepInstance,
  CommitmentEnvelope,
  ChainTemplate,
  ChainStep,
} from "./types";
import type { Anchor } from "../anchors/types";
import type { TimeBlock, TimeBlockMetadata } from "../../types/daily-plan";
import { getChainTemplate, CHAIN_TEMPLATES } from "./templates";
import { TravelService } from "../uk-student/travel-service";
import type {
  Location,
  TravelConditions,
  TravelPreferences,
} from "../../types/uk-student-travel";
import { DEFAULT_GATE_CONDITIONS } from "./exit-gate";
import {
  applyChainStepOverrides,
  type ChainCustomStep,
  type ChainStepOverrides,
} from "./step-customization";
import type { LocationTravelProfile } from "../travel/location-travel-profiles";
import { applyRoutine, type RoutineStep } from "./routine";
import {
  normalizeLocationLabel,
  selectDepartureSlotForAnchor,
  shouldSuppressTravel,
} from "../travel/location-travel-profiles";

/**
 * Chain Generator Configuration
 */
export interface ChainGeneratorConfig {
  currentLocation: Location;
  userEnergy?: number; // 1-5 scale, defaults to 3
  weather?: {
    temperature: number;
    condition: "sunny" | "cloudy" | "rainy" | "stormy" | "snowy";
    windSpeed: number;
    humidity: number;
    precipitation: number;
    visibility: number;
    timestamp: Date;
  };
}

/**
 * Chain Generator Options
 */
export interface ChainGeneratorOptions {
  userId: string;
  date: Date;
  wakeTime?: Date;
  sleepTime?: Date;
  planStart?: Date;
  currentTime?: Date;
  allowNoAnchorFallback?: boolean;
  chainStepOverrides?: ChainStepOverrides;
  chainCustomSteps?: ChainCustomStep[];
  /** The user's own chain (Plan → your chain). Replaces template personal steps. */
  chainRoutine?: RoutineStep[] | null;
  locationTravelProfiles?: Map<string, LocationTravelProfile>;
  /** Spare minutes between the first chain and leaving (from Plan's energy question). */
  marginMinutes?: number;
  config: ChainGeneratorConfig;
}

/**
 * Constants
 */
const CHAIN_COMPLETION_BUFFER_MINUTES = 45; // Margin between the first chain and leaving
/** Stay out between two anchors in the same place unless the gap is this much longer than a round trip. */
const STAY_OUT_MARGIN_MINUTES = 60;
const DEFAULT_TRAVEL_DURATION_MINUTES = 30; // Fallback travel duration
const PREP_DURATION_MINUTES = 15; // Default prep time
const PREP_DURATION_SEMINAR_MINUTES = 25; // Extended prep for seminars/workshops
const RECOVERY_SHORT_MINUTES = 10; // Recovery after short anchors (< 2 hours)
const RECOVERY_LONG_MINUTES = 20; // Recovery after long anchors (>= 2 hours)

interface TravelPlan {
  duration: number;
  fallbackUsed: boolean;
  suppressTravel: boolean;
  selectedDepartureTime?: Date;
  selectedDepartureSlot?: string;
  nextFeasibleSlot?: string;
  profileLabel?: string;
  source: "profile" | "service" | "fallback" | "suppressed";
}

/**
 * Chain Generator
 *
 * Generates execution chains from anchors by working backward from anchor start time.
 * Creates commitment envelopes (prep, travel_there, anchor, travel_back, recovery).
 *
 * Requirements: 4.1, 4.2, 7.1, 7.2, 7.3, 7.4, 12.1, 12.2, 12.3, 12.4, 12.5
 */
export class ChainGenerator {
  private travelService: TravelService;

  constructor() {
    this.travelService = new TravelService();
  }

  /**
   * Generate execution chains for all anchors on a given date
   *
   * @param anchors - Array of anchors to generate chains for
   * @param options - Generation options (userId, date, config)
   * @returns Array of execution chains
   *
   * Requirements: 7.1, 7.2, 7.3, 7.4, 8.2, 8.3, 8.4, 8.5, 12.1, 12.2, 12.5
   */
  async generateChainsForDate(
    anchors: Anchor[],
    options: ChainGeneratorOptions,
  ): Promise<ExecutionChain[]> {
    const chains: ExecutionChain[] = [];

    if (anchors.length === 0 && options.allowNoAnchorFallback !== false) {
      try {
        const fallbackAnchor = this.createFallbackAnchor(options);
        const chain = await this.generateChainForAnchor(
          fallbackAnchor,
          options,
        );
        chain.metadata = {
          ...(chain.metadata || {}),
          no_calendar_fallback: true,
        };
        return [chain];
      } catch (error) {
        console.error(
          "[Chain Generator] Failed to generate fallback chain:",
          error,
        );
        return [];
      }
    }

    if (anchors.length === 0) {
      return [];
    }

    // One day, in order. The personal chain happens once, before the first
    // anchor; later anchors only need the exit gate and the trip.
    const sorted = [...anchors].sort((a, b) => a.start.getTime() - b.start.getTime());
    const travelPlans = await Promise.all(sorted.map(a => this.getTravelPlan(a, options)));

    // Two anchors in the same place, close together: stay out instead of
    // going home and straight back.
    const stayOutAfter = new Set<number>();
    for (let i = 1; i < sorted.length; i++) {
      const prev = travelPlans[i - 1];
      const cur = travelPlans[i];
      if (prev.suppressTravel || cur.suppressTravel) continue;
      const samePlace =
        normalizeLocationLabel(sorted[i - 1].location_label || sorted[i - 1].location) ===
        normalizeLocationLabel(sorted[i].location_label || sorted[i].location);
      const gapMinutes = (sorted[i].start.getTime() - sorted[i - 1].end.getTime()) / 60_000;
      if (samePlace && gapMinutes < prev.duration + cur.duration + STAY_OUT_MARGIN_MINUTES) {
        stayOutAfter.add(i - 1);
      }
    }

    for (let i = 0; i < sorted.length; i++) {
      const anchor = sorted[i];
      try {
        const chain = await this.generateChainForAnchor(anchor, options, {
          firstOfDay: i === 0,
          travelPlan: travelPlans[i],
          alreadyThere: stayOutAfter.has(i - 1),
          stayOut: stayOutAfter.has(i),
        });
        chains.push(chain);
      } catch (error) {
        console.error(`Failed to generate chain for anchor ${anchor.id}:`, error);
        // Continue with other anchors even if one fails
      }
    }

    return chains;
  }

  /**
   * Generate execution chain for a single anchor
   *
   * @param anchor - Anchor to generate chain for
   * @param options - Generation options
   * @returns Execution chain
   *
   * Requirements: 7.1, 7.2, 7.3, 7.4, 12.2, 12.3, 12.4, Design - Error Handling - Chain Generation Failures
   * Requirements: 18.5 - Log chain generation steps
   */
  private async generateChainForAnchor(
    anchor: Anchor,
    options: ChainGeneratorOptions,
    day: {
      /** The first anchor of the day gets the user's whole chain. */
      firstOfDay: boolean;
      travelPlan?: TravelPlan;
      /** Coming straight from the previous anchor in the same place. */
      alreadyThere?: boolean;
      /** Staying out for the next anchor: no trip home after this one. */
      stayOut?: boolean;
    } = { firstOfDay: true },
  ): Promise<ExecutionChain> {

    const travelPlan = day.travelPlan ?? (await this.getTravelPlan(anchor, options));
    // Minutes of travel to get there today (0 when already there).
    const travelDuration = day.alreadyThere || travelPlan.suppressTravel ? 0 : travelPlan.duration;


    // Calculate Chain Completion Deadline
    // The first chain of the day keeps a margin before leaving; later ones
    // end right at the leave time (the gate is the last thing before the door).
    const chainCompletionDeadline = day.firstOfDay
      ? this.calculateChainCompletionDeadline(
          anchor,
          travelDuration,
          day.alreadyThere ? undefined : travelPlan.selectedDepartureTime,
          options.marginMinutes,
        )
      : day.alreadyThere || !travelPlan.selectedDepartureTime
        ? new Date(anchor.start.getTime() - travelDuration * 60_000)
        : new Date(travelPlan.selectedDepartureTime);


    // Load chain template for anchor type (with fallback handling)
    // Requirements: Design - Error Handling - Chain Generation Failures
    const baseTemplate = getChainTemplate(anchor.type);
    const fullTemplate =
      options.chainRoutine && options.chainRoutine.length > 0
        ? applyRoutine(baseTemplate, options.chainRoutine)
        : applyChainStepOverrides(
            baseTemplate,
            options.chainStepOverrides,
            options.chainCustomSteps || [],
          );
    const template = day.firstOfDay
      ? travelDuration > 0
        ? fullTemplate
        : withoutLeaving(fullTemplate, anchor)
      : laterAnchorTemplate(fullTemplate, anchor, travelDuration > 0);
    const templateFallbackUsed = !CHAIN_TEMPLATES[anchor.type];

    if (templateFallbackUsed) {
      console.warn(
        `[Chain Generator] Using fallback template for anchor type "${anchor.type}" (anchor: ${anchor.id})`,
      );
    }


    // Generate backward chain from deadline
    const chainSteps = this.generateBackwardChain(
      anchor,
      template,
      chainCompletionDeadline,
      travelDuration,
    );


    // Generate commitment envelope
    const commitmentEnvelope = this.generateCommitmentEnvelope(
      anchor,
      chainSteps,
      travelPlan.duration,
      travelPlan,
      { skipThere: !!day.alreadyThere, skipBack: !!day.stayOut },
    );


    // Create execution chain
    const chain: ExecutionChain = {
      chain_id: uuidv4(),
      anchor_id: anchor.id,
      anchor,
      chain_completion_deadline: chainCompletionDeadline,
      steps: chainSteps,
      commitment_envelope: commitmentEnvelope,
      status: "pending",
      // Add metadata for template fallback
      // Requirements: Design - Error Handling - Chain Generation Failures
      metadata: templateFallbackUsed
        ? {
            template_fallback: true,
            original_anchor_type: anchor.type,
            fallback_template: "other",
          }
        : undefined,
    };


    return chain;
  }

  /**
   * Calculate Chain Completion Deadline
   *
   * Formula: anchor.start - travel_duration - 45 minutes
   *
   * @param anchor - Anchor to calculate deadline for
   * @param travelDuration - Travel duration in minutes
   * @returns Chain completion deadline
   *
   * Requirements: 4.1
   */
  calculateChainCompletionDeadline(
    anchor: Anchor,
    travelDuration: number,
    selectedDepartureTime?: Date,
    marginMinutes: number = CHAIN_COMPLETION_BUFFER_MINUTES,
  ): Date {
    if (selectedDepartureTime) {
      return new Date(selectedDepartureTime);
    }

    const totalMinutes = travelDuration + Math.max(0, marginMinutes);
    return new Date(anchor.start.getTime() - totalMinutes * 60 * 1000);
  }

  /**
   * Generate backward chain from Chain Completion Deadline
   *
   * Works backward from deadline, assigning start/end times to each step.
   *
   * @param anchor - Anchor for the chain
   * @param template - Chain template
   * @param deadline - Chain completion deadline
   * @param travelDuration - Travel duration in minutes
   * @returns Array of chain step instances
   *
   * Requirements: 4.2, 12.3, 12.4
   */
  private generateBackwardChain(
    anchor: Anchor,
    template: ChainTemplate,
    deadline: Date,
    travelDuration: number,
  ): ChainStepInstance[] {
    const chainId = uuidv4();
    const steps: ChainStepInstance[] = [];

    // Start from deadline and work backward
    let currentTime = new Date(deadline);

    // Process template steps in reverse order
    for (let i = template.steps.length - 1; i >= 0; i--) {
      const templateStep = template.steps[i];

      // Calculate step times
      const endTime = new Date(currentTime);
      const startTime = new Date(
        currentTime.getTime() - templateStep.duration_estimate * 60 * 1000,
      );

      // Create chain step instance
      const step: ChainStepInstance = {
        step_id: uuidv4(),
        chain_id: chainId,
        name: templateStep.name,
        start_time: startTime,
        end_time: endTime,
        duration: templateStep.duration_estimate,
        is_required: templateStep.is_required,
        can_skip_when_late: templateStep.can_skip_when_late,
        status: "pending",
        role: templateStep.id === "exit-gate" ? "exit-gate" : "chain-step",
        metadata: {
          template_step_id: templateStep.id,
          ...(templateStep.tier ? { step_tier: templateStep.tier } : {}),
          ...(templateStep.after?.length ? { step_after: templateStep.after } : {}),
          ...(templateStep.why ? { step_why: templateStep.why } : {}),
          ...(templateStep.small != null && templateStep.small_minutes != null
            ? { step_small: templateStep.small, step_small_minutes: templateStep.small_minutes }
            : {}),
          ...(templateStep.tier === "keystone" ? { triage: { is_keystone: true } } : {}),
        },
      };

      steps.unshift(step); // Add to beginning since we're working backward
      currentTime = startTime; // Move backward in time
    }

    return steps;
  }

  /**
   * Generate commitment envelope (prep, travel_there, anchor, travel_back, recovery)
   *
   * @param anchor - Anchor for the envelope
   * @param chainSteps - Chain steps (for timing)
   * @param travelDuration - Travel duration in minutes
   * @param travelFallbackUsed - Whether travel service fallback was used
   * @returns Commitment envelope
   *
   * Requirements: 7.1, 7.2, 7.3, 7.4, 12.4, Design - Error Handling - Travel Service Failures
   */
  private generateCommitmentEnvelope(
    anchor: Anchor,
    chainSteps: ChainStepInstance[],
    travelDuration: number,
    travelPlan: TravelPlan,
    legs: { skipThere: boolean; skipBack: boolean } = { skipThere: false, skipBack: false },
  ): CommitmentEnvelope {
    const envelopeId = uuidv4();
    const chainId = chainSteps[0]?.chain_id || uuidv4();

    // Calculate prep block (all chain steps before travel)
    const firstStep = chainSteps[0];
    const lastStep = chainSteps[chainSteps.length - 1];
    const prepStart = firstStep.start_time;
    const prepEnd = lastStep.end_time;

    const prep: ChainStepInstance = {
      step_id: uuidv4(),
      chain_id: chainId,
      name: "Preparation",
      start_time: prepStart,
      end_time: prepEnd,
      duration: Math.round(
        (prepEnd.getTime() - prepStart.getTime()) / (60 * 1000),
      ),
      is_required: true,
      can_skip_when_late: false,
      status: "pending",
      role: "chain-step",
    };

    const travelMetadata: Record<string, any> = {
      travel_profile: {
        label: travelPlan.profileLabel || anchor.location_label || anchor.location,
        source: travelPlan.source,
        selected_slot: travelPlan.selectedDepartureSlot,
        next_feasible_slot: travelPlan.nextFeasibleSlot,
        suppress_travel: travelPlan.suppressTravel,
        used_slots: Boolean(travelPlan.selectedDepartureSlot),
      },
    };

    if (travelPlan.fallbackUsed) {
      travelMetadata.fallback_used = true;
      travelMetadata.fallback_reason = "Travel service unavailable";
    }

    // Each leg can be skipped on its own (staying out between anchors).
    const noThere = travelPlan.suppressTravel || legs.skipThere;
    const noBack = travelPlan.suppressTravel || legs.skipBack;
    const legMetadata = (skipped: boolean) => ({
      ...travelMetadata,
      travel_profile: { ...travelMetadata.travel_profile, suppress_travel: skipped },
      ...(skipped && !travelPlan.suppressTravel ? { stay_out: true } : {}),
    });

    // Leave at the real leave time: arrival minus travel (or the chosen
    // departure slot). Any margin sits before this, not inside the trip.
    const travelThereStart = noThere
      ? new Date(anchor.start)
      : travelPlan.selectedDepartureTime
        ? new Date(travelPlan.selectedDepartureTime)
        : new Date(anchor.start.getTime() - travelDuration * 60 * 1000);
    const travelThereEnd = noThere
      ? new Date(anchor.start)
      : new Date(travelThereStart.getTime() + travelDuration * 60 * 1000);

    const travelThere: ChainStepInstance = {
      step_id: uuidv4(),
      chain_id: chainId,
      name: noThere
        ? `No travel needed for ${anchor.title}`
        : "Travel to " + anchor.title,
      start_time: travelThereStart,
      end_time: travelThereEnd,
      duration: noThere ? 0 : travelDuration,
      is_required: true,
      can_skip_when_late: false,
      status: "pending",
      role: "chain-step",
      metadata: legMetadata(noThere),
    };

    // Calculate anchor block
    const maxLateMinutes = Math.max(0, Number(anchor.max_late_minutes || 0));
    const anchorBlock: ChainStepInstance = {
      step_id: uuidv4(),
      chain_id: chainId,
      name: anchor.title,
      start_time: anchor.start,
      end_time: anchor.end,
      duration: Math.round(
        (anchor.end.getTime() - anchor.start.getTime()) / (60 * 1000),
      ),
      is_required: true,
      can_skip_when_late: false,
      status: "pending",
      role: "anchor",
      metadata: {
        anchor_constraints: {
          max_late_minutes: maxLateMinutes,
          strict_by_default: maxLateMinutes === 0,
        },
        travel_profile: {
          label: travelPlan.profileLabel || anchor.location_label || anchor.location,
          source: travelPlan.source,
        },
      },
    };

    const travelBackStart = new Date(anchor.end);
    const travelBackEnd = noBack
      ? new Date(anchor.end)
      : new Date(travelBackStart.getTime() + travelDuration * 60 * 1000);

    const travelBack: ChainStepInstance = {
      step_id: uuidv4(),
      chain_id: chainId,
      name: noBack
        ? `No return travel for ${anchor.title}`
        : "Travel from " + anchor.title,
      start_time: travelBackStart,
      end_time: travelBackEnd,
      duration: noBack ? 0 : travelDuration,
      is_required: true,
      can_skip_when_late: false,
      status: "pending",
      role: "chain-step",
      metadata: legMetadata(noBack),
    };

    // Calculate recovery buffer (duration based on anchor length)
    const anchorDurationMinutes = Math.round(
      (anchor.end.getTime() - anchor.start.getTime()) / (60 * 1000),
    );
    const recoveryDuration =
      anchorDurationMinutes >= 120
        ? RECOVERY_LONG_MINUTES
        : RECOVERY_SHORT_MINUTES;

    const recoveryStart = travelBackEnd;
    const recoveryEnd = new Date(
      recoveryStart.getTime() + recoveryDuration * 60 * 1000,
    );

    const recovery: ChainStepInstance = {
      step_id: uuidv4(),
      chain_id: chainId,
      name: "Recovery",
      start_time: recoveryStart,
      end_time: recoveryEnd,
      duration: recoveryDuration,
      is_required: true,
      can_skip_when_late: false,
      status: "pending",
      role: "recovery",
    };

    return {
      envelope_id: envelopeId,
      prep,
      travel_there: travelThere,
      anchor: anchorBlock,
      travel_back: travelBack,
      recovery,
    };
  }

  /**
   * Resolve travel plan for an anchor.
   *
   * Priority:
   * 1. Suppress travel for home/same-location anchors
   * 2. User profile by location label
   * 3. Travel service
   * 4. Conservative fallback
   */
  private async getTravelPlan(
    anchor: Anchor,
    options: ChainGeneratorOptions,
  ): Promise<TravelPlan> {
    const destinationLabel = anchor.location_label || anchor.location || "";
    const currentLocationLabel = options.config.currentLocation?.name;
    const normalizedDestination = normalizeLocationLabel(destinationLabel);
    const effectiveDeadline = new Date(
      anchor.start.getTime() + Math.max(0, Number(anchor.max_late_minutes || 0)) * 60_000,
    );

    if (shouldSuppressTravel(destinationLabel, currentLocationLabel)) {
      return {
        duration: 0,
        fallbackUsed: false,
        suppressTravel: true,
        profileLabel: destinationLabel || "Home",
        source: "suppressed",
      };
    }

    const profile = normalizedDestination
      ? options.locationTravelProfiles?.get(normalizedDestination)
      : undefined;

    if (profile) {
      const travelMinutes = Math.max(0, Number(profile.travel_minutes || 0));
      const slotSelection = selectDepartureSlotForAnchor(
        anchor.start,
        effectiveDeadline,
        travelMinutes,
        profile.departure_slots,
        options.currentTime || options.planStart,
      );

      return {
        duration: travelMinutes,
        fallbackUsed: false,
        suppressTravel: travelMinutes === 0,
        selectedDepartureTime: slotSelection.selectedSlotTime || undefined,
        selectedDepartureSlot: slotSelection.selectedSlotLabel || undefined,
        nextFeasibleSlot: slotSelection.nextFeasibleSlotLabel || undefined,
        profileLabel: profile.label,
        source: "profile",
      };
    }

    if (!anchor.location) {
      return {
        duration: DEFAULT_TRAVEL_DURATION_MINUTES,
        fallbackUsed: false,
        suppressTravel: false,
        profileLabel: destinationLabel || undefined,
        source: "fallback",
      };
    }

    try {
      // Convert anchor location string to Location object
      // For now, we'll use a simple conversion. In production, this would
      // geocode the address or look up the location in a database.
      const destinationLocation: Location = {
        name: anchor.location,
        coordinates: [52.4508, -1.9305], // Default to Birmingham city center
        type: "other",
        address: anchor.location,
      };

      // Build travel conditions
      const conditions: TravelConditions = {
        weather: options.config.weather || this.getDefaultWeather(),
        userEnergy: options.config.userEnergy || 3,
        timeConstraints: {
          departure: new Date(anchor.start.getTime() - 60 * 60 * 1000), // 1 hour before
          arrival: anchor.start,
          flexibility: 15, // 15 minutes flexibility
        },
      };

      // Build travel preferences (use defaults)
      const preferences: TravelPreferences = {
        preferredMethod: "mixed",
        maxWalkingDistance: 1500, // 1.5km
        weatherThreshold: {
          minTemperature: 0,
          maxWindSpeed: 30,
          maxPrecipitation: 10,
        },
        fitnessLevel: "medium",
        budgetConstraints: {
          dailyLimit: 500, // £5
          weeklyLimit: 2000, // £20
        },
        timePreferences: {
          bufferTime: 10,
          maxTravelTime: 60,
        },
      };

      // Get optimal route from travel service
      const route = await this.travelService.getOptimalRoute(
        options.config.currentLocation,
        destinationLocation,
        conditions,
        preferences,
      );

      // Validate route duration
      if (!route.duration || route.duration <= 0) {
        console.warn(
          `[Chain Generator] Invalid travel duration (${route.duration}) for anchor ${anchor.id}, using fallback`,
        );
        return {
          duration: DEFAULT_TRAVEL_DURATION_MINUTES,
          fallbackUsed: true,
          suppressTravel: false,
          profileLabel: destinationLabel || undefined,
          source: "fallback",
        };
      }

      return {
        duration: route.duration,
        fallbackUsed: false,
        suppressTravel: false,
        profileLabel: destinationLabel || undefined,
        source: "service",
      };
    } catch (error) {
      // Travel Service Error Handling
      // Requirements: Design - Error Handling - Travel Service Failures
      console.error(
        `[Chain Generator] Travel service failed for anchor ${anchor.id}, using fallback duration:`,
        error,
      );
      console.error(`[Chain Generator] Error details:`, {
        anchorId: anchor.id,
        anchorLocation: anchor.location,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      });

      // Use fallback duration: 30 minutes (conservative estimate)
      // Mark travel block with metadata: fallback_used = true
      // UI will display: "Travel time estimated (service unavailable)"
      return {
        duration: DEFAULT_TRAVEL_DURATION_MINUTES,
        fallbackUsed: true,
        suppressTravel: false,
        profileLabel: destinationLabel || undefined,
        source: "fallback",
      };
    }
  }

  /**
   * Get default weather conditions
   */
  private getDefaultWeather() {
    return {
      temperature: 15,
      condition: "cloudy" as const,
      windSpeed: 10,
      humidity: 70,
      precipitation: 0,
      visibility: 10,
      timestamp: new Date(),
    };
  }

  private createFallbackAnchor(options: ChainGeneratorOptions): Anchor {
    const dateStart = new Date(options.date);
    dateStart.setHours(0, 0, 0, 0);

    const wakeTime = options.wakeTime
      ? new Date(options.wakeTime)
      : new Date(dateStart.getTime() + 7 * 60 * 60 * 1000);

    const baselineCandidates = [wakeTime.getTime()];
    if (options.planStart)
      baselineCandidates.push(new Date(options.planStart).getTime());
    baselineCandidates.push(Date.now());

    const baseline = new Date(Math.max(...baselineCandidates));

    let anchorStart = new Date(baseline.getTime() + 120 * 60000);
    if (options.sleepTime) {
      const sleepTime = new Date(options.sleepTime);
      const latestReasonableStart = new Date(sleepTime.getTime() - 90 * 60000);
      if (anchorStart > latestReasonableStart) {
        anchorStart = new Date(
          Math.max(
            baseline.getTime() + 30 * 60000,
            latestReasonableStart.getTime(),
          ),
        );
      }
    }

    let anchorEnd = new Date(anchorStart.getTime() + 60 * 60000);
    if (options.sleepTime) {
      const sleepTime = new Date(options.sleepTime);
      if (anchorEnd > sleepTime) {
        anchorEnd = new Date(
          Math.max(anchorStart.getTime() + 30 * 60000, sleepTime.getTime()),
        );
      }
    }

    // Must be a real UUID: it is persisted to time_blocks.activity_id (uuid).
    const anchorId = crypto.randomUUID();

    return {
      id: anchorId,
      title: "Home Focus Session",
      start: anchorStart,
      end: anchorEnd,
      type: "other",
      must_attend: false,
      calendar_event_id: anchorId,
    };
  }

  /**
   * Convert chain steps to TimeBlocks with chain metadata
   *
   * This method adds chain semantics to TimeBlocks without schema changes.
   *
   * @param chain - Execution chain to convert
   * @param planId - Plan ID for the TimeBlocks
   * @param locationState - Current location state ('at_home' | 'not_home')
   * @returns Array of TimeBlocks with chain metadata
   *
   * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 18.1, 18.2, 18.3, 18.4
   */
  convertChainToTimeBlocks(
    chain: ExecutionChain,
    planId: string,
    locationState: "at_home" | "not_home" = "at_home",
  ): Omit<TimeBlock, "id" | "createdAt" | "updatedAt">[] {
    const timeBlocks: Omit<TimeBlock, "id" | "createdAt" | "updatedAt">[] = [];
    let sequenceOrder = 1;
    const maxLateMinutes = Math.max(0, Number(chain.anchor.max_late_minutes || 0));
    const effectiveArrivalDeadline = new Date(
      chain.anchor.start.getTime() + maxLateMinutes * 60_000,
    );
    const selectedSlot =
      typeof chain.commitment_envelope.travel_there.metadata?.travel_profile
        ?.selected_slot === "string"
        ? chain.commitment_envelope.travel_there.metadata?.travel_profile
            ?.selected_slot
        : undefined;
    const nextFeasibleSlot =
      typeof chain.commitment_envelope.travel_there.metadata?.travel_profile
        ?.next_feasible_slot === "string"
        ? chain.commitment_envelope.travel_there.metadata?.travel_profile
            ?.next_feasible_slot
        : undefined;
    const timingSignals = {
      suggested_start_by: chain.commitment_envelope.prep.start_time.toISOString(),
      ready_to_leave_by:
        chain.commitment_envelope.travel_there.start_time.toISOString(),
      anchor_at: chain.commitment_envelope.anchor.start_time.toISOString(),
      effective_arrival_deadline: effectiveArrivalDeadline.toISOString(),
      max_late_minutes: maxLateMinutes,
      travel_duration_minutes: chain.commitment_envelope.travel_there.duration,
      selected_departure_slot: selectedSlot,
      next_feasible_departure_slot: nextFeasibleSlot,
    };

    // Convert chain steps to TimeBlocks
    for (const step of chain.steps) {
      const metadata: TimeBlockMetadata = {
        // Chain semantics
        // Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
        role: {
          type: step.role,
          required: step.is_required,
          chain_id: chain.chain_id,
        },

        // Chain linkage
        // Requirements: 18.1, 18.2
        chain_id: chain.chain_id,
        step_id: step.step_id,
        anchor_id: chain.anchor_id,
        anchor_title: chain.anchor.title,
        anchor_start: chain.anchor.start.toISOString(),
        anchor_end: chain.anchor.end.toISOString(),
        anchor_location: chain.anchor.location,
        anchor_type: chain.anchor.type,
        ...(chain.anchor.must_attend === false ? { anchor_soft: true } : {}),
        commitment_envelope: {
          envelope_id: chain.commitment_envelope.envelope_id,
          envelope_type: "prep",
        },
        timing_signals: timingSignals,
        anchor_constraints: {
          max_late_minutes: maxLateMinutes,
          strict_by_default: maxLateMinutes === 0,
        },

        // Location state
        // Requirements: 18.3
        location_state: locationState,
      };

      // Add gate conditions for exit-gate steps
      if (step.role === "exit-gate") {
        metadata.role!.gate_conditions = DEFAULT_GATE_CONDITIONS.map(
          (condition) => ({
            ...condition,
          }),
        );
      }

      // Add step metadata (fallback info if present)
      if (step.metadata) {
        Object.assign(metadata, step.metadata);
      }
      if (chain.metadata?.no_calendar_fallback === true) {
        metadata.no_calendar_fallback = true;
      }

      timeBlocks.push({
        planId,
        startTime: step.start_time,
        endTime: step.end_time,
        activityType: this.mapRoleToActivityType(step.role),
        activityName: step.name,
        activityId: chain.anchor_id,
        isFixed: true,
        sequenceOrder: sequenceOrder++,
        status: "pending",
        metadata,
      });
    }

    // Convert commitment envelope to TimeBlocks
    const envelope = chain.commitment_envelope;
    const envelopeSteps = [
      { step: envelope.travel_there, type: "travel_there" as const },
      { step: envelope.anchor, type: "anchor" as const },
      { step: envelope.travel_back, type: "travel_back" as const },
      { step: envelope.recovery, type: "recovery" as const },
    ].filter(({ step, type }) => {
      if (type !== "travel_there" && type !== "travel_back") return true;
      return !step.metadata?.travel_profile?.suppress_travel;
    });

    for (const { step, type } of envelopeSteps) {
      const isTravel = type === "travel_there" || type === "travel_back";
      const metadata: TimeBlockMetadata = {
        // Chain semantics
        role: {
          type: step.role,
          required: step.is_required,
          chain_id: chain.chain_id,
        },

        // Chain linkage
        chain_id: chain.chain_id,
        step_id: step.step_id,
        anchor_id: chain.anchor_id,
        anchor_title: chain.anchor.title,
        anchor_start: chain.anchor.start.toISOString(),
        anchor_end: chain.anchor.end.toISOString(),
        anchor_location: chain.anchor.location,
        anchor_type: chain.anchor.type,
        ...(chain.anchor.must_attend === false ? { anchor_soft: true } : {}),

        // Location state (travel and anchor are not_home, others depend on context)
        location_state:
          type === "travel_there" || type === "anchor" || type === "travel_back"
            ? "not_home"
            : "at_home",

        // Commitment envelope tracking
        // Requirements: 18.4
        commitment_envelope: {
          envelope_id: envelope.envelope_id,
          envelope_type: type,
        },
        timing_signals: timingSignals,
        anchor_constraints: {
          max_late_minutes: maxLateMinutes,
          strict_by_default: maxLateMinutes === 0,
        },
      };

      // Add step metadata (fallback info if present)
      if (step.metadata) {
        Object.assign(metadata, step.metadata);
      }
      if (chain.metadata?.no_calendar_fallback === true) {
        metadata.no_calendar_fallback = true;
      }

      timeBlocks.push({
        planId,
        startTime: step.start_time,
        endTime: step.end_time,
        activityType: isTravel ? "travel" : this.mapRoleToActivityType(step.role),
        activityName: step.name,
        activityId: chain.anchor_id,
        isFixed: true,
        sequenceOrder: sequenceOrder++,
        status: "pending",
        metadata,
      });
    }

    return timeBlocks;
  }

  /**
   * Map chain step role to activity type
   */
  private mapRoleToActivityType(
    role: ChainStepInstance["role"],
  ): TimeBlock["activityType"] {
    switch (role) {
      case "anchor":
        return "commitment";
      case "chain-step":
        return "routine";
      case "exit-gate":
        return "routine";
      case "recovery":
        return "buffer";
      default:
        return "routine";
    }
  }
}

/**
 * What a later anchor in the day needs: the exit gate before a trip, or a
 * single "ready for" moment when there's no trip. The personal chain has
 * already happened before the first anchor.
 */
function laterAnchorTemplate(template: ChainTemplate, anchor: Anchor, travels: boolean): ChainTemplate {
  const gate = template.steps.find(s => s.id === "exit-gate");
  const step: ChainStep = travels
    ? gate ?? { id: "exit-gate", name: "Exit gate: keys, phone, meds", duration_estimate: 5, is_required: true, can_skip_when_late: false }
    : { id: "ready-for-anchor", name: `Ready for ${anchor.title}`, duration_estimate: 5, is_required: true, can_skip_when_late: false };
  return { ...template, steps: [{ ...step, after: undefined }] };
}

/** Nobody leaves for a call at home: the exit gate becomes "ready for". */
function withoutLeaving(template: ChainTemplate, anchor: Anchor): ChainTemplate {
  return {
    ...template,
    steps: template.steps.map(s => (s.id === "exit-gate" ? { ...s, name: `Ready for ${anchor.title}` } : s)),
  };
}

// Export singleton instance
export const chainGenerator = new ChainGenerator();
