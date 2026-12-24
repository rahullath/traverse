import { describe, it, expect } from 'vitest';
import { authCookieNames } from '@/lib/supabase/server';

describe('supabase auth cookies', () => {
  it('names the session cookie and its chunks for the project', () => {
    const names = authCookieNames('https://abcd1234.supabase.co');
    expect(names).toContain('sb-abcd1234-auth-token');
    expect(names).toContain('sb-abcd1234-auth-token.0');
    expect(names).toContain('sb-abcd1234-auth-token.3');
    expect(names).toContain('sb-abcd1234-auth-token-code-verifier');
    expect(new Set(names).size).toBe(names.length);
  });

  it('falls back safely on a bad URL', () => {
    expect(authCookieNames('not a url')[0]).toBe('sb-local-auth-token');
  });
});
