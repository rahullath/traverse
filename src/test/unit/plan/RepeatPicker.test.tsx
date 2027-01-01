import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RepeatPicker } from '@/components/plan/RepeatPicker';

let days: number[] = [];
function Host({ start = [] as number[] }) {
  const [v, setV] = useState(start);
  days = v;
  return <RepeatPicker value={v} weekday={5} label="repeats" onChange={setV} />;
}
const pick = (value: string) => fireEvent.change(screen.getByLabelText('repeats'), { target: { value } });
const shown = () => (screen.getByLabelText('repeats') as HTMLSelectElement).value;

describe('RepeatPicker', () => {
  it('offers this weekday, weekdays, weekends and every day', () => {
    render(<Host />);
    expect(shown()).toBe('once');
    pick('this'); expect(days).toEqual([5]);
    pick('weekdays'); expect(days).toEqual([1, 2, 3, 4, 5]); expect(shown()).toBe('weekdays');
    pick('weekend'); expect(days).toEqual([0, 6]);
    pick('daily'); expect(days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    pick('once'); expect(days).toEqual([]);
  });

  it('lets you pick any days, starting from this one, and keeps at least one', () => {
    render(<Host />);
    pick('pick'); expect(days).toEqual([5]);
    fireEvent.click(screen.getByRole('button', { name: 'Tuesday' }));
    expect(days).toEqual([2, 5]);
    fireEvent.click(screen.getByRole('button', { name: 'Friday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tuesday' }));
    expect(days).toEqual([2]);
  });

  it('opens on the days already chosen', () => {
    render(<Host start={[1, 3]} />);
    expect(shown()).toBe('pick');
    expect(screen.getByRole('button', { name: 'Monday' }).getAttribute('aria-pressed')).toBe('true');
  });
});
