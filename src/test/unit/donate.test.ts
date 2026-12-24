import { describe, it, expect } from 'vitest';
import { giveLinks } from '@/lib/donate';

describe('ways to give come from one setting', () => {
  it('unset: nothing to show', () => {
    expect(giveLinks(undefined)).toEqual([]);
    expect(giveLinks(' ')).toEqual([]);
  });
  it('names each link from its address', () => {
    const l = giveLinks('https://ko-fi.com/someone, https://github.com/sponsors/someone');
    expect(l.map(x => x.name)).toEqual(['Ko-fi', 'GitHub Sponsors']);
    expect(l[0].note).toMatch(/no account needed/);
  });
  it('an unknown site still works, named by its host', () => {
    expect(giveLinks('https://www.example.org/give')[0].name).toBe('example.org');
  });
  it('drops anything that is not a safe https link', () => {
    expect(giveLinks('javascript:alert(1),http://ko-fi.com/x,not a url')).toEqual([]);
  });
});
