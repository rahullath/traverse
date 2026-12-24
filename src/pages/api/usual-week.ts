// The usual week: GET it (with one day's changes and what was planned that
// day), POST to save a usual anchor, stop one repeating, change one day, or
// set what kind each weekday is. All rows are the signed-in user's own.

import type { APIRoute } from "astro";
import { createServerAuth } from "../../lib/auth/simple-multi-user";
import { cleanDayChange, cleanUsualAnchor, parseDayKinds } from "../../lib/anchors/usual-week";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_USUAL = 40;

const authError = (error: unknown) => error instanceof Error && error.message === "Authentication required";

async function loadPreferences(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_preferences").select("preferences").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const preferences = data?.preferences && typeof data.preferences === "object" ? (data.preferences as Record<string, unknown>) : {};
  return { exists: !!data, preferences };
}

export const GET: APIRoute = async ({ cookies, url }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.requireAuth();
    const supabase = serverAuth.supabase as any;

    const { data: anchors, error } = await supabase
      .from("usual_anchors")
      .select("id,title,weekdays,start_time,minutes,anchor_type,location_label,travel_minutes,max_late_minutes,soft")
      .eq("user_id", user.id)
      .order("start_time", { ascending: true });
    if (error) throw error;

    // Changes for the requested days (a date, and the day after for the
    // evening view of tomorrow).
    const from = url.searchParams.get("date");
    let changes: unknown[] = [];
    let planned: unknown[] | null = null;
    if (from && DATE.test(from)) {
      const next = new Date(`${from}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      const to = next.toISOString().slice(0, 10);
      const { data: ch, error: chError } = await supabase
        .from("day_changes")
        .select("on_date,usual_anchor_id,cancelled,start_time,minutes,day_kind")
        .eq("user_id", user.id)
        .gte("on_date", from)
        .lte("on_date", to);
      if (chError) throw chError;
      changes = ch ?? [];

      // What was planned that day, if it was: Plan opens on that.
      const { data: plan } = await supabase
        .from("daily_plans")
        .select("id")
        .eq("user_id", user.id)
        .eq("plan_date", from)
        .maybeSingle();
      if (plan) {
        const { data: rows } = await supabase
          .from("manual_anchors")
          .select("title,start_time,end_time,anchor_type,location_label,max_late_minutes,must_attend,usual_anchor_id")
          .eq("user_id", user.id)
          .eq("anchor_date", from)
          .order("start_time", { ascending: true });
        planned = rows ?? [];
      }
    }

    const { preferences } = await loadPreferences(supabase, user.id);
    return json({ anchors: anchors ?? [], changes, planned, kinds: parseDayKinds(preferences.day_kinds) });
  } catch (error) {
    if (authError(error)) return json({ error: "Unauthorized" }, 401);
    return json({ error: "Couldn't load your usual week." }, 500);
  }
};

export const POST: APIRoute = async ({ cookies, request }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.requireAuth();
    const supabase = serverAuth.supabase as any;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Bad request." }, 400);
    const action = body.action;

    if (action === "save") {
      const clean = cleanUsualAnchor(body.anchor);
      if (!clean.ok) return json({ error: clean.error }, 400);
      const id = typeof body.anchor?.id === "string" ? body.anchor.id : null;
      if (id) {
        const { data, error } = await supabase
          .from("usual_anchors")
          .update({ ...clean.value, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("user_id", user.id)
          .select()
          .maybeSingle();
        if (error) throw error;
        if (!data) return json({ error: "Not found." }, 404);
        return json({ anchor: data });
      }
      const { count } = await supabase.from("usual_anchors").select("id", { count: "exact", head: true }).eq("user_id", user.id);
      if ((count ?? 0) >= MAX_USUAL) return json({ error: "That's the most a usual week can hold." }, 400);
      const { data, error } = await supabase
        .from("usual_anchors")
        .insert({ ...clean.value, user_id: user.id })
        .select()
        .single();
      if (error) throw error;
      return json({ anchor: data });
    }

    if (action === "stop") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!id) return json({ error: "Missing id." }, 400);
      const { error } = await supabase.from("usual_anchors").delete().eq("id", id).eq("user_id", user.id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "day") {
      const clean = cleanDayChange(body.change);
      if (!clean.ok) return json({ error: clean.error }, 400);
      const c = clean.value;
      // The usual anchor must be the user's own.
      if (c.usual_anchor_id) {
        const { data: own } = await supabase.from("usual_anchors").select("id").eq("id", c.usual_anchor_id).eq("user_id", user.id).maybeSingle();
        if (!own) return json({ error: "Not found." }, 404);
      }
      let del = supabase.from("day_changes").delete().eq("user_id", user.id).eq("on_date", c.on_date);
      del = c.usual_anchor_id ? del.eq("usual_anchor_id", c.usual_anchor_id) : del.is("usual_anchor_id", null);
      const { error: delError } = await del;
      if (delError) throw delError;
      const empty = !c.cancelled && !c.start_time && !c.minutes && !c.day_kind;
      if (body.change?.clear === true || empty) return json({ ok: true });
      const { error } = await supabase.from("day_changes").insert({ ...c, user_id: user.id });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "kinds") {
      const kinds = parseDayKinds(body.kinds);
      const { exists, preferences } = await loadPreferences(supabase, user.id);
      const now = new Date().toISOString();
      const next = { ...preferences, day_kinds: kinds };
      const { error } = exists
        ? await supabase.from("user_preferences").update({ preferences: next, updated_at: now }).eq("user_id", user.id)
        : await supabase.from("user_preferences").insert({ user_id: user.id, preferences: next });
      if (error) throw error;
      return json({ kinds });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    if (authError(error)) return json({ error: "Unauthorized" }, 401);
    return json({ error: "Couldn't save that." }, 500);
  }
};

