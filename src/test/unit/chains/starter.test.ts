import { describe, it, expect } from 'vitest';
import { buildChain, cardsNotIn, STARTER_CARDS, PURPOSE_INFO } from '@/lib/chains/starter';
import { parseRoutine, applyRoutine } from '@/lib/chains/routine';
import { CHAIN_TEMPLATES } from '@/lib/chains/templates';

describe('starter cards', () => {
  it('every card has a reason, and every small version is actually smaller', () => {
    for (const c of STARTER_CARDS) {
      expect(c.why.length).toBeGreaterThan(10);
      if (c.small) expect(c.small.minutes).toBeLessThan(c.minutes);
    }
  });

  it('builds in the order a morning goes, teeth before getting dressed, bag last', () => {
    const chain = buildChain(['bag', 'eat', 'teeth', 'hair', 'dressed', 'shower', 'water'], [], 'shower');
    expect(chain.map(s => s.id)).toEqual(['water', 'shower', 'teeth', 'dressed', 'hair', 'eat', 'bag']);
    // Linked where one belongs straight after the other.
    expect(chain.filter(s => s.linked).map(s => s.id)).toEqual(['dressed', 'hair']);
    expect(chain.filter(s => s.tier === 'keystone').map(s => s.id)).toEqual(['shower']);
    expect(chain.find(s => s.id === 'shower')!.small).toBe('Wash face and pits');
  });

  it('a face wash picked with a shower is left out: it is the shower’s small version', () => {
    expect(buildChain(['shower', 'face', 'teeth']).map(s => s.id)).toEqual(['shower', 'teeth']);
    expect(buildChain(['face', 'teeth']).map(s => s.id)).toEqual(['face', 'teeth']);
  });

  it('your own step goes with its purpose: a clean step before getting dressed', () => {
    const chain = buildChain(['water', 'dressed', 'bag'], [{ name: 'Skincare', purpose: 'clean', minutes: 5 }]);
    expect(chain.map(s => s.name)).toEqual(['Drink a glass of water', 'Skincare', 'Get dressed', 'Pack your bag']);
  });

  it('a step you write yourself gets its purpose’s reason and keeps its small version', () => {
    const chain = buildChain(['water'], [
      { name: 'Feed the cat', purpose: 'body', minutes: 5, small: { name: 'Dry food only', minutes: 1 } },
    ]);
    const cat = chain.find(s => s.name === 'Feed the cat')!;
    expect(cat.why).toBe(PURPOSE_INFO.body.why);
    expect(cat.small).toBe('Dry food only');
    expect(cat.smallMinutes).toBe(1);
  });

  it('suggests only what isn’t in the chain already, by id or name', () => {
    const left = cardsNotIn([{ id: 'x', name: 'Shower', minutes: 15, tier: 'essential' }, { id: 'water', name: 'w', minutes: 1, tier: 'essential' }]);
    expect(left.some(c => c.id === 'shower' || c.id === 'water')).toBe(false);
  });

  it('the saved chain keeps purpose, why and small, and drops a "small" that isn’t smaller', () => {
    const parsed = parseRoutine([
      { id: 'shower', name: 'Shower', minutes: 20, tier: 'keystone', purpose: 'clean', why: 'Wakes me up', small: 'Wash face', smallMinutes: 4 },
      { id: 'eat', name: 'Eat', minutes: 5, tier: 'essential', small: 'Bar', smallMinutes: 5, purpose: 'nonsense' },
    ])!;
    expect(parsed[0]).toMatchObject({ purpose: 'clean', why: 'Wakes me up', small: 'Wash face', smallMinutes: 4 });
    expect(parsed[1].small).toBeUndefined();
    expect(parsed[1].purpose).toBeUndefined();

    // And the plan carries them to Today.
    const t = applyRoutine(CHAIN_TEMPLATES.class, parsed);
    expect(t.steps[0]).toMatchObject({ why: 'Wakes me up', small: 'Wash face', small_minutes: 4 });
  });
});
