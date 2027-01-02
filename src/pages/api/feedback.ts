import type { APIRoute } from "astro";
import { createServerAuth } from "../../lib/auth/simple-multi-user";
import { FEEDBACK_CORS, parseFeedback, webhookText } from "../../lib/feedback";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Browsers ask first when another site posts here. */
export const OPTIONS: APIRoute = () => new Response(null, { status: 204, headers: FEEDBACK_CORS });

/**
 * POST /api/feedback: anyone can send feedback, signed in or not. Stored in
 * the feedback table (write-only from here) and, if FEEDBACK_WEBHOOK_URL is
 * set, posted to a Discord or Slack channel so it actually gets read.
 * Rate limited in middleware (src/lib/net/rate-limit.ts), which also adds the
 * headers that let sibling projects post here (FEEDBACK_CORS).
 */
export const POST: APIRoute = async ({ request, cookies }) => {
  const parsed = parseFeedback(await request.json().catch(() => null));
  if (parsed.ok === "bot") return json({ ok: true });
  if (!parsed.ok) return json({ error: "ValidationError", message: parsed.error }, 400);

  const serverAuth = createServerAuth(cookies);
  const user = await serverAuth.getUser().catch(() => null);
  const f = parsed.value;
  const { error } = await serverAuth.supabase
    .from("feedback")
    .insert({ kind: f.kind, message: f.message, page: f.page, contact: f.contact, user_id: user?.id ?? null });
  if (error) {
    console.error("feedback insert failed:", error.message);
    return json({ error: "SaveFailed", message: "That didn't send. Try again in a moment." }, 500);
  }

  // Read at request time: on Vercel a server-only variable may not be in the
  // build, and one added later should work after a redeploy either way.
  const hook = (process.env.FEEDBACK_WEBHOOK_URL ?? (import.meta.env.FEEDBACK_WEBHOOK_URL as string | undefined))?.trim();
  if (hook?.startsWith("https://")) {
    const text = webhookText(f, !!user);
    // Slack wants { text }, Discord { content }; each refuses the other's shape.
    const body = /discord(app)?\.com$/.test(new URL(hook).hostname) ? { content: text.slice(0, 1900) } : { text };
    try {
      const r = await fetch(hook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
      });
      // Status only: never the message or who sent it.
      if (!r.ok) console.error("feedback webhook refused:", r.status);
    } catch {
      console.error("feedback webhook unreachable");
    }
  } else {
    console.error("feedback webhook not set");
  }
  return json({ ok: true });
};
