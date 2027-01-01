// Guests: a real, private account with no email (Supabase anonymous sign-in),
// so everything works and saves the same way. Adding a login later keeps the
// same account, so nothing has to be moved.
import { mapSupabaseError } from "./errors";

// Loaded when used, so Settings can render without the sign-in client.
const client = async () => (await import("./config")).authClient;

/** Whether guest accounts are switched on in Supabase. No answer means no. */
export async function guestsOn(
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
  const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) return false;
  try {
    const r = await fetcher(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
    });
    if (!r.ok) return false;
    return (await r.json())?.external?.anonymous_users === true;
  } catch {
    return false;
  }
}

let known: { on: boolean; at: number } | null = null;

/** The same answer for public pages: kept ten minutes, and never holds a page up. */
export async function guestsOnCached(now = Date.now()): Promise<boolean> {
  if (known && now - known.at < 10 * 60_000) return known.on;
  const on = await guestsOn((url, init) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(1000) }),
  );
  known = { on, at: now };
  return on;
}

/** Starts a guest account. Returns what went wrong, or null. */
export async function startGuest(name?: string): Promise<string | null> {
  const full_name = name?.trim().slice(0, 60);
  const { data, error } = await (
    await client()
  ).auth.signInAnonymously({
    options: { data: full_name ? { full_name } : {} },
  });
  if (error || !data.session)
    return "Couldn’t start that just now. Try again in a moment.";
  return null;
}

/** Turns the guest account into one with an email and password. */
export async function saveGuestWithEmail(
  email: string,
  password: string,
): Promise<string | null> {
  const authClient = await client();
  const { error } = await authClient.auth.updateUser({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    if (error.code === "email_exists")
      return "That email already has an account. Use a different one here.";
    return mapSupabaseError(error).userMessage;
  }
  // The old token still says "guest": swap it, here and on the server.
  const { data } = await authClient.auth.refreshSession();
  const { syncSessionWithServer } = await import("./session-sync");
  if (data.session) await syncSessionWithServer(data.session);
  return null;
}

/** Turns the guest account into one opened with Google. Leaves the page. */
export async function saveGuestWithGoogle(): Promise<string | null> {
  const { error } = await (
    await client()
  ).auth.linkIdentity({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  return error
    ? "Google couldn’t be added just now. An email and password works too."
    : null;
}
