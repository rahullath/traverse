import { describe, it, expect } from 'vitest';
import { enabledProviders } from '@/lib/auth/providers';

describe('sign-in buttons only for providers that are switched on', () => {
  it('unset: Google, the one set up in Supabase', () => {
    expect(enabledProviders(undefined)).toEqual(['google']);
    expect(enabledProviders('')).toEqual(['google']);
  });
  it('a list switches on exactly those, in a fixed order', () => {
    expect(enabledProviders('github, Google')).toEqual(['google', 'github']);
  });
  it('"none" means email only', () => {
    expect(enabledProviders('none')).toEqual([]);
  });
});
