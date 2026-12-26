import { describe, it, expect } from 'vitest';
import { whatNow, withSmall, inputFromTimeBlocks, stepsFromRoutine, type Anchor, type Step } from '@/lib/now';
import type { TimeBlock } from '@/types/daily-plan';

// A short morning: the small version keeps the step instead of dropping it.
const at = (h: number, m = 0) => new Date(2026, 0, 5, h, m);
const work: Anchor = { id: 'work', title: 'Work', start: at(9), end: at(17), travelMinutes: 60, maxLateMinutes: 0 };

const chain = (): Step[] => [
  { id: 'water', name: 'Drink a glass of water', minutes: 2, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 20, tier: 'keystone', small: { name: 'Wash face and pits', minutes: 4 }, why: 'Wakes you up properly.' },
  { id: 'eat', name: 'Eat something', minutes: 15, tier: 'essential', small: { name: 'Banana', minutes: 3 } },
  { id: 'bag', name: 'Pack your bag', minutes: 5, tier: 'essential' },
];

describe('small versions on a short morning', () => {
  it('offers small versions, most minutes saved first, when time is short', () => {
    // 42 min of chain, 30 min until leaving at 8:00.
    const r = whatNow({ now: at(7, 30), anchors: [work], steps: chain() });
    expect(r.shortfall!.minutesShort).toBe(12);
    expect(r.shortfall!.shrinkable.map(s => s.id)).toEqual(['shower', 'eat']);
    expect(r.next.find(s => s.id === 'shower')!.why).toBe('Wakes you up properly.');
  });

  it('doing the small version fixes it without skipping anything', () => {
    const r = whatNow({ now: at(7, 30), anchors: [work], steps: withSmall(chain(), ['shower']) });
    expect(r.shortfall).toBeNull();
    const shower = r.prep.find(s => s.id === 'shower')!;
    expect(shower).toMatchObject({ name: 'Wash face and pits', minutes: 4, shrunk: true });
    expect(shower.small).toBeUndefined();
  });

  it('reads the small version from the plan’s blocks and from the routine', () => {
    const block = {
      id: 'b1', activityName: 'Shower', activityType: 'routine', status: 'pending', sequenceOrder: 0,
      startTime: at(7), endTime: at(7, 20),
      metadata: { role: { type: 'chain-step' }, step_tier: 'keystone', step_small: 'Wash face', step_small_minutes: 4, step_why: 'Wakes me up' },
    } as unknown as TimeBlock;
    const [fromPlan] = inputFromTimeBlocks([block]).steps;
    expect(fromPlan).toMatchObject({ small: { name: 'Wash face', minutes: 4 }, why: 'Wakes me up' });

    const [fromRoutine] = stepsFromRoutine([{ id: 's', name: 'Shower', minutes: 20, tier: 'keystone', small: 'Wash face', smallMinutes: 4 }]);
    expect(fromRoutine.small).toEqual({ name: 'Wash face', minutes: 4 });
  });
});

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { SkipChooser } from '@/components/today/NowView';

describe('the chooser on a short morning', () => {
  it('ticks the small shower first, and skips nothing it doesn’t need to', () => {
    const result = whatNow({ now: at(7, 30), anchors: [work], steps: chain() });
    const onSkip = vi.fn();
    render(React.createElement(SkipChooser, {
      result, timeFormat: 'clock', onSkip, onNotGoing: () => {}, onClose: () => {},
    }));
    expect(screen.getByText('What can be smaller, or go, today?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Wash face and pits/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/that’s enough/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Do the small version/ }));
    expect(onSkip).toHaveBeenCalledWith([], ['shower']);
  });

  it('with time to spare, tapping the shower offers its small version before skipping it', () => {
    const result = whatNow({ now: at(6, 0), anchors: [work], steps: chain() });
    const onSkip = vi.fn();
    render(React.createElement(SkipChooser, { result, timeFormat: 'clock', onSkip, onNotGoing: () => {}, onClose: () => {} }));
    const shower = () => screen.getByRole('button', { name: /^Shower:/ });
    expect(shower().getAttribute('aria-label')).toMatch(/keeping/);
    fireEvent.click(shower());
    expect(shower().getAttribute('aria-label')).toMatch(/small version, Wash face and pits/);
    fireEvent.click(shower());
    expect(shower().getAttribute('aria-label')).toMatch(/skipping/);
    fireEvent.click(shower());
    expect(shower().getAttribute('aria-label')).toMatch(/keeping/);
  });
});
