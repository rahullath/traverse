// Rate limits for the API, per address, in memory on each server instance.
// Not a wall against a determined attacker (that's the host's firewall), but
// enough that a loop, a scraper or a bored script can't run up costs or pull
// data in bulk. Real use never comes near these numbers.

export interface Limit {
  name: string;
  /** Requests allowed in the window. */
  max: number;
  windowMs: number;
}

const MIN = 60_000;

// Most specific first. Anything not listed gets DEFAULT.
const RULES: { test: (path: string, method: string) => boolean; limit: Limit }[] = [
  { test: p => p === '/api/feedback', limit: { name: 'feedback', max: 5, windowMs: 10 * MIN } },
  { test: p => p.startsWith('/api/account/'), limit: { name: 'account', max: 5, windowMs: 10 * MIN } },
  { test: p => p.startsWith('/api/auth/'), limit: { name: 'auth', max: 30, windowMs: MIN } },
  { test: p => p === '/api/daily-plan/export.ics', limit: { name: 'export', max: 10, windowMs: 10 * MIN } },
  { test: p => p === '/api/daily-plan/generate' || p === '/api/daily-plan/recalculate', limit: { name: 'generate', max: 20, windowMs: 10 * MIN } },
  { test: p => p.startsWith('/api/calendar/'), limit: { name: 'calendar', max: 30, windowMs: 10 * MIN } },
  { test: (_p, m) => m !== 'GET' && m !== 'HEAD', limit: { name: 'write', max: 120, windowMs: MIN } },
];
const DEFAULT: Limit = { name: 'read', max: 240, windowMs: MIN };

export function limitFor(path: string, method: string): Limit {
  return RULES.find(r => r.test(path, method.toUpperCase()))?.limit ?? DEFAULT;
}

const hits = new Map<string, number[]>();
const MAX_KEYS = 20_000;

/** Count a request. Returns 0 if allowed, else milliseconds until it would be. */
export function hit(key: string, limit: Limit, now = Date.now()): number {
  const recent = (hits.get(key) ?? []).filter(t => now - t < limit.windowMs);
  if (recent.length >= limit.max) {
    hits.set(key, recent);
    return limit.windowMs - (now - recent[0]);
  }
  recent.push(now);
  if (!hits.has(key) && hits.size >= MAX_KEYS) hits.clear();
  hits.set(key, recent);
  return 0;
}

export function resetLimits() { hits.clear(); }
