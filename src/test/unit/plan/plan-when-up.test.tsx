import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanResult } from '@/components/plan/PlanPageContent';

// Tomorrow: a reading group at 16:30, online. The chain is planned backward
// from it (15:13), but brushing teeth at 15:13 is absurd if you're up at 8.
// Always the real tomorrow: the result reads the wake time against that day.
const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
const t = (h: number, m = 0) => new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), h, m).toISOString();
const step = (id: string, name: string, s: [number, number], e: [number, number]) => ({
  id, planId: 'p', activityName: name, activityType: 'routine', isFixed: true, sequenceOrder: 0, status: 'pending',
  startTime: t(...s), endTime: t(...e),
  metadata: { role: { type: 'chain-step', required: true }, anchor_id: 'rg', commitment_envelope: { envelope_id: 'e', envelope_type: 'prep' } },
});
const plan = {
  id: 'p', timeBlocks: [
    step('teeth', 'Brush teeth', [15, 13], [15, 18]),
    step('shower', 'Shower', [15, 43], [15, 58]),
    { id: 'gate', planId: 'p', activityName: 'Ready for Reading group', activityType: 'routine', isFixed: true, sequenceOrder: 1, status: 'pending', startTime: t(16, 8), endTime: t(16, 10), metadata: { role: { type: 'exit-gate', required: true }, anchor_id: 'rg' } },
    { id: 'rg', planId: 'p', activityName: 'Reading group', activityType: 'commitment', isFixed: true, sequenceOrder: 2, status: 'pending', startTime: t(16, 30), endTime: t(18), metadata: { role: { type: 'anchor', required: true }, anchor_id: 'rg', timing_signals: { travel_duration_minutes: 0, suggested_start_by: t(15, 13), ready_to_leave_by: t(16, 30), anchor_at: t(16, 30) } } },
  ],
} as any;

const props = (wake: string) => ({
  anchors: [], day: 'tomorrow' as const, wake, sleep: '23:00', onWake: () => {}, onSleep: () => {},
  onChangeTravel: () => {}, plan, generating: false, error: null, timeFormat: 'clock' as const,
  onRetry: () => {}, onOpen: () => {}, onBack: () => {},
});

describe('Plan result: the chain runs once you’re up', () => {
  it('up at 8 for a 16:30: one block from the wake time, done by a time, no clock time per step', () => {
    render(<PlanResult {...props('08:00')} />);
    const block = screen.getByRole('article', { name: /your chain, once you're up/ });
    expect(block.textContent).toContain('Your chain, once you’re up');
    expect(block.textContent).toContain('done by 15:58');
    expect(block.textContent).toContain('Brush teeth · Shower');
    expect(screen.queryByText('15:13')).toBeNull();
    expect(screen.getByText('chain done by')).toBeTruthy();
    expect(screen.getByText('Ready for Reading group')).toBeTruthy();
  });

  it('up at 1pm: the backward times stay, they’re the latest you can start', () => {
    render(<PlanResult {...props('13:00')} />);
    expect(screen.queryByRole('article', { name: /once you're up/ })).toBeNull();
    expect(screen.getAllByText('15:13').length).toBeGreaterThan(0);
  });
});
