import { describe, it, expect, beforeEach } from 'vitest';
import { limitFor, hit, resetLimits } from '@/lib/net/rate-limit';
import { robotsTxt, AI_TRAINING_CRAWLERS } from '@/lib/crawlers';

describe('rate limits', () => {
  beforeEach(() => resetLimits());

  it('costly routes are tighter than ordinary reads', () => {
    expect(limitFor('/api/feedback', 'POST').max).toBe(5);
    expect(limitFor('/api/daily-plan/export.ics', 'GET').name).toBe('export');
    expect(limitFor('/api/daily-plan/generate', 'POST').name).toBe('generate');
    expect(limitFor('/api/time-blocks/x/complete', 'POST').name).toBe('write');
    expect(limitFor('/api/daily-plan/mirror', 'GET').name).toBe('read');
  });

  it('allows up to the limit, then says how long to wait', () => {
    const l = { name: 't', max: 3, windowMs: 60_000 };
    expect([hit('a', l, 0), hit('a', l, 1), hit('a', l, 2)]).toEqual([0, 0, 0]);
    expect(hit('a', l, 10_000)).toBe(50_000);
    expect(hit('b', l, 10_000)).toBe(0);
    expect(hit('a', l, 60_001)).toBe(0);
  });
});

describe('robots.txt', () => {
  it('refuses AI training crawlers but keeps search engines', () => {
    const txt = robotsTxt('https://example.org/sitemap.xml');
    for (const bot of ['GPTBot', 'CCBot', 'Google-Extended', 'ClaudeBot']) {
      expect(AI_TRAINING_CRAWLERS).toContain(bot);
      expect(txt).toContain(`User-agent: ${bot}\nDisallow: /`);
    }
    expect(txt).toMatch(/User-agent: \*\nAllow: \/\nDisallow: \/api\//);
    expect(txt).not.toMatch(/Googlebot|Bingbot/);
  });
});
