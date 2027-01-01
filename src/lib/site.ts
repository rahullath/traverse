// The site's public address. Never hard-code a domain anywhere else.
//
// Set PUBLIC_SITE_URL (e.g. https://traverse.weltschmerz.app) to pin the canonical
// address; without it we use whatever origin served the request, so a new
// domain works the moment it's attached in Vercel.

export function siteOrigin(requestUrl?: URL): string {
  const pinned = (import.meta.env.PUBLIC_SITE_URL as string | undefined)?.trim();
  if (pinned) return pinned.replace(/\/+$/, "");
  if (requestUrl) return requestUrl.origin;
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:4321";
}

export function siteUrl(path: string, requestUrl?: URL): string {
  return `${siteOrigin(requestUrl)}${path.startsWith("/") ? path : `/${path}`}`;
}

// Earlier addresses of this deployment that still answer. Search engines are
// told the real home, so the two copies don't compete. A fork never matches.
const RETIRED_HOSTS: Record<string, string> = { "dysfunction.vercel.app": "https://traverse.weltschmerz.app" };

/** The address search engines should keep for a page. */
export function canonicalUrl(path: string, requestUrl?: URL): string {
  const moved = requestUrl && !import.meta.env.PUBLIC_SITE_URL ? RETIRED_HOSTS[requestUrl.hostname] : undefined;
  return moved ? `${moved}${path.startsWith("/") ? path : `/${path}`}` : siteUrl(path, requestUrl);
}

/** Public pages worth indexing. */
export const PUBLIC_PAGES = ["/", "/about", "/clinical", "/compare", "/no-streaks", "/depression", "/burnout", "/autism", "/adhd", "/best-planner-apps-without-streaks", "/support", "/share", "/feedback", "/privacy", "/login"] as const;

/** Where the code lives. PUBLIC_SOURCE_URL overrides it for a fork. */
export function sourceUrl(): string {
  return ((import.meta.env.PUBLIC_SOURCE_URL as string | undefined)?.trim() || "https://github.com/rahullath/traverse").replace(/\/+$/, "");
}

/** The licence and trademark policy, in the source repository. */
export const LICENCE_NAME = "AGPL-3.0";
export function licenceUrl(): string {
  return `${sourceUrl()}/blob/main/LICENSE`;
}
export function trademarksUrl(): string {
  return `${sourceUrl()}/blob/main/TRADEMARKS.md`;
}

/** The studio traverse is made under. PUBLIC_STUDIO_URL moves it; the name stays. */
export function studio(): { name: string; url: string } {
  const env = import.meta.env as Record<string, string | undefined>;
  const url = env.PUBLIC_STUDIO_URL?.trim();
  return { name: "Weltschmerz", url: url && /^https:\/\//.test(url) ? url : "https://weltschmerz.app/" };
}

/** Other projects from the same studio, for the public footer. */
export const SIBLING_PROJECTS: readonly { name: string; url: string }[] = [
  { name: "unemployed", url: "https://unemployed.weltschmerz.app/" },
  { name: "commonplate", url: "https://commonplate.weltschmerz.app/" },
  { name: "UK wealth model", url: "https://wealth.weltschmerz.app/" },
];

/** The maker's own links, from env, for About and the footer. Unset ones are left out. */
export function makerLinks(): { name: string; url: string }[] {
  const env = import.meta.env as Record<string, string | undefined>;
  return [
    { name: "LinkedIn", url: env.PUBLIC_LINKEDIN_URL },
    { name: "portfolio", url: env.PUBLIC_PORTFOLIO_URL },
  ].filter((l): l is { name: string; url: string } => !!l.url && /^https:\/\//.test(l.url.trim()));
}
