import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import vercel from "@astrojs/vercel";

export default defineConfig({
  integrations: [react()],
  output: "server",
  // Keep the space between text and a link on the next line. Astro 7's default
  // ("jsx") drops it: "read the" + "code" becomes "read thecode".
  compressHTML: true,
  // Nav links start loading on touch/press, before the click lands. Only links
  // marked data-astro-prefetch, so nothing is fetched the user didn't reach for.
  prefetch: { prefetchAll: false, defaultStrategy: "tap" },
  // Retired routes. Declared here so Vercel redirects them at the edge even
  // when no page exists (middleware doesn't run for unmatched paths there).
  redirects: {
    "/dashboard": { status: 301, destination: "/today" },
    "/daily-plan": { status: 301, destination: "/plan" },
    "/habits": { status: 301, destination: "/settings" },
    "/calendar": { status: 301, destination: "/settings/calendar" },
    "/profile": { status: 301, destination: "/settings" },
    "/billing": { status: 301, destination: "/settings" },
    "/import": { status: 301, destination: "/settings" },
  },
  adapter: vercel(),
  // Middleware is now automatically detected from src/middleware.ts
  // See: https://docs.astro.build/en/guides/middleware/
  scopedStyleStrategy: "where", // Or 'attribute'
  vite: {
    define: {
      global: "globalThis",
    },
    resolve: {
      dedupe: ["react", "react-dom", "react-dom/server"],
    },
    optimizeDeps: {
      include: ["react", "react-dom"],
    },
    server: {
      fs: {
        strict: false,
      },
    },
  },
  // PWA configuration
  // Canonical address comes from PUBLIC_SITE_URL (see src/lib/site.ts); unset = request origin.
  site: process.env.PUBLIC_SITE_URL || undefined,
  base: "/",
  trailingSlash: "ignore",
  build: {
    assets: "_astro",
    inlineStylesheets: "auto",
  },
});
