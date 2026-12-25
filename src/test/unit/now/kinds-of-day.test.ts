import { describe, it, expect } from 'vitest';
import { whatNow, type Anchor, type Intention } from '@/lib/now';

const at = (h: number, m = 0) => new Date(2026, 11, 26, h, m, 0, 0);
const project: Intention = { id: 'project', title: 'Side project', minutes: 60, energy: 'medium', where: 'home', timesPerWeek: 2, doneThisWeek: 0 };

describe('kinds of day', () => {
  it('a rest day offers only the basics, never projects or chores', () => {
    const r = whatNow({ now: at(14), anchors: [], steps: [], intentions: [project], dayKind: 'rest', reset: { space: 'messy', body: 'fine' } as any });
    const ids = r.suggestions.map(s => s.id);
    expect(ids).not.toContain('intention:project');
    expect(ids.every(id => ['basic:eat', 'basic:outside', 'basic:film', 'basic:shower', 'basic:face'].includes(id))).toBe(true);
    expect(r.offers).toEqual([]);
  });

  it('an off day puts a reason to go out first', () => {
    const work = whatNow({ now: at(11), anchors: [], steps: [], intentions: [], dayKind: 'work' });
    const off = whatNow({ now: at(11), anchors: [], steps: [], intentions: [], dayKind: 'off' });
    const rank = (r: typeof off, id: string) => r.suggestions.findIndex(s => s.id === id);
    expect(rank(off, 'basic:park')).toBeGreaterThanOrEqual(0);
    expect(rank(off, 'basic:park')).toBeLessThanOrEqual(rank(work, 'basic:park') < 0 ? 99 : rank(work, 'basic:park'));
    expect(['basic:park', 'basic:outside', 'basic:friend']).toContain(off.suggestions[0].id);
  });

  it('a soft anchor is never "late"', () => {
    const shop: Anchor = { id: 'shop', title: 'Big shop', start: at(11), end: at(11, 45), travelMinutes: 15, maxLateMinutes: 0, soft: true };
    const strict: Anchor = { ...shop, id: 'gp', title: 'GP', soft: false };
    const steps = [{ id: 'shoes', name: 'Shoes on', minutes: 30, tier: 'essential' as const, anchorId: 'x' }];
    const soft = whatNow({ now: at(10, 50), anchors: [shop], steps: steps.map(s => ({ ...s, anchorId: 'shop' })) });
    const hard = whatNow({ now: at(10, 50), anchors: [strict], steps: steps.map(s => ({ ...s, anchorId: 'gp' })) });
    expect(hard.late).not.toBeNull();
    expect(soft.late).toBeNull();
  });
});
