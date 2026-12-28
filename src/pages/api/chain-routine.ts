// GET/PUT /api/chain-routine — the user's own chain (Plan → your chain).
//
// Stored in user_preferences.preferences.chain_routine. GET returns the saved
// routine, or a default built from the class template and keystone preference
// (with `is_default: true`). PUT validates and saves, and keeps
// user_preferences.keystone_activity in step with the routine's keystone so
// the Today engine and older readers agree.

import type { APIRoute } from "astro";
import { createServerAuth } from "../../lib/auth/simple-multi-user";
import { defaultRoutine, parseRoutine } from "../../lib/chains/routine";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function loadRow(serverAuth: ReturnType<typeof createServerAuth>, userId: string) {
  const { data, error } = await serverAuth.supabase
    .from("user_preferences")
    .select("preferences")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  // Separate query: an older database without this column must not break GET.
  const { data: k } = await serverAuth.supabase
    .from("user_preferences")
    .select("keystone_activity")
    .eq("user_id", userId)
    .maybeSingle();
  const preferences =
    data?.preferences && typeof data.preferences === "object"
      ? (data.preferences as Record<string, unknown>)
      : null;
  const keystone = typeof k?.keystone_activity === "string" ? k.keystone_activity : null;
  return { exists: !!data, preferences, keystone };
}

export const GET: APIRoute = async ({ cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.requireAuth();
    const { preferences, keystone } = await loadRow(serverAuth, user.id);
    const saved = parseRoutine(preferences?.chain_routine);
    if (saved && saved.length > 0) {
      // Today compares this with when the day was planned.
      const at = preferences?.chain_routine_updated_at;
      return json({ routine: saved, is_default: false, updated_at: typeof at === "string" ? at : null });
    }
    return json({ routine: defaultRoutine(keystone), is_default: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Authentication required") {
      return json({ error: "Unauthorized" }, 401);
    }
    console.error("Error loading chain routine:", error);
    return json({ error: "Couldn't load your chain." }, 500);
  }
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.requireAuth();

    const body = await request.json().catch(() => null);
    const routine = parseRoutine(body?.routine);
    if (!routine || routine.length === 0) {
      return json(
        {
          error: "INVALID_ROUTINE",
          message: "Each step needs a name (up to 60 characters) and 0–240 minutes; up to 30 steps.",
        },
        400,
      );
    }

    const { exists, preferences } = await loadRow(serverAuth, user.id);
    if (!exists) {
      // Creating the row here would also mark onboarding complete. Don't.
      return json({ error: "NO_PREFERENCES", message: "Finish onboarding first." }, 409);
    }

    const now = new Date().toISOString();
    const { error: updateError } = await serverAuth.supabase
      .from("user_preferences")
      .update({
        preferences: { ...(preferences ?? {}), chain_routine: routine, chain_routine_updated_at: now } as any,
        updated_at: now,
      })
      .eq("user_id", user.id);
    if (updateError) throw updateError;

    // Best effort: keep the keystone column in step for the Today engine.
    const keystone = routine.find((s) => s.tier === "keystone")?.name ?? null;
    const { error: keystoneError } = await serverAuth.supabase
      .from("user_preferences")
      .update({ keystone_activity: keystone } as any)
      .eq("user_id", user.id);
    if (keystoneError) console.warn("chain-routine: keystone_activity not updated:", keystoneError.message);

    return json({ routine, is_default: false });
  } catch (error) {
    if (error instanceof Error && error.message === "Authentication required") {
      return json({ error: "Unauthorized" }, 401);
    }
    console.error("Error saving chain routine:", error);
    return json({ error: "Couldn't save your chain." }, 500);
  }
};
