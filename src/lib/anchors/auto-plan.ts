// Plan a day from the usual week when nobody planned it. Runs on the device,
// because only the device knows its time zone. A day the user planned by hand
// (even with nothing fixed) is never touched.

import { DEFAULT_WAKE } from "@/lib/rhythm";
import { anchorsForDay, dayKindFor, localInstant, parseDayKinds, type DayKind, type UsualAnchor, type DayChange } from "./usual-week";

export interface UsualDay {
  kind: DayKind;
  /** A plan now exists for the day (it was made just now). */
  planned: boolean;
  /** Something usual is on that day, but planning it didn't work. */
  failed?: true;
}

interface Options {
  date: string;
  /** HH:MM usual wake and sleep (Settings → your rhythm). */
  wake?: string;
  sleep?: string;
  now?: Date;
  fetcher?: typeof fetch;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Look at the usual week for `date`. If it has anchors still ahead and the
 * day isn't a rest day, plan it the way Plan would. Returns the kind of day
 * either way, or null if the usual week couldn't be read.
 */
export async function planFromUsualWeek({ date, wake, sleep, now = new Date(), fetcher = fetch }: Options): Promise<UsualDay | null> {
  let d: { anchors?: UsualAnchor[]; changes?: DayChange[]; kinds?: unknown; planned?: unknown[] | null };
  try {
    const res = await fetcher(`/api/usual-week?date=${date}`, { cache: "no-store" });
    if (!res.ok) return null;
    d = await res.json();
  } catch {
    return null;
  }
  const changes = d.changes ?? [];
  const kind = dayKindFor(date, parseDayKinds(d.kinds), changes);
  // Planned already, or a rest day: nothing to do.
  if (d.planned || kind === "rest") return { kind, planned: false };

  const anchors = anchorsForDay(date, d.anchors ?? [], changes).filter(a => +new Date(a.endISO) > now.getTime());
  if (!anchors.length) return { kind, planned: false };

  const wakeAt = localInstant(date, wake && HHMM.test(wake) ? wake : DEFAULT_WAKE);
  let sleepAt = localInstant(date, sleep && HHMM.test(sleep) ? sleep : "23:00");
  if (sleepAt <= wakeAt) sleepAt = new Date(sleepAt.getTime() + 24 * 60 * 60_000);

  try {
    const res = await fetcher("/api/daily-plan/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        wakeTime: wakeAt.toISOString(),
        sleepTime: sleepAt.toISOString(),
        energyState: "medium",
        replaceManualAnchors: true,
        manualAnchors: anchors.map(a => ({
          title: a.title,
          start_time: a.startISO,
          end_time: a.endISO,
          location: a.travel?.label ?? null,
          location_label: a.travel?.label ?? null,
          max_late_minutes: a.lateOk,
          location_travel_minutes: a.travel?.minutes ?? 0,
          departure_slots: [],
          anchor_type: a.type,
          must_attend: !a.soft,
          notes: null,
          usual_anchor_id: a.usualId,
        })),
      }),
    });
    return res.ok ? { kind, planned: true } : { kind, planned: false, failed: true };
  } catch {
    return { kind, planned: false, failed: true };
  }
}
