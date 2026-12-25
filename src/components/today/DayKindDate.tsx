import React, { useState } from 'react';
import { DAY_KINDS, type DayKind } from '@/lib/anchors/usual-week';

const LABEL: Record<DayKind, string> = { work: 'workday', off: 'off day', rest: 'rest day' };

/**
 * The date at the top of Today, which is also where the kind of day lives:
 * nothing extra on a workday, "· off day" or "· rest day" otherwise. Tapping
 * it changes the kind for today only. No extra line on the page.
 */
export function DayKindDate({ label, date, kind, onChange }: {
  label: string;
  date: string;
  kind: DayKind | null;
  onChange: (k: DayKind) => void;
}) {
  const [open, setOpen] = useState(false);

  const pick = async (k: DayKind) => {
    setOpen(false);
    if (k === kind || !kind) return;
    const before = kind;
    onChange(k);
    const r = await fetch('/api/usual-week', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'day', change: { on_date: date, usual_anchor_id: null, day_kind: k } }),
    }).catch(() => null);
    if (!r?.ok) onChange(before);
  };

  const text = kind && kind !== 'work' ? `${label} · ${LABEL[kind]}` : label;
  if (!kind) return <div className="tv-head__date">{label}</div>;
  return (
    <div className="tv-head__date tv-daykind">
      <button
        type="button"
        className="tv-daykind__date"
        aria-expanded={open}
        aria-label={`${text}. Change what kind of day today is`}
        onClick={() => setOpen(o => !o)}
      >
        {text}
      </button>
      {open && (
        <span role="group" aria-label="what kind of day is today" className="tv-daykind__pick">
          {DAY_KINDS.map(k => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => pick(k)}>{LABEL[k]}</button>
          ))}
        </span>
      )}
    </div>
  );
}
