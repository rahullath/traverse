// Which sign-in buttons to show. Only providers switched on in Supabase
// (Authentication → Providers) should be offered, or the button fails.

export type SignInProvider = 'google' | 'apple' | 'github';
const ORDER: SignInProvider[] = ['google', 'apple', 'github'];

/**
 * From PUBLIC_OAUTH_PROVIDERS ("google,github"). Unset: Google, the one
 * that's set up; "none" for email only.
 */
export function enabledProviders(raw: string | undefined): SignInProvider[] {
  const want = (raw?.trim() ? raw : 'google').split(',').map(s => s.trim().toLowerCase());
  return ORDER.filter(p => want.includes(p));
}
