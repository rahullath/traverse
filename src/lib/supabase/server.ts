// src/lib/supabase/server.ts
import { createServerClient as createSupabaseServerClient, type CookieOptions } from "@supabase/ssr";
import type { Database } from "../../types/supabase";
import type { AstroCookies } from "astro";

// Supabase keeps the session in cookies named sb-<project>-auth-token, split
// into .0, .1 ... when long, plus a code verifier during OAuth. Astro's
// cookies can't list every cookie, so these are the names to look for.
const MAX_CHUNKS = 10;
export function authCookieNames(supabaseUrl: string): string[] {
  let ref = "local";
  try { ref = new URL(supabaseUrl).hostname.split(".")[0]; } catch { /* keep default */ }
  const base = `sb-${ref}-auth-token`;
  const names = [base, `${base}-code-verifier`];
  for (let i = 0; i < MAX_CHUNKS; i++) names.push(`${base}.${i}`, `${base}-code-verifier.${i}`);
  return names;
}

const cookieDefaults = {
  httpOnly: false, // read by the browser client too
  secure: import.meta.env.PROD,
  sameSite: "lax" as const, // lax so OAuth redirects keep the cookie
  path: "/",
};

export function createServerClient(cookies: AstroCookies) {
  const url = import.meta.env.PUBLIC_SUPABASE_URL!;
  const names = authCookieNames(url);
  return createSupabaseServerClient<Database>(url, import.meta.env.PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return names.flatMap(name => {
          const value = cookies.get(name)?.value;
          return value === undefined ? [] : [{ name, value }];
        });
      },
      setAll(list: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value, options } of list) {
          if (!value || options?.maxAge === 0) {
            cookies.delete(name, { ...cookieDefaults, domain: options?.domain });
          } else {
            cookies.set(name, value, { ...options, ...cookieDefaults, maxAge: options?.maxAge || 60 * 60 * 24 * 7 });
          }
        }
      },
    },
  });
}
