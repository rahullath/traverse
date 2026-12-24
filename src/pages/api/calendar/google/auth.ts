/**
 * Google Calendar OAuth Initiation API
 */

import type { APIRoute } from "astro";
import { googleCalendar } from "lib/calendar/google-calendar";
import { createServerAuth } from "lib/auth/simple-multi-user";

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: "Authentication required" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!googleCalendar.configured) {
      return new Response(
        JSON.stringify({ error: "NotConfigured", message: "This calendar connection isn't set up yet. A subscribe link works meanwhile." }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }

    const { sourceId } = await request.json();

    if (!sourceId) {
      return new Response(
        JSON.stringify({ error: "Source ID is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const state = encodeURIComponent(
      JSON.stringify({ userId: user.id, sourceId }),
    );

    const authUrl = googleCalendar.getAuthUrl(state, new URL(request.url).origin);

    return new Response(JSON.stringify({ authUrl }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error generating Google Calendar auth URL:", error);
    return new Response(
      JSON.stringify({
        error: "Failed to generate authorization URL",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
};
