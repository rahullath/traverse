import type { APIRoute } from "astro";
import { createServerClient } from "../../../lib/supabase/server";
import { createPlanBuilderService } from "../../../lib/daily-plan/plan-builder";
import {
  deleteDailyPlan,
  deleteExitTimesByPlan,
  deleteTimeBlocksByPlan,
  getDailyPlanByDateWithBlocks,
} from "../../../lib/daily-plan/database";
import type { PlanInput } from "../../../types/daily-plan";
import type { Location } from "../../../types/uk-student-travel";

/**
 * POST /api/daily-plan/generate
 *
 * Generate a daily plan based on wake time, sleep time, and energy state
 *
 * Requirements: 1.1, 1.2, 1.3, 8.4
 *
 * Requirement 8.4: Accept wake time from form and use planStart = max(wakeTime, now)
 * The plan builder handles the planStart calculation internally.
 */
export const POST: APIRoute = async ({ request, cookies }) => {
  let requestPlanDate = new Date();
  requestPlanDate.setHours(0, 0, 0, 0);

  try {
    const supabase = createServerClient(cookies);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parse request body
    const body = await request.json();

    // Validate required fields
    if (!body.wakeTime || !body.sleepTime || !body.energyState) {
      return new Response(
        JSON.stringify({
          error: "Missing required fields",
          details: "wakeTime, sleepTime, and energyState are required",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Validate energy state
    if (!["low", "medium", "high"].includes(body.energyState)) {
      return new Response(
        JSON.stringify({
          error: "Invalid energy state",
          details: "energyState must be one of: low, medium, high",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Parse dates
    const wakeTime = new Date(body.wakeTime);
    const sleepTimeRaw = new Date(body.sleepTime);
    // "YYYY-MM-DD" is a calendar day, not an instant: read it as that day in
    // UTC so a client's timezone offset can't shift it by one.
    const date =
      typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? new Date(`${body.date}T00:00:00Z`)
        : body.date
          ? new Date(body.date)
          : new Date();

    // Validate dates
    if (isNaN(wakeTime.getTime()) || isNaN(sleepTimeRaw.getTime())) {
      return new Response(
        JSON.stringify({
          error: "Invalid date format",
          details: "wakeTime and sleepTime must be valid ISO date strings",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const sleepTime = new Date(sleepTimeRaw);
    if (sleepTime <= wakeTime) {
      // Allow overnight sleep windows (sleep after midnight of the next day).
      sleepTime.setDate(sleepTime.getDate() + 1);
    }

    if (sleepTime <= wakeTime) {
      return new Response(
        JSON.stringify({
          error: "Invalid time range",
          details: "sleepTime must be after wakeTime (same day or next day)",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Normalize date to day boundary for stable per-day uniqueness handling.
    date.setUTCHours(0, 0, 0, 0);
    requestPlanDate = new Date(date);

    const parseManualAnchor = (rawValue: unknown) => {
      if (!rawValue || typeof rawValue !== "object") return null;
      const manualAnchor = rawValue as Record<string, unknown>;
      const title =
        typeof manualAnchor.title === "string" ? manualAnchor.title.trim() : "";
      const startTime =
        typeof manualAnchor.start_time === "string"
          ? new Date(manualAnchor.start_time)
          : null;
      const endTime =
        typeof manualAnchor.end_time === "string"
          ? new Date(manualAnchor.end_time)
          : null;

      if (
        !title ||
        !startTime ||
        !endTime ||
        Number.isNaN(startTime.getTime()) ||
        Number.isNaN(endTime.getTime()) ||
        endTime <= startTime
      ) {
        return null;
      }

      const anchorTypeRaw =
        typeof manualAnchor.anchor_type === "string"
          ? manualAnchor.anchor_type
          : "other";
      const allowedAnchorTypes = [
        "class",
        "seminar",
        "workshop",
        "appointment",
        "other",
      ];
      const anchorType = allowedAnchorTypes.includes(anchorTypeRaw)
        ? anchorTypeRaw
        : "other";
      const maxLateMinutesRaw =
        typeof manualAnchor.max_late_minutes === "number"
          ? manualAnchor.max_late_minutes
          : typeof manualAnchor.max_late_minutes === "string"
            ? Number(manualAnchor.max_late_minutes)
            : 0;
      const maxLateMinutes = Number.isFinite(maxLateMinutesRaw)
        ? Math.min(240, Math.max(0, Math.round(maxLateMinutesRaw)))
        : 0;
      const locationLabel =
        typeof manualAnchor.location_label === "string"
          ? manualAnchor.location_label.trim()
          : typeof manualAnchor.location === "string"
            ? manualAnchor.location.trim()
            : "";
      const locationTravelMinutesRaw =
        typeof manualAnchor.location_travel_minutes === "number"
          ? manualAnchor.location_travel_minutes
          : typeof manualAnchor.location_travel_minutes === "string"
            ? Number(manualAnchor.location_travel_minutes)
            : null;
      const locationTravelMinutes =
        locationTravelMinutesRaw === null || !Number.isFinite(locationTravelMinutesRaw)
          ? null
          : Math.min(480, Math.max(0, Math.round(locationTravelMinutesRaw)));
      const departureSlots = Array.isArray(manualAnchor.departure_slots)
        ? manualAnchor.departure_slots
            .filter((slot) => typeof slot === "string")
            .map((slot) => (slot as string).trim())
            .filter((slot) => /^([01]\d|2[0-3]):[0-5]\d$/.test(slot))
        : [];

      return {
        title,
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        location:
          typeof manualAnchor.location === "string"
            ? manualAnchor.location
            : null,
        anchor_type: anchorType,
        must_attend: manualAnchor.must_attend !== false,
        notes:
          typeof manualAnchor.notes === "string" ? manualAnchor.notes : null,
        location_label: locationLabel || null,
        max_late_minutes: maxLateMinutes,
        location_travel_minutes: locationTravelMinutes,
        departure_slots: departureSlots,
        usual_anchor_id:
          typeof manualAnchor.usual_anchor_id === "string" &&
          /^[0-9a-f-]{36}$/i.test(manualAnchor.usual_anchor_id)
            ? manualAnchor.usual_anchor_id
            : null,
      };
    };

    // One or more anchors for the day. `manualAnchor` (single) is still accepted.
    const MAX_ANCHORS_PER_DAY = 12;
    const rawAnchors: unknown[] = Array.isArray(body.manualAnchors)
      ? body.manualAnchors
      : body.manualAnchor
        ? [body.manualAnchor]
        : [];
    const parsedManualAnchors = rawAnchors
      .slice(0, MAX_ANCHORS_PER_DAY)
      .map(parseManualAnchor)
      .filter((a): a is NonNullable<ReturnType<typeof parseManualAnchor>> => a !== null);

    // A link to the usual week is kept only for the user's own usual anchors.
    const usualIds = [...new Set(parsedManualAnchors.map((a) => a.usual_anchor_id).filter(Boolean))] as string[];
    if (usualIds.length) {
      const { data: ownUsual } = await (supabase as any)
        .from("usual_anchors")
        .select("id")
        .eq("user_id", user.id)
        .in("id", usualIds);
      const own = new Set((ownUsual ?? []).map((r: { id: string }) => r.id));
      for (const a of parsedManualAnchors) if (a.usual_anchor_id && !own.has(a.usual_anchor_id)) a.usual_anchor_id = null;
    }

    // Replace existing plan for the same user/day (idempotent regenerate behavior).
    const existingPlan = await getDailyPlanByDateWithBlocks(
      supabase,
      user.id,
      date,
    );
    if (existingPlan) {
      await deleteExitTimesByPlan(supabase, existingPlan.id);
      await deleteTimeBlocksByPlan(supabase, existingPlan.id);
      await deleteDailyPlan(supabase, existingPlan.id);
    }

    // The chain builder defines the day's single manual anchor: rebuilding
    // replaces earlier ones instead of stacking a chain per attempt. With no
    // anchor (gentle start) it clears them. Calendar anchors are untouched.
    if (body.replaceManualAnchors === true) {
      const { error: clearError } = await supabase
        .from("manual_anchors")
        .delete()
        .eq("user_id", user.id)
        .eq("anchor_date", date.toISOString().split("T")[0]);
      if (clearError && clearError.code !== "42P01") throw clearError;
    }

    // Manual anchor insertion (for no-calendar users and custom anchors).
    for (const parsedManualAnchor of parsedManualAnchors) {
      const anchorDate = date.toISOString().split("T")[0];
      const { data: existingManualAnchor, error: manualAnchorReadError } =
        await supabase
          .from("manual_anchors")
          .select("id")
          .eq("user_id", user.id)
          .eq("anchor_date", anchorDate)
          .eq("title", parsedManualAnchor.title)
          .eq("start_time", parsedManualAnchor.start_time)
          .eq("end_time", parsedManualAnchor.end_time)
          .maybeSingle();

      if (manualAnchorReadError) {
        throw manualAnchorReadError;
      }

      if (!existingManualAnchor) {
        // departure_slots and location_travel_minutes are stored on
        // location_travel_profiles, not manual_anchors — omit them here.
        const {
          departure_slots: _ds,
          location_travel_minutes: _ltm,
          usual_anchor_id: usualAnchorId,
          ...manualAnchorCoreFields
        } = parsedManualAnchor;

        const manualAnchorInsertPayload = {
          user_id: user.id,
          anchor_date: anchorDate,
          ...manualAnchorCoreFields,
          ...(usualAnchorId ? { usual_anchor_id: usualAnchorId } : {}),
        } as any;

        let { error: manualAnchorError } = await supabase
          .from("manual_anchors")
          .insert(manualAnchorInsertPayload);

        if (
          manualAnchorError &&
          (manualAnchorError.message.includes("location_label") ||
            manualAnchorError.message.includes("max_late_minutes") ||
            manualAnchorError.message.includes("location_travel_minutes") ||
            manualAnchorError.message.includes("departure_slots"))
        ) {
          const { location_label, max_late_minutes, ...legacyPayload } =
            manualAnchorInsertPayload;
          const retry = await supabase.from("manual_anchors").insert(legacyPayload);
          manualAnchorError = retry.error;
        }

        if (manualAnchorError) {
          throw manualAnchorError;
        }
      }

      if (
        parsedManualAnchor.location_label &&
        parsedManualAnchor.location_travel_minutes !== null
      ) {
        const normalizedLabel = parsedManualAnchor.location_label
          .trim()
          .toLowerCase()
          .replace(/\s+/g, " ");

        if (normalizedLabel) {
          const { error: profileError } = await supabase
            .from("location_travel_profiles")
            .upsert(
              {
                user_id: user.id,
                label: parsedManualAnchor.location_label,
                normalized_label: normalizedLabel,
                travel_minutes: parsedManualAnchor.location_travel_minutes,
                departure_slots: parsedManualAnchor.departure_slots || [],
                active: true,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id,normalized_label" },
            );

          if (profileError && profileError.code !== "42P01") {
            console.warn(
              "Failed to upsert location travel profile from manual anchor:",
              profileError.message,
            );
          }
        }
      }
    }

    // Create plan input
    const planInput: PlanInput = {
      userId: user.id,
      date,
      wakeTime,
      sleepTime,
      energyState: body.energyState,
      // Plan sent its list and it was empty: "nothing fixed" means nothing,
      // not "whatever is on the calendar".
      useCalendar: !(body.replaceManualAnchors === true && parsedManualAnchors.length === 0),
    };

    // Get current location (default to Birmingham city center if not provided)
    const parsedCurrentLocation = body.currentLocation as
      | Partial<Location>
      | undefined;
    const hasCoordinates =
      Array.isArray(parsedCurrentLocation?.coordinates) &&
      parsedCurrentLocation.coordinates.length === 2 &&
      parsedCurrentLocation.coordinates.every(
        (value) => typeof value === "number" && Number.isFinite(value),
      );

    const currentLocation: Location = hasCoordinates
      ? {
          name: parsedCurrentLocation?.name || "Home",
          coordinates: parsedCurrentLocation!.coordinates as [number, number],
          type: parsedCurrentLocation?.type || "home",
          address: parsedCurrentLocation?.address,
        }
      : {
          name: "Home",
          address: "Birmingham, UK",
          coordinates: [52.4862, -1.8904],
          type: "home",
        };

    // Generate plan
    const planBuilderService = createPlanBuilderService(supabase);
    const plan = await planBuilderService.generateDailyPlan(
      planInput,
      currentLocation,
    );

    return new Response(JSON.stringify({ plan }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error generating daily plan:", error);

    const errorCode = (error as any)?.code;
    // Supabase errors are plain objects, not Error instances.
    const errorMessage =
      error instanceof Error
        ? error.message
        : typeof (error as any)?.message === "string"
          ? (error as any).message
          : String(error);

    // Duplicate insert race protection: return existing winner plan instead of failing.
    if (
      errorCode === "23505" ||
      errorMessage.includes("duplicate") ||
      errorMessage.includes("unique")
    ) {
      try {
        const supabase = createServerClient(cookies);
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          const retryDelays = [50, 100, 150];
          for (let index = 0; index < retryDelays.length; index++) {
            const existingPlan = await getDailyPlanByDateWithBlocks(
              supabase,
              user.id,
              requestPlanDate,
            );
            if (existingPlan) {
              return new Response(JSON.stringify({ plan: existingPlan }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }
            await new Promise((resolve) =>
              setTimeout(resolve, retryDelays[index]),
            );
          }
        }
      } catch (lookupError) {
        console.error(
          "Failed to fetch existing plan after duplicate error:",
          lookupError,
        );
      }
    }

    return new Response(
      JSON.stringify({
        error: "Failed to generate plan",
        details: errorMessage || "Unknown error",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
};
