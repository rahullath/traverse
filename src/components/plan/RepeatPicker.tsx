import React, { useState } from 'react';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '@/lib/anchors/usual-week';

/** Monday first: how most weeks are thought of. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const PRESETS: { value: string; label: string; days: number[] }[] = [
  { value: 'weekdays', label: 'every weekday (Mon to Fri)', days: [1, 2, 3, 4, 5] },
  { value: 'weekend', label: 'every weekend', days: [0, 6] },
  { value: 'daily', label: 'every day', days: [0, 1, 2, 3, 4, 5, 6] },
];
const key = (days: number[]) => [...days].sort().join();

/** Seven small day buttons, Monday first. */
export function DayToggles({ days, label, onToggle, children }: {
  days: number[]; label: string; onToggle: (wd: number) => void; children?: React.ReactNode;
}) {
  return (
    <div className="tv-usual__days" role="group" aria-label={label}>
      <span className="tv-usual__week">
      {WEEK_ORDER.map(wd => (
        <button
          key={wd}
          type="button"
          aria-pressed={days.includes(wd)}
          aria-label={WEEKDAY_NAMES[wd]}
          className={`tv-usual__day${days.includes(wd) ? ' is-on' : ''}`}
          onClick={() => onToggle(wd)}
        >
          {WEEKDAY_SHORT[wd].slice(0, 2)}
        </button>
      ))}
      </span>
      {children}
    </div>
  );
}

/**
 * How often an anchor comes back. The common answers are one tap; "pick the
 * days" opens the week. An empty list means just this once.
 */
export function RepeatPicker({ value, weekday, label, onChange }: {
  value: number[];
  /** The weekday of the day being planned. */
  weekday: number;
  label: string;
  onChange: (days: number[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  const preset = PRESETS.find(p => key(p.days) === key(value));
  const current = !value.length ? 'once' : picking ? 'pick' : preset ? preset.value : key(value) === String(weekday) ? 'this' : 'pick';

  const choose = (v: string) => {
    setPicking(v === 'pick');
    if (v === 'once') onChange([]);
    else if (v === 'this') onChange([weekday]);
    else if (v === 'pick') onChange(value.length ? value : [weekday]);
    else onChange(PRESETS.find(p => p.value === v)!.days);
  };
  // The last day stays on: "just this once" is how to stop.
  const toggle = (wd: number) => {
    const next = value.includes(wd) ? value.filter(d => d !== wd) : [...value, wd].sort();
    if (next.length) onChange(next);
  };

  return (
    <span className="tv-repeat">
      <select aria-label={label} value={current} onChange={e => choose(e.target.value)}>
        <option value="once">just this once</option>
        <option value="this">every {WEEKDAY_NAMES[weekday]}</option>
        {PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
        <option value="pick">pick the days…</option>
      </select>
      {current === 'pick' && <DayToggles days={value} label={`${label}: which days`} onToggle={toggle} />}
    </span>
  );
}
