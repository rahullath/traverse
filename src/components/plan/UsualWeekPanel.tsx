import React, { useState } from 'react';
import {
  repeatLabel, WEEKDAY_SHORT, WEEKDAY_NAMES, DAY_KINDS, defaultKind,
  type UsualAnchor, type DayKind,
} from '@/lib/anchors/usual-week';

const KIND_LABEL: Record<DayKind, string> = { work: 'workday', off: 'off day', rest: 'rest day' };
export const KIND_HINT: Record<DayKind, string> = {
  work: 'the usual: anchors and your chain',
  off: 'up at your usual time, one or two easy reasons to go out',
  rest: 'only the basics: eat, step outside, meds, sleep',
};
/** Monday first: how most weeks are thought of. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

const post = (body: unknown) =>
  fetch('/api/usual-week', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * The usual week, folded away: what repeats on which days, and what kind of
 * day each weekday is. Changes save straight away.
 */
export function UsualWeekPanel({ usual, kinds, onUsual, onKinds }: {
  usual: UsualAnchor[];
  kinds: Partial<Record<number, DayKind>>;
  onUsual: (list: UsualAnchor[]) => void;
  onKinds: (k: Partial<Record<number, DayKind>>) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const toggleDay = async (u: UsualAnchor, wd: number) => {
    const weekdays = u.weekdays.includes(wd) ? u.weekdays.filter(d => d !== wd) : [...u.weekdays, wd].sort();
    if (!weekdays.length) return;
    const before = usual;
    onUsual(usual.map(x => (x.id === u.id ? { ...x, weekdays } : x)));
    const r = await post({ action: 'save', anchor: { ...u, weekdays } }).catch(() => null);
    if (!r?.ok) { onUsual(before); setError("That didn't save. Try again."); } else setError(null);
  };

  const stop = async (u: UsualAnchor) => {
    const before = usual;
    onUsual(usual.filter(x => x.id !== u.id));
    const r = await post({ action: 'stop', id: u.id }).catch(() => null);
    if (!r?.ok) { onUsual(before); setError("That didn't save. Try again."); } else setError(null);
  };

  const setKind = async (wd: number, kind: DayKind) => {
    const before = kinds;
    const next = { ...kinds, [wd]: kind };
    onKinds(next);
    const r = await post({ action: 'kinds', kinds: next }).catch(() => null);
    if (!r?.ok) { onKinds(before); setError("That didn't save. Try again."); } else setError(null);
  };

  return (
    <details className="tv-explain tv-usual" data-tour-target="usual-week">
      <summary>Your usual week{usual.length ? ` · ${usual.length} repeating` : ''}</summary>
      <p>Tick “every …” when you add an anchor and it comes back each week, already planned.</p>

      {usual.length > 0 && (
        <ul className="tv-usual__list" aria-label="repeating anchors">
          {usual.map(u => (
            <li key={u.id}>
              <div className="tv-usual__row">
                <span className="tv-serif">{u.title}</span>
                <span className="tv-ui-s">{u.start_time} · {repeatLabel(u.weekdays)}{u.soft ? ' · no rush' : ''}</span>
              </div>
              <div className="tv-usual__days" role="group" aria-label={`${u.title}: which days`}>
                {ORDER.map(wd => (
                  <button
                    key={wd}
                    type="button"
                    aria-pressed={u.weekdays.includes(wd)}
                    aria-label={`${WEEKDAY_NAMES[wd]}`}
                    className={`tv-usual__day${u.weekdays.includes(wd) ? ' is-on' : ''}`}
                    onClick={() => toggleDay(u, wd)}
                  >
                    {WEEKDAY_SHORT[wd].slice(0, 2)}
                  </button>
                ))}
                <button type="button" className="tv-link-btn" onClick={() => stop(u)}>stop repeating</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="tv-label" style={{ marginTop: 12 }}>what kind of day</div>
      <p>Off days offer a reason or two to go out. Rest days ask for nothing but the basics. Tap the date on Today to change one day.</p>
      <ul className="tv-usual__kinds" aria-label="kind of day by weekday">
        {ORDER.map(wd => {
          const k = kinds[wd] ?? defaultKind(wd);
          return (
            <li key={wd}>
              <span className="tv-ui-s">{WEEKDAY_SHORT[wd]}</span>
              <select aria-label={`${WEEKDAY_NAMES[wd]}: kind of day`} value={k} onChange={e => setKind(wd, e.target.value as DayKind)}>
                {DAY_KINDS.map(d => <option key={d} value={d}>{KIND_LABEL[d]}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
      {error && <p className="tv-ui-s" role="alert">{error}</p>}
    </details>
  );
}
