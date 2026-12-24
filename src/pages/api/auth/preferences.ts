// src/pages/api/auth/preferences.ts - User Preferences Management API
import type { APIRoute } from "astro";
import { createServerAuth } from "../../../lib/auth/simple-multi-user";
import { parseRhythm } from "../../../lib/rhythm";
import { parseDoses } from "../../../lib/meds";

function getDefaultPreferences() {
  return {
    // Lamp (dark) is only ever a choice in Settings, stored as "lamp".
    theme: "light",
    accent_color: "#8b5cf6",
    enabled_modules: ["daily-plan", "calendar"],
    module_order: ["daily-plan", "calendar"],
    dashboard_layout: {},
    ai_personality: "professional",
    ai_proactivity_level: 3,
    data_retention_days: 365,
    share_analytics: false,
    show_completion_controls: false,
    show_recovery_blocks: true,
    enable_usage_analytics: false,
    keystone_activity: null,
    max_late_minutes_default: 0,
    strict_late_default: true,
  };
}

function normalizePreferencePayload(raw: unknown) {
  const record =
    raw && typeof raw === "object" ? (raw as Record<string, any>) : {};
  const defaults = getDefaultPreferences();
  const enabledModules = Array.isArray(record.enabled_modules)
    ? record.enabled_modules.filter(
        (value: unknown) => typeof value === "string",
      )
    : defaults.enabled_modules;
  const moduleOrder = Array.isArray(record.module_order)
    ? record.module_order.filter((value: unknown) => typeof value === "string")
    : enabledModules;

  return {
    ...defaults,
    ...record,
    enabled_modules: enabledModules,
    module_order: moduleOrder,
  };
}

export const GET: APIRoute = async ({ cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.getUser();

    if (!user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not authenticated",
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const preferences = await serverAuth.getUserPreferences(user.id);

    if (!preferences) {
      // Create default preferences for new user
      const defaultPrefs = await serverAuth.createDefaultPreferences(
        user.id,
        user.email,
      );

      return new Response(
        JSON.stringify({
          success: true,
          data: defaultPrefs,
          isNewUser: true,
        }),
        {
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: preferences,
        isNewUser: false,
      }),
      {
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error: any) {
    console.error("âŒ Get preferences error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || "Failed to get preferences",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.getUser();

    if (!user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not authenticated",
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const updates = await request.json();

    // Validate and sanitize updates
    const allowedFields = [
      "theme",
      "accent_color",
      "enabled_modules",
      "module_order",
      "dashboard_layout",
      "ai_personality",
      "ai_proactivity_level",
      "data_retention_days",
      "share_analytics",
      "onboarding_profile",
      "recalc_on_open",
      "show_completion_controls",
      "show_recovery_blocks",
      "enable_usage_analytics",
      "keystone_activity",
      "derived_planner_defaults",
      "onboarding_presets",
      "max_late_minutes_default",
      "strict_late_default",
      "motion",
      "density",
      "voice",
      "timeFormat",
      "anchorless",
      "phase2_eligible_at",
      "rhythm",
      "meds",
    ];

    // Your rhythm is validated, not stored as sent.
    if ("rhythm" in updates) {
      const rhythm = parseRhythm(updates.rhythm);
      if (!rhythm) {
        return new Response(JSON.stringify({ success: false, error: "Invalid rhythm" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      updates.rhythm = rhythm;
    }

    if ("meds" in updates) {
      const meds = parseDoses(updates.meds);
      if (!meds) {
        return new Response(JSON.stringify({ success: false, error: "Invalid meds" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      updates.meds = meds;
    }

    const sanitizedUpdates = Object.keys(updates)
      .filter((key) => allowedFields.includes(key))
      .reduce((obj, key) => {
        obj[key] = updates[key];
        return obj;
      }, {} as any);

    const { data: existing, error: existingError } = await serverAuth.supabase
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", user.id)
      .maybeSingle();

    if (existingError) {
      console.error("âŒ Update preferences fetch error:", existingError);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to load existing preferences",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const existingPayload = normalizePreferencePayload(existing?.preferences);
    const nextPayload = {
      ...existingPayload,
      ...sanitizedUpdates,
    };

    const { data, error } = await serverAuth.supabase
      .from("user_preferences")
      .upsert(
        {
          user_id: user.id,
          preferences: nextPayload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .select()
      .single();

    if (error) {
      console.error("âŒ Update preferences error:", error);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to update preferences",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }


    return new Response(
      JSON.stringify({
        success: true,
        data: data,
        message: "Preferences updated successfully",
      }),
      {
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error: any) {
    console.error("âŒ Update preferences error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || "Failed to update preferences",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
};

export const DELETE: APIRoute = async ({ cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.getUser();

    if (!user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not authenticated",
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      );
    }


    const { data, error } = await serverAuth.supabase
      .from("user_preferences")
      .upsert(
        {
          user_id: user.id,
          preferences: getDefaultPreferences(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .select()
      .single();

    if (error) {
      console.error("âŒ Reset preferences error:", error);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to reset preferences",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }


    return new Response(
      JSON.stringify({
        success: true,
        data: data,
        message: "Preferences reset to defaults",
      }),
      {
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error: any) {
    console.error("âŒ Reset preferences error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || "Failed to reset preferences",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
};
