// The usual week: anchors that repeat on the same weekdays, changes to one
// day, and what kind of day each one is. Pure and client-safe: the device
// turns wall-clock times into instants in its own time zone (the server runs
// on UTC). Stored in `usual_anchors` and `day_changes`; the kind of each
// weekday lives in `preferences.day_kinds`.

import type { AnchorType } from "./types";
import { defaultLateOk } from "./suggest-type";

export type DayKind = "work" | "off" | "rest";
export const DAY_KINDS: DayKind[] = ["work", "off", "rest"];

/** Sunday first, like Date#getDay. */
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface UsualAnchor {
  id: string;
  title: string;
  weekdays: number[];
  /** HH:MM, local wall clock. */
  start_time: string;
  minutes: number;
  anchor_type: AnchorType;
  location_label: string | null;
  travel_minutes: number;
  max_late_minutes: number;
  soft: boolean;
}

export interface DayChange {
  on_date: string;
  /** Null: the change is to the whole day (its kind). */
  usual_anchor_id: string | null;
  cancelled?: boolean;
  start_time?: string | null;
  minutes?: number | null;
  day_kind?: DayKind | null;
}

/** One anchor on one day, ready for Plan or for a plan request. */
export interface DayAnchor {
  usualId: string;
  title: string;
  startISO: string;
  endISO: string;
  type: AnchorType;
  lateOk: number;
  /** Where and how long to get there. Null: at home or online, no trip. */
  travel: { label: string; minutes: number } | null;
  soft: boolean;
  /** Changed for this day only. */
  changed: boolean;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES: AnchorType[] = ["class", "seminar", "workshop", "appointment", "other"];

/** 0 (Sunday) to 6 for a YYYY-MM-DD date, whatever the device's zone. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The instant `hhmm` happens on `date`, in the device's own zone. */
export function localInstant(date: string, hhmm: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}

/** YYYY-MM-DD for a Date in the device's zone. */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** HH:MM for a Date in the device's zone. */
export function localHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "every Tue", "every Mon, Wed", "every weekday", "every day". */
export function repeatLabel(weekdays: number[]): string {
  const days = [...new Set(weekdays)].sort();
  if (days.length === 7) return "every day";
  if (days.length === 5 && days.join() === "1,2,3,4,5") return "every weekday";
  if (days.length === 2 && days.join() === "0,6") return "every weekend";
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `every ${order.filter(d => days.includes(d)).map(d => WEEKDAY_SHORT[d]).join(", ")}`;
}

/**
 * The usual week's anchors on `date`, with that day's changes applied.
 * Cancelled ones are left out. Sorted by start.
 */
export function anchorsForDay(date: string, usual: UsualAnchor[], changes: DayChange[]): DayAnchor[] {
  const wd = weekdayOf(date);
  const out: DayAnchor[] = [];
  for (const u of usual) {
    if (!u.weekdays.includes(wd)) continue;
    const ch = changes.find(c => c.on_date === date && c.usual_anchor_id === u.id);
    if (ch?.cancelled) continue;
    const startTime = ch?.start_time && HHMM.test(ch.start_time) ? ch.start_time : u.start_time;
    const minutes = ch?.minutes && ch.minutes > 0 ? ch.minutes : u.minutes;
    const start = localInstant(date, startTime);
    const end = new Date(start.getTime() + minutes * 60_000);
    out.push({
      usualId: u.id,
      title: u.title,
      startISO: start.toISOString(),
      endISO: end.toISOString(),
      type: u.anchor_type,
      lateOk: u.max_late_minutes,
      travel: u.location_label ? { label: u.location_label, minutes: u.travel_minutes } : null,
      soft: u.soft,
      changed: !!ch && (!!ch.start_time || !!ch.minutes),
    });
  }
  return out.sort((a, b) => +new Date(a.startISO) - +new Date(b.startISO));
}

/** Usual anchors that fall on this weekday but were called off for the day. */
export function cancelledOn(date: string, usual: UsualAnchor[], changes: DayChange[]): UsualAnchor[] {
  const wd = weekdayOf(date);
  return usual.filter(u => u.weekdays.includes(wd) && changes.some(c => c.on_date === date && c.usual_anchor_id === u.id && c.cancelled));
}

/**
 * What kind of day `date` is: the day's own change, else the weekday's
 * setting, else a guess (weekends off, weekdays work).
 */
export function dayKindFor(date: string, kinds: Partial<Record<number, DayKind>> | null | undefined, changes: DayChange[]): DayKind {
  const own = changes.find(c => c.on_date === date && c.usual_anchor_id === null && c.day_kind)?.day_kind;
  if (own) return own;
  const wd = weekdayOf(date);
  const set = kinds?.[wd];
  if (set && DAY_KINDS.includes(set)) return set;
  return defaultKind(wd);
}

/** With nothing set: weekends off, weekdays work. Rest is only ever chosen. */
export function defaultKind(weekday: number): DayKind {
  return weekday === 0 || weekday === 6 ? "off" : "work";
}

/** Parse `preferences.day_kinds`. Anything unknown is dropped. */
export function parseDayKinds(raw: unknown): Partial<Record<number, DayKind>> {
  const out: Partial<Record<number, DayKind>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const wd = Number(k);
    if (Number.isInteger(wd) && wd >= 0 && wd <= 6 && DAY_KINDS.includes(v as DayKind)) out[wd] = v as DayKind;
  }
  return out;
}

