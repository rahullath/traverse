import { defineMiddleware } from "astro:middleware";
import { createServerAuth } from "./lib/auth/simple-multi-user";
import { RouteClassifier } from "./lib/utils/route-classifier";
import { limitFor, hit } from "./lib/net/rate-limit";
import { FEEDBACK_CORS } from "./lib/feedback";

const REDIRECTS: Record<string, string> = {
  "/dashboard":  "/today",
  "/daily-plan": "/plan",
  "/habits":     "/settings",
  "/calendar":   "/settings/calendar",
  "/profile":    "/settings",
  "/billing":    "/settings",
  "/import":     "/settings",
};

const route = defineMiddleware(
  async ({ url, cookies, redirect }, next) => {
    const { pathname } = url;

    // Phase 4 IA collapse — redirect old routes to new ones
    if (REDIRECTS[pathname]) return redirect(REDIRECTS[pathname], 301);
    if (pathname.startsWith("/habits/"))     return redirect("/settings", 301);
    if (pathname.startsWith("/daily-plan/")) return redirect("/plan", 301);

    // Classify the route to determine how to handle it
    const classification = RouteClassifier.classifyRoute(pathname);

    // Early return for static assets - skip all auth processing
    if (classification.isStatic) return next();

    // Always allow API routes and public routes (except root which needs special handling)
    if (
      pathname.startsWith("/api/") ||
      (classification.isPublic && pathname !== "/")
    ) {
      return next();
    }

    const serverAuth = createServerAuth(cookies);
    const user = await serverAuth.getUser();

    // Handle root path specifically
    if (pathname === "/") {
      if (!user) {
        // Unauthenticated user on landing page - allow access
        return next();
      } else {
        // Authenticated user on landing page - redirect to today
        return redirect("/today");
      }
    }

    // For protected routes, check authentication
    if (classification.requiresAuth) {
      if (!user) {
        return redirect("/login");
      }


      // Check onboarding status for authenticated users on protected routes
      try {
        const preferences = await serverAuth.getUserPreferences(user.id);
        const hasCompletedOnboarding = !!preferences;

        // Force onboarding if not completed.
        if (!hasCompletedOnboarding && pathname !== "/onboarding") {
          return redirect("/onboarding");
        }

        // Note: /onboarding itself decides whether there's a pending phase-2
        // preset flow to show (see src/pages/onboarding.astro) — middleware
        // must not blanket-redirect it away once phase 1 is complete, or the
        // phase-2 preset surface (Phase 11) would be unreachable.

        // No billing gate: traverse is donation-funded and access is never
        // restricted by trial or subscription state.
      } catch (error) {
        console.error(
          `⚠️ Middleware error for protected route ${pathname}:`,
          error,
        );
        // On error, allow access but log the issue
      }
    }

    return next();
  },
);

// API answers are per-user and change with every tap: never let a browser,
// proxy or service worker keep one and hand it back later.
export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  // Answers, refusals included, must be readable by the site that sent the message.
  const cors = pathname === "/api/feedback" ? FEEDBACK_CORS : {};
  if (pathname.startsWith("/api/") && context.request.method !== "OPTIONS") {
    // Every API route is rate limited per address, tighter for the costly
    // ones (see src/lib/net/rate-limit.ts). This keeps one script from
    // scraping or hammering what one person pays for.
    let ip = "unknown";
    try { ip = context.clientAddress; } catch { /* not in every runtime */ }
    const limit = limitFor(pathname, context.request.method);
    const wait = hit(`${limit.name}:${ip}`, limit);
    if (wait > 0) {
      return new Response(JSON.stringify({ error: "TooMany", message: "That's a lot in a row. Try again in a moment." }), {
        status: 429,
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": String(Math.ceil(wait / 1000)) },
      });
    }
  }
  const response = (await route(context, next)) as Response;
  // Opt out of text and data mining for AI training (EU TDM reservation).
  try { response.headers.set("tdm-reservation", "1"); } catch { /* immutable redirect */ }
  if (context.url.pathname.startsWith("/api/")) {
    try {
      response.headers.set("Cache-Control", "no-store");
      for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
    } catch {
      // Redirect responses have immutable headers; nothing to cache there.
    }
  }
  return response;
});
