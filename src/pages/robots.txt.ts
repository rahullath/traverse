import type { APIRoute } from "astro";
import { siteUrl } from "../lib/site";
import { robotsTxt } from "../lib/crawlers";

export const GET: APIRoute = ({ url }) =>
  new Response(robotsTxt(siteUrl("/sitemap.xml", url)), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