export interface UsualAnchorInput {
  title: string;
  weekdays: number[];
  start_time: string;
  minutes: number;
  anchor_type: AnchorType;
  location_label: string | null;
  travel_minutes: number;
  max_late_minutes: number;
  soft: boolean;
}

/** Validate a usual anchor from a request. Returns the clean row or an error. */
export function cleanUsualAnchor(raw: unknown): { ok: true; value: UsualAnchorInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Missing anchor." };
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.trim().slice(0, 120) : "";
  if (!title) return { ok: false, error: "Give it a name." };
  const weekdays = Array.isArray(r.weekdays)
    ? [...new Set(r.weekdays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [];
  if (!weekdays.length) return { ok: false, error: "Pick at least one day." };
  const start_time = typeof r.start_time === "string" && HHMM.test(r.start_time) ? r.start_time : "";
  if (!start_time) return { ok: false, error: "That time doesn't look right." };
  const minutes = Math.round(Number(r.minutes));
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 960) return { ok: false, error: "How long should be between 5 minutes and 16 hours." };
  const anchor_type = TYPES.includes(r.anchor_type as AnchorType) ? (r.anchor_type as AnchorType) : "other";
  const location_label = typeof r.location_label === "string" && r.location_label.trim() ? r.location_label.trim().slice(0, 120) : null;
  const travel = Math.round(Number(r.travel_minutes ?? 0));
  const travel_minutes = Number.isFinite(travel) ? Math.min(480, Math.max(0, travel)) : 0;
  const late = r.max_late_minutes === undefined ? defaultLateOk(anchor_type) : Math.round(Number(r.max_late_minutes));
  const max_late_minutes = Number.isFinite(late) ? Math.min(120, Math.max(0, late)) : defaultLateOk(anchor_type);
  return {
    ok: true,
    value: { title, weekdays, start_time, minutes, anchor_type, location_label, travel_minutes, max_late_minutes, soft: r.soft === true },
  };
}

/** Validate a change to one day. */
export function cleanDayChange(raw: unknown): { ok: true; value: DayChange } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Missing change." };
  const r = raw as Record<string, unknown>;
  const on_date = typeof r.on_date === "string" && DATE.test(r.on_date) ? r.on_date : "";
  if (!on_date) return { ok: false, error: "Missing date." };
  const usual_anchor_id = typeof r.usual_anchor_id === "string" && /^[0-9a-f-]{36}$/i.test(r.usual_anchor_id) ? r.usual_anchor_id : null;
  const start_time = typeof r.start_time === "string" && HHMM.test(r.start_time) ? r.start_time : null;
  const m = r.minutes == null ? null : Math.round(Number(r.minutes));
  const minutes = m != null && Number.isFinite(m) && m >= 5 && m <= 960 ? m : null;
  const day_kind = DAY_KINDS.includes(r.day_kind as DayKind) ? (r.day_kind as DayKind) : null;
  if (!usual_anchor_id && !day_kind && r.clear !== true) return { ok: false, error: "Nothing to change." };
  return { ok: true, value: { on_date, usual_anchor_id, cancelled: r.cancelled === true, start_time, minutes, day_kind } };
}
