import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { weatherOn, loadForecast, weatherAround, badOutSoon, type Hour } from '@/lib/now/weather';
import type { MirrorData } from '@/types/triage';
import type { TimeBlock } from '@/types/daily-plan';
import type { Register } from '@/lib/copy/voice';
import { copy } from '@/lib/copy/voice';
import { formatTime, type TimeFormat } from '@/lib/copy/time';
import { Page, Button, NetworkBanner, ErrorFallback } from '@/components/tv';
import { deriveBlockState, blockEnv, isKeystoneBlock } from '@/lib/daily-plan/block-render';
import { pwaService } from '@/lib/pwa/service-worker';
import { mutate } from '@/lib/net/mutate';
import { ErrorBoundary } from '@/components/daily-plan/ErrorBoundary';
import {
  whatNow,
  inputFromTimeBlocks,
  anchorFromIntention,
  loadIntentions,
  saveIntention,
  removeIntention,
  markIntentionDone,
  loadToday,
  chooseIntention,
  markTodayStep,
  markUp,
  saveStuck,
  loadPlace,
  savePlace,
  sunsetOn,
  stepsFromRoutine,
  withCurrentChain,
  ROUTINE_STEP_PREFIX,
  UNSTICK_STEPS,
  dayKey,
  markEnded,
  markSmall,
  withSmall,
  saveChainAnswer,
  saveReset,
  saveRest,
  saveFinish,
  saveAway,
  loadNotForMe,
  saveNotForMe,
  type NotForMe,
  REST_MINUTES,
  markBasic,
  tonight,
  sleepHours,
  wakeTarget,
  type WakeTarget,
  type ResetAnswer,
  type Intention,
  type StoredIntention,
  type Suggestion,
} from '@/lib/now';
import { currentPlanWake } from '@/lib/rhythm';
import type { RoutineStep } from '@/lib/chains/routine';
import { NowCard, SkipChooser, NextThing, Unstick, IntentionsEditor, TomorrowCard, OpenTomorrowCard, OnWayCard, arrival, TonightCard, MedsNote, WeatherNote, needFor } from './NowView';
import { nightKey } from '@/lib/now/evening';
import { EveningCard } from './EveningCard';
import { WithSomeone } from './WithSomeone';
import { dosesNow, dosesTonight, doseKey, type Dose } from '@/lib/meds';
import { planFromUsualWeek } from '@/lib/anchors/auto-plan';
import { dayKindFor, parseDayKinds, type DayKind } from '@/lib/anchors/usual-week';
import { DayKindDate } from './DayKindDate';

type Mode = 'loading' | 'no-plan' | 'error' | 'timeline' | 'skip' | 'helpful';

export interface Props {
  voice: Register;
  theme?: 'daylight' | 'lamp';
  density?: 'standard' | 'roomy';
  motion?: boolean;
  timeFormat?: TimeFormat;
  /** HH:MM from settings, used when today has no plan. */
  wakeDefault?: string;
  sleepDefault?: string;
  /** Hours of sleep the user chose in Settings → your rhythm. */
  sleepNeed?: number;
  /** Whether the user has set their rhythm yet. */
  rhythmSet?: boolean;
  /** Who is signed in: keeps the device copy of the day per person. */
  userKey?: string;
  /** Using traverse without a login yet. */
  guest?: boolean;
  /** Meds at the user's own times (Settings → meds). */
  meds?: Dose[];
}

// The last copy of the day, kept on the device, so Today opens at once and
// refreshes behind it. One per person, for today's date only.
type CachedDay = { date: string; data: MirrorData | null };
const cacheKey = (user?: string) => (user ? `traverse.mirror.${user}` : null);
function readCachedDay(user: string | undefined, date: string): CachedDay | null {
  const key = cacheKey(user);
  if (!key || typeof localStorage === 'undefined') return null;
  try {
    const read = (k: string) => {
      const c = JSON.parse(localStorage.getItem(k) ?? 'null') as CachedDay | null;
      return c?.date === date ? c : null;
    };
    // Tomorrow's copy, kept last night, is today's by morning: no signal needed.
    const c = read(key) ?? read(`${key}.next`);
    if (!c) return null;
    if (c.data !== null && !Array.isArray(c.data?.time_blocks)) return null;
    return c;
  } catch { return null; }
}
function writeCachedDay(user: string | undefined, c: CachedDay, next = false) {
  const base = cacheKey(user);
  const key = base && next ? `${base}.next` : base;
  if (!key || typeof localStorage === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(c)); } catch { /* full or blocked: fine */ }
}

// The user's own chain, so a day with no copy still opens offline.
type Chain = { steps: RoutineStep[]; updatedAt: string | null };
function readCachedRoutine(user: string | undefined): Chain | null {
  if (!user || typeof localStorage === 'undefined') return null;
  try {
    const r = JSON.parse(localStorage.getItem(`traverse.routine.${user}`) ?? 'null');
    if (Array.isArray(r)) return { steps: r, updatedAt: null }; // kept before edit times were
    return Array.isArray(r?.steps) ? r : null;
  } catch { return null; }
}
function writeCachedRoutine(user: string | undefined, r: Chain) {
  if (!user) return;
  try { localStorage.setItem(`traverse.routine.${user}`, JSON.stringify(r)); } catch { /* full or blocked: fine */ }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: Date): string {
  const dow = d.toLocaleDateString('en-GB', { weekday: 'short' });
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `${dow} · ${day}`;
}

/** "07:30" → today at 07:30, local. */
function todayAt(hhmm: string | undefined, now: Date): Date | undefined {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return undefined;
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  return d;
}

/** The plan's time if it's for today, otherwise the settings default. */
function dayEdge(planIso: string | null | undefined, hhmm: string | undefined, now: Date): Date | undefined {
  if (planIso) {
    const d = new Date(planIso);
    if (!Number.isNaN(d.getTime())) return todayAt(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, now);
  }
  return todayAt(hhmm, now);
}

function nextAnchorBlock(blocks: TimeBlock[], now: Date): TimeBlock | null {
  return blocks
    .filter(b => b.metadata?.role?.type === 'anchor' && b.status === 'pending' && new Date(b.startTime) > now)
    .sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime))[0] ?? null;
}

/** Triage and reality-check endpoints look anchors up by activityId. */
function anchorKey(block: TimeBlock): string {
  return block.activityId || block.id;
}

const INSTALL_DISMISS_KEY = 'traverse-install-dismissed-at';
const INSTALL_DISMISS_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

function isInstallDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(INSTALL_DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < INSTALL_DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function dismissInstall() {
  try { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); } catch { /* noop */ }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function TodayPage(props: Props) {
  return (
    <ErrorBoundary
      fallback={(_error, reset) => (
        <Page theme={props.theme} density={props.density} motion={props.motion} active="today">
          <ErrorFallback
            message="Today hit an error while rendering. Your plan is safe on the server. Nothing was lost."
            onRetry={reset}
            retryLabel="Try again"
            onSecondary={() => { window.location.reload(); }}
            secondaryLabel="Reload the page"
          />
        </Page>
      )}
    >
      <TodayPageContent {...props} />
    </ErrorBoundary>
  );
}

function TodayPageContent({ voice, theme, density, motion = true, timeFormat = 'clock', wakeDefault, sleepDefault, sleepNeed, rhythmSet = true, userKey, guest = false, meds = [] }: Props) {
  const [mode, setMode] = useState<Mode>('loading');
  const [data, setData] = useState<MirrorData | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const [openBlock, setOpenBlock] = useState<string | null>(null);
  const [intentions, setIntentions] = useState<Intention[]>([]);
  const [chosen, setChosen] = useState<{ intentionId: string; start: Date } | null>(null);
  // The user's own chain, used on days with no generated plan.
  const [chain, setChain] = useState<Chain | null>(null);
  const routine = chain?.steps ?? null;
  const firstOfChain = routine?.[0]?.name;
  // Goes up each time the page is looked at again: the chain may have been edited.
  const [looks, setLooks] = useState(0);
  const [marks, setMarks] = useState<{ done: string[]; skipped: string[] }>({ done: [], skipped: [] });
  // Steps the user is doing the small version of today (device only).
  const [small, setSmall] = useState<string[]>([]);
  // "You've been up a while" and the space/body check, answered for today.
  const [chainAnswer, setChainAnswer] = useState<'done' | 'some' | undefined>(undefined);
  const [reset, setReset] = useState<ResetAnswer | undefined>(undefined);
  const [basicsDone, setBasicsDone] = useState<Record<string, Date>>({});
  const [upAt, setUpAt] = useState<Date | undefined>(undefined);
  // Basics never to suggest (device only).
  const [notForMe, setNotForMe] = useState<NotForMe[]>([]);
  // "On my way": the anchor they left for, and when.
  const [away, setAway] = useState<{ anchor: string; at: Date } | undefined>(undefined);
  // "Finishing something first": until when, and what comes after.
  const [finish, setFinish] = useState<{ by: Date; step: string } | undefined>(undefined);
  // "Leave it for now": no suggestions until then.
  const [restUntil, setRestUntil] = useState<Date | undefined>(undefined);
  const [stuck, setStuck] = useState<{ at: Date; step: number } | null>(null);
  const [place, setPlace] = useState<{ lat: number; lon: number } | null>(null);
  const [forecast, setForecast] = useState<Hour[]>([]);
  const [ended, setEnded] = useState(false);
  // Work, off or rest: from the usual week, changeable for today.
  const [dayKind, setDayKind] = useState<DayKind | null>(null);
  // Tomorrow's plan, if one is made: undefined = not asked yet, null = none.
  const [tomorrow, setTomorrow] = useState<TimeBlock[] | null | undefined>(undefined);
  // The wake time set when tomorrow was planned, if it was.
  // Nothing planned or usual tomorrow (and we know that): the kind of day it is.
  const [openTomorrow, setOpenTomorrow] = useState<DayKind | null>(null);
  const [tomorrowWake, setTomorrowWake] = useState<Date | null>(null);

  const [onIOS, setOnIOS] = useState(false);
  const [online, setOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [installable, setInstallable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(true);
  const [guestNoted, setGuestNoted] = useState(true);
  const [actionError, setActionError] = useState<{ message: string; retry: () => void } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setOnline(navigator.onLine);
    const caps = pwaService.getCapabilities();
    setInstalled(caps.isInstalled);
    setOnIOS(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    setInstallable(caps.isInstallable);

    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const onQueueSize = (e: Event) => setQueuedCount((e as CustomEvent<{ size: number }>).detail?.size ?? 0);
    const onQueueFlushed = (e: Event) => setQueuedCount((e as CustomEvent<{ remaining: number }>).detail?.remaining ?? 0);
    setInstallDismissed(isInstallDismissed());
    try { setGuestNoted(localStorage.getItem('traverse.guest-noted') === '1'); } catch { /* noop */ }
    const onInstallable = () => setInstallable(true);
    const onInstalled = () => { setInstalled(true); setInstallable(false); };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('offline-queue-size', onQueueSize as EventListener);
    window.addEventListener('offline-queue-flushed', onQueueFlushed as EventListener);
    window.addEventListener('pwa-installable', onInstallable);
    window.addEventListener('pwa-installed', onInstalled);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('offline-queue-size', onQueueSize as EventListener);
      window.removeEventListener('offline-queue-flushed', onQueueFlushed as EventListener);
      window.removeEventListener('pwa-installable', onInstallable);
      window.removeEventListener('pwa-installed', onInstalled);
    };
  }, []);

  // What lives on this device for today. Read on mount and on coming back.
  const readDevice = useCallback(() => {
    setIntentions(loadIntentions());
    const today = loadToday();
    setChosen(today.chosen ?? null);
    setMarks({ done: today.done, skipped: today.skipped });
    setSmall(today.small);
    setChainAnswer(today.chain);
    setReset(today.reset);
    setBasicsDone(today.basicsDone);
    setUpAt(today.upAt);
    setRestUntil(today.restUntil);
    setFinish(today.finish);
    setAway(today.away);
    setNotForMe(loadNotForMe());
    setStuck(today.stuck ?? null);
    setPlace(loadPlace());
    setEnded(today.ended);
  }, []);
  useEffect(() => { readDevice(); }, [readDevice]);

  // The kind of day, when today already had a plan (otherwise the usual-week
  // check in load() sets it).
  const today = dayKey(clock);
  useEffect(() => {
    let live = true;
    fetch(`/api/usual-week?date=${today}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (live && d) setDayKind(dayKindFor(today, parseDayKinds(d.kinds), d.changes ?? [])); })
      .catch(() => {});
    return () => { live = false; };
  }, [today]);

  // First load shows "loading"; later reloads (after recalc, state tap) swap
  // the data in place so the screen never blanks.
  const loaded = useRef(false);
  const loading = useRef(false);
  // Step statuses the user set that the server hasn't confirmed yet. A reload
  // that lands mid-save must not put the old status back on screen.
  const unsaved = useRef(new Map<string, TimeBlock['status']>());
  const loadAgain = useRef(false);
  // The date the data on screen belongs to.
  const dataDate = useRef<string | null>(null);
  const load = useCallback(async (): Promise<void> => {
    // One fetch at a time; a request made meanwhile runs once after it, so a
    // reload after a recalculation is never swallowed by an older one.
    if (loading.current) { loadAgain.current = true; return; }
    loading.current = true;
    const date = dayKey(new Date());
    if (!loaded.current) {
      // Show the device's copy of today straight away, if there is one.
      const cached = readCachedDay(userKey, date);
      if (cached?.data) {
        dataDate.current = date;
        setData(cached.data);
        setMode('timeline');
        loaded.current = true;
      } else if (cached) {
        setMode('no-plan');
      } else {
        setMode('loading');
      }
    }
    // A failed refresh keeps what's on screen; only a blank screen shows the error.
    const failed = () => setMode(m => (m === 'loading' ? 'error' : m));
    try {
      // The server runs on UTC: ask for the user's own date.
      const res = await fetch(`/api/daily-plan/mirror?date=${date}`, { cache: 'no-store' });
      let res2 = res;
      if (res.status === 404) {
        // Nobody planned today: the usual week may have.
        const usual = await planFromUsualWeek({ date, wake: wakeDefault, sleep: sleepDefault });
        if (usual) setDayKind(usual.kind);
        if (usual?.planned) res2 = await fetch(`/api/daily-plan/mirror?date=${date}`, { cache: 'no-store' });
      }
      if (res2.status === 404) { writeCachedDay(userKey, { date, data: null }); setMode('no-plan'); return; }
      if (!res2.ok) { failed(); return; }
      const d: MirrorData = await res2.json();
      if (!Array.isArray(d.time_blocks)) { failed(); return; }
      if (unsaved.current.size) {
        d.time_blocks = d.time_blocks.map(b => {
          const status = unsaved.current.get(b.id);
          return status ? { ...b, status } : b;
        });
      }
      dataDate.current = date;
      setData(d);
      const first = !loaded.current;
      setMode(m => {
        // Stay on whatever sheet the user has open (skip, etc.); otherwise settle.
        if (!['loading', 'error', 'no-plan'].includes(m)) return m;
        return 'timeline';
      });
      loaded.current = true;
    } catch {
      // No signal and no copy of today: the user's chain still works.
      if (readCachedRoutine(userKey)) setMode(m => (m === 'loading' ? 'no-plan' : m));
      else failed();
    } finally {
      loading.current = false;
    }
    if (loadAgain.current) { loadAgain.current = false; await load(); }
  }, [userKey]);

  // Keep the device copy in step with what's on screen (taps included).
  useEffect(() => {
    if (data && Array.isArray(data.time_blocks) && dataDate.current) writeCachedDay(userKey, { date: dataDate.current, data });
  }, [data, userKey]);

  useEffect(() => { load(); }, [load]);

  // Back online: once anything ticked offline has been sent, take the server's copy.
  useEffect(() => {
    const again = () => { load(); };
    window.addEventListener('offline-queue-flushed', again);
    return () => window.removeEventListener('offline-queue-flushed', again);
  }, [load]);

  // Coming back to the tab (phone unlocked, back button, another tab) shows
  // the day as it is now, not as it was when the page was last open.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      setClock(new Date());
      readDevice();
      setLooks(n => n + 1);
      if (loaded.current) load();
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) refresh(); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [load, readDevice]);

  const settled = mode !== 'loading' && mode !== 'error';
  useEffect(() => {
    if (!settled) return;
    let live = true;
    fetch('/api/chain-routine', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!live || !d || !Array.isArray(d.routine)) return;
        const next: Chain = { steps: d.routine, updatedAt: d.updated_at ?? null };
        setChain(next);
        writeCachedRoutine(userKey, next);
      })
      .catch(() => { const kept = readCachedRoutine(userKey); if (live && kept) setChain(c => c ?? kept); });
    return () => { live = false; };
  }, [settled, looks, userKey]);

  // The day with the chain as it is now, even if it was edited after planning.
  const todayBlocks = useMemo(
    () => (data?.time_blocks ? withCurrentChain(data.time_blocks, chain, marks) : undefined),
    [data, chain, marks],
  );


  // In the evening (or once the day is closed), look at tomorrow.
  const evening = clock.getHours() >= 17;
  useEffect(() => {
    if (!(evening || ended) || tomorrow !== undefined) return;
    const next = new Date();
    next.setDate(next.getDate() + 1);
    const date = dayKey(next);
    const mirror = () => fetch(`/api/daily-plan/mirror?date=${date}`, { cache: 'no-store' });
    // Tomorrow not planned yet: the usual week may plan it.
    mirror()
      .then(async r => {
        if (r.status !== 404) return r;
        const usual = await planFromUsualWeek({ date, wake: wakeDefault, sleep: sleepDefault, now: new Date() });
        if (usual && !usual.planned && !usual.failed) setOpenTomorrow(usual.kind);
        return usual?.planned ? mirror() : r;
      })
      .then(r => (r.ok ? r.json() : null))
      .then((d: MirrorData | null) => {
        const planWake = currentPlanWake(d?.plan_wake_time);
        const wake = planWake ? new Date(planWake) : null;
        setTomorrowWake(wake && !Number.isNaN(wake.getTime()) ? wake : null);
        const ok = d && Array.isArray(d.time_blocks);
        setTomorrow(ok ? d.time_blocks : null);
        if (ok) writeCachedDay(userKey, { date, data: d }, true);
      })
      .catch(() => setTomorrow(null));
  }, [evening, ended, tomorrow]);

  // Tonight: when to sleep, from when the next day needs you up. Shown from
  // the evening (or after midnight) once bedtime is within six hours.
  // The wake target is the usual (or planned) wake time; an anchor only moves
  // it when it needs you up earlier.
  const night = useMemo(() => {
    const afterMidnight = clock.getHours() < 5;
    if (!(evening || afterMidnight || ended)) return null;
    let target: WakeTarget | null;
    if (afterMidnight) {
      // "Tomorrow" is already today.
      const need = needFor((data?.time_blocks ?? []).filter(b => b && new Date(b.startTime) > clock));
      const planned = dayEdge(currentPlanWake(data?.plan_wake_time), undefined, clock) ?? null;
      target = wakeTarget({ needBy: need?.by, latest: need?.latest, title: need?.title, planned, usual: todayAt(wakeDefault, clock) ?? null });
    } else {
      if (tomorrow === undefined) return null; // still asking
      const need = tomorrow ? needFor(tomorrow) : null;
      const usualToday = todayAt(wakeDefault, clock);
      const usual = usualToday ? new Date(usualToday.getTime() + 24 * 60 * 60_000) : null;
      target = wakeTarget({ needBy: need?.by, latest: need?.latest, title: need?.title, planned: tomorrow ? tomorrowWake : null, usual });
    }
    if (!target) return null;
    const n = tonight(clock, target.at, sleepNeed ?? sleepHours(sleepDefault, wakeDefault));
    if (!n || clock.getTime() < n.bedtime.getTime() - 6 * 60 * 60_000) return null;
    return { n, target };
  }, [clock, evening, ended, tomorrow, tomorrowWake, data, wakeDefault, sleepDefault, sleepNeed]);

  // When tomorrow starts: as planned, else the usual time.
  const tomorrowUp = useMemo(() => {
    if (tomorrowWake) return tomorrowWake;
    const d = todayAt(wakeDefault, clock);
    if (d) d.setDate(d.getDate() + 1);
    return d ?? null;
  }, [tomorrowWake, wakeDefault, clock]);

  const setBlockStatus = (id: string, status: TimeBlock['status']) =>
    setData(prev => prev
      ? { ...prev, time_blocks: prev.time_blocks.map(b => b.id === id ? { ...b, status } : b) }
      : prev);

  const handleBlockStatus = async (id: string, status: 'completed' | 'skipped') => {
    const block = data?.time_blocks.find(b => b.id === id);
    const prevStatus = block?.status ?? 'pending';
    setActionError(null);
    setBlockStatus(id, status);
    setOpenBlock(null);
    unsaved.current.set(id, status);
    const r = await mutate(
      `/api/time-blocks/${id}/complete`,
      'PATCH',
      status === 'skipped' ? { status, skip_reason: 'user_skipped' } : { status },
      `block-${id}-${status}`,
    );
    unsaved.current.delete(id);
    if (!r.ok) {
      setBlockStatus(id, prevStatus);
      setActionError({
        message: `Couldn't mark “${block?.activityName ?? 'that step'}” ${status === 'completed' ? 'done' : 'skipped'}. ${r.message}`,
        retry: () => handleBlockStatus(id, status),
      });
    }
  };

  // Routine steps (no-plan days) are marked on the device; plan steps on the server.
  const markLocal = (id: string, status: 'done' | 'skipped') => {
    markTodayStep(id, status);
    setMarks(m => (status === 'done' ? { ...m, done: [...m.done, id] } : { ...m, skipped: [...m.skipped, id] }));
  };
  const handleComplete = (id: string) =>
    id.startsWith(ROUTINE_STEP_PREFIX) ? markLocal(id, 'done') : handleBlockStatus(id, 'completed');
  const handleSkip = (id: string) =>
    id.startsWith(ROUTINE_STEP_PREFIX) ? markLocal(id, 'skipped') : handleBlockStatus(id, 'skipped');

  const handleTriage = async (triageMode: string, anchorOverride?: TimeBlock | null) => {
    const anchor = anchorOverride ?? data?.triage_state.anchor;
    if (!anchor) { setMode('timeline'); return; }
    setActionError(null);
    const r = await mutate('/api/daily-plan/triage', 'POST', { mode: triageMode, anchor_id: anchorKey(anchor), date: dayKey(new Date()) });
    if (!r.ok) { setActionError({ message: r.message, retry: () => handleTriage(triageMode, anchorOverride) }); return; }
    if (triageMode === 'recalculate' && !r.queued) { await load(); return; }
    setMode('timeline');
  };

  // Everything before the door is done: tick it all, leave the check at the door.
  const onReadyToLeave = () => {
    for (const st of now?.prep ?? []) if (!st.gate) handleComplete(st.id);
  };

  const handleFeltHelpful = async (response: string) => {
    // Best-effort: the day-close signal must never block leaving the screen.
    await mutate('/api/analytics/felt-helpful', 'POST', { response, date: dayKey(new Date()) });
    markEnded(true);
    setEnded(true);
    setMode(m => (m === 'helpful' ? (data ? 'timeline' : 'no-plan') : m));
  };

  // ── The now engine ────────────────────────────────────────────────────────
  const chosenIntention = chosen ? intentions.find(i => i.id === chosen.intentionId) ?? null : null;
  // Weather is opt-in (Settings). The forecast is cached on the device for an hour.
  const hourNow = clock.getHours();
  useEffect(() => {
    if (!place || !weatherOn()) { setForecast([]); return; }
    let live = true;
    loadForecast(place).then(h => { if (live) setForecast(h); }).catch(() => { /* offline: no weather */ });
    return () => { live = false; };
  }, [place, hourNow]);
  const badOut = useMemo(() => badOutSoon(forecast, clock), [forecast, clock]);

  const now = useMemo(() => {
    const blocks = mode === 'no-plan' ? [] : todayBlocks;
    if (blocks === undefined) return null;
    const fromPlan = inputFromTimeBlocks(blocks, { keystone: data?.keystone });
    const anchors = fromPlan.anchors;
    // A rest day with nothing planned asks for no chain at all.
    let steps = withSmall(mode === 'no-plan' && routine ? (dayKind === 'rest' ? [] : stepsFromRoutine(routine, marks)) : fromPlan.steps, small);
    // "Already done": the getting-ready part counts as done today. Leaving
    // steps (the exit gate) still belong to their anchor.
    if (chainAnswer === 'done') steps = steps.map(s => (s.anchorId || s.done || s.skipped ? s : { ...s, done: true }));
    // Out of the door: getting ready is over, and so is the check at the door.
    if (away) steps = steps.map(s => (s.done || s.skipped || (s.anchorId && s.anchorId !== away.anchor) ? s : { ...s, done: true }));
    // A chosen intention becomes a soft anchor on an otherwise open day, so
    // the chain has something to point at.
    const hasRealAnchorAhead = anchors.some(a => a.end > clock);
    if (chosenIntention && chosen && !hasRealAnchorAhead) {
      anchors.push(anchorFromIntention(chosenIntention, chosen.start, 15));
    }
    const wakeAt = dayEdge(currentPlanWake(data?.plan_wake_time), wakeDefault, clock);
    let dayEnd = dayEdge(data?.plan_sleep_time, sleepDefault, clock);
    // A sleep time after midnight belongs to tonight, not this morning.
    if (dayEnd && wakeAt && dayEnd <= wakeAt) dayEnd = new Date(dayEnd.getTime() + 24 * 60 * 60_000);
    const daylightEnd = place ? sunsetOn(clock, place.lat, place.lon) ?? undefined : undefined;
    return whatNow({
      now: clock, anchors, steps, intentions,
      wakeAt, dayEnd, upAt, stuck: !!stuck, daylightEnd, badOut,
      chainAnswered: chainAnswer === 'some', reset, basicsDone,
      dayKind: dayKind ?? undefined, notForMe: notForMe.map(s => s.id),
    });
  }, [mode, data, todayBlocks, clock, intentions, chosen, chosenIntention, routine, marks, small, chainAnswer, reset, basicsDone, wakeDefault, sleepDefault, upAt, stuck, place, badOut, dayKind, notForMe, away]);

  const onSaveIntention = (i: StoredIntention) => { saveIntention(i); setIntentions(loadIntentions()); };
  const onRemoveIntention = (id: string) => { removeIntention(id); setIntentions(loadIntentions()); };
  const onChoose = (i: Intention, inMinutes: number) => {
    const start = new Date(Date.now() + inMinutes * 60_000);
    chooseIntention(i.id, start);
    setChosen({ intentionId: i.id, start });
  };
  const onClearChosen = () => { chooseIntention(null, null); setChosen(null); };
  const onUp = () => { const at = new Date(); markUp(at); setUpAt(at); };
  const onChainAnswer = (a: 'done' | 'some' | 'just-up') => {
    // "Just got up" makes the chain current again: it's measured from now.
    if (a === 'just-up') { onUp(); return; }
    saveChainAnswer(a);
    setChainAnswer(a);
  };
  const onRest = (rest: boolean) => {
    const until = rest ? new Date(Date.now() + REST_MINUTES * 60_000) : null;
    saveRest(until);
    setRestUntil(until ?? undefined);
    if (rest) setStuckStep(null);
  };
  const onFinish = (minutes: number | null) => {
    const step = now?.startWith?.step.id;
    const next = minutes && step ? { by: new Date(Date.now() + minutes * 60_000), step } : null;
    saveFinish(next);
    setFinish(next ?? undefined);
    setClock(new Date());
  };
  const onNotForMe = (s: NotForMe, hide: boolean) => { saveNotForMe(s, hide); setNotForMe(loadNotForMe()); };
  const onReset = (a: ResetAnswer) => { saveReset(a); setReset(a); };
  const onDoneBasic = (id: string) => {
    const at = new Date();
    markBasic(id, at);
    setBasicsDone(b => ({ ...b, [id]: at }));
  };
  // Weather about leaving: only for a trip, and only within the next 12 hours.
  const weatherText = useMemo(() => {
    const a = now?.anchor;
    if (!a || a.travelMinutes <= 0 || !forecast.length) return null;
    const ahead = a.leaveBy.getTime() - clock.getTime();
    if (ahead < -30 * 60_000 || ahead > 12 * 60 * 60_000) return null;
    return weatherAround(forecast, a.leaveBy, 'when you leave')?.text ?? null;
  }, [now, forecast, clock]);
  const medsDue = useMemo(() => dosesNow(clock, meds, basicsDone), [clock, meds, basicsDone]);
  // Tonight mentions the evening doses that aren't already showing.
  const medsLater = useMemo(
    () => dosesTonight(clock, meds, basicsDone).filter(d => !medsDue.some(m => m.id === d.id)),
    [clock, meds, basicsDone, medsDue],
  );
  const onTaken = (id: string) => onDoneBasic(doseKey(id));
  const setStuckStep = (next: { at: Date; step: number } | null) => { saveStuck(next); setStuck(next); };
  const onStuck = () => setStuckStep({ at: new Date(), step: 0 });
  const onDoing = (sg: Suggestion) => {
    const intention = sg.intentionId ? intentions.find(i => i.id === sg.intentionId) : undefined;
    if (intention) onChoose(intention, 0);
    setStuckStep(null);
  };
  const onAddDaylight = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        savePlace({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setPlace(loadPlace());
      },
      () => { /* declined: no daylight, nothing else changes */ },
      { enableHighAccuracy: false, maximumAge: 7 * 24 * 60 * 60_000, timeout: 15_000 },
    );
  };
  const onDoneChosen = () => {
    if (chosen) markIntentionDone(chosen.intentionId);
    onClearChosen();
    setIntentions(loadIntentions());
  };

  const onSmall = (ids: string[]) => {
    if (ids.length === 0) return;
    markSmall(ids);
    setSmall(prev => [...new Set([...prev, ...ids])]);
  };
  const handleSkipMany = async (ids: string[], smallIds: string[] = []) => {
    setMode(m => (m === 'skip' && !data ? 'no-plan' : 'timeline'));
    onSmall(smallIds);
    for (const id of ids) await handleSkip(id);
  };
  const onAway = (anchorId: string | null) => {
    const next = anchorId ? { anchor: anchorId, at: new Date() } : null;
    saveAway(next);
    setAway(next ?? undefined);
    setClock(new Date());
    setMode(m => (m === 'skip' ? (data ? 'timeline' : 'no-plan') : m));
  };
  // The anchor started and the user is there: its leaving steps are done.
  const onThere = (anchorId: string) => {
    const { steps } = inputFromTimeBlocks(data?.time_blocks ?? [], { keystone: data?.keystone });
    for (const s of steps) if (s.anchorId === anchorId && !s.done && !s.skipped) void handleComplete(s.id);
  };
  const onNotGoingFor = async (anchorId: string) => {
    const block = (data?.time_blocks ?? []).find(b =>
      b?.metadata?.role?.type === 'anchor' && (b.metadata?.anchor_id === anchorId || b.activityId === anchorId || b.id === anchorId));
    if (block) await handleTriage('skip_anchor', block);
  };
  const handleNotGoing = async () => {
    const anchor = data ? nextAnchorBlock(data.time_blocks, new Date()) : null;
    await handleTriage('skip_anchor', anchor);
  };

  // Past bedtime, sleep comes before anything on the evening list.
  const eveningLate = !!night && !['later', 'wind-down', 'still-enough'].includes(night.n.phase);

  // On the way (or there early): that's the whole screen.
  const onWay = now?.anchor && away?.anchor === now.anchor.id &&
    (now.phase === 'toward-anchor' || clock < arrival(now.anchor, away.at))
    ? { anchor: now.anchor, at: away.at } : null;

  const v = voice;
  const showNow = !!now && (mode === 'timeline' || mode === 'no-plan');
  // "I'm up": before the wake time, or on a morning where nothing is marked yet.
  const anythingMarked =
    marks.done.length + marks.skipped.length > 0 ||
    (data?.time_blocks ?? []).some(b => b.status === 'completed' || b.status === 'skipped');
  const showUp = !!now && !upAt && now.phase !== 'at-anchor' &&
    (now.beforeWake || (clock.getHours() < 12 && !anythingMarked));
  // Offered whenever there's free time and nothing urgent.
  const canGetStuck = !!now && !onWay && !now.beforeWake && now.phase !== 'at-anchor' && !now.shortfall &&
    (now.phase === 'open' || (now.slackMinutes ?? 0) > 20);
  // Said once, and only when there's something worth keeping.
  const showGuest = guest && !guestNoted && online && queuedCount === 0 && (!!routine?.length || !!data?.time_blocks?.length);

  // Free time is free time: buffer and recovery rows are not shown as tasks.
  const dayBlocks = (todayBlocks ?? []).filter(
    b => b.activityType !== 'buffer' && b.metadata?.role?.type !== 'recovery',
  );

  return (
    <Page theme={theme} density={density} motion={motion} active="today">

      <header className="tv-head">
        <DayKindDate label={fmtDate(clock)} date={dayKey(clock)} kind={ended ? null : dayKind} onChange={setDayKind} />
        <div className="tv-head__clock">{formatTime(clock, timeFormat)}</div>
      </header>

      {!online && <NetworkBanner variant="offline" />}
      {online && queuedCount > 0 && <NetworkBanner variant="queued" queuedCount={queuedCount} />}
      {showGuest && (
        <NetworkBanner variant="guest" onIOS={onIOS} onDismiss={() => {
          try { localStorage.setItem('traverse.guest-noted', '1'); } catch { /* noop */ }
          setGuestNoted(true);
        }} />
      )}
      {!showGuest && online && queuedCount === 0 && !installable && !installed && !installDismissed && onIOS && (
        <NetworkBanner variant="ios-install" onDismiss={() => { dismissInstall(); setInstallDismissed(true); }} />
      )}
      {!showGuest && online && queuedCount === 0 && installable && !installed && !installDismissed && (
        <NetworkBanner
          variant="install"
          onInstall={() => pwaService.promptInstall()}
          onDismiss={() => { dismissInstall(); setInstallDismissed(true); }}
        />
      )}

      {actionError && (
        <div className="tv-card tv-card--quote" role="alert">
          <div className="tv-label">not saved</div>
          <p className="tv-prose" style={{ margin: 0 }}>{actionError.message}</p>
          <div className="tv-actions">
            <button className="tv-btn tv-btn--ghost" onClick={() => { const retry = actionError.retry; setActionError(null); retry(); }}>
              <span>Try again</span><span className="tv-btn__hint">retry</span>
            </button>
            <button className="tv-close" onClick={() => setActionError(null)}>dismiss</button>
          </div>
        </div>
      )}

      {ended && mode !== 'loading' && (
        <>
          <section className="tv-now" aria-label="day closed">
            <div className="tv-label">day closed</div>
            <h1 className="tv-display">That’s the day.</h1>
            <p className="tv-prose" style={{ margin: 0 }}>Nothing else is asked of you today.</p>
          </section>
          <MedsNote doses={medsDue} onTaken={onTaken} />
          {night && <TonightCard night={night.n} target={night.target} timeFormat={timeFormat} rhythmSet={rhythmSet} meds={medsLater} />}
          {night && <EveningCard key={nightKey(clock)} now={clock} late={eveningLate} />}
          {tomorrow && <TomorrowCard blocks={tomorrow} timeFormat={timeFormat} wakeAt={tomorrowUp} />}
          {tomorrow === null && openTomorrow && <OpenTomorrowCard kind={openTomorrow} firstStep={firstOfChain} planLink={false} />}
          {tomorrow === null && (
            <div className="tv-actions">
              <Button variant="quiet" hint="→" onClick={() => { window.location.href = '/plan'; }}>Plan tomorrow</Button>
            </div>
          )}
          <div className="tv-actions">
            <button className="tv-close" onClick={() => { markEnded(false); setEnded(false); }}>open today again</button>
          </div>
        </>
      )}

      {!ended && mode === 'loading' && (
        <p className="tv-prose" style={{ fontStyle: 'italic', color: 'var(--ink-mute)' }}>
          loading today…
        </p>
      )}

      {!ended && mode === 'error' && (
        <ErrorFallback
          message="Today couldn't load your plan. It's safe on the server. Nothing was lost."
          onRetry={load}
          retryLabel="Reload today"
          onSecondary={() => { window.location.href = '/plan'; }}
          secondaryLabel="Build a new chain instead"
        />
      )}

      {!ended && showNow && now && stuck && stuck.step < UNSTICK_STEPS.length && (
        <Unstick
          step={stuck.step}
          onNext={() => setStuckStep({ ...stuck, step: stuck.step + 1 })}
          onSkipAll={() => setStuckStep({ ...stuck, step: UNSTICK_STEPS.length })}
          onClose={() => setStuckStep(null)}
        />
      )}

      {!ended && showNow && now && !(stuck && stuck.step < UNSTICK_STEPS.length) && (
        <>
          {!stuck && onWay && (
            <>
              <OnWayCard anchor={onWay.anchor} at={onWay.at} now={clock} timeFormat={timeFormat} onBack={() => onAway(null)} />
              <MedsNote doses={medsDue} onTaken={onTaken} />
            </>
          )}
          {!stuck && !onWay && (
            <>
              <NowCard
                result={now}
                timeFormat={timeFormat}
                onDone={handleComplete}
                onSkip={handleSkip}
                onOpenChooser={() => setMode('skip')}
                onSmall={id => onSmall([id])}
                onChainAnswer={onChainAnswer}
                onThere={onThere}
                onNotGoing={onNotGoingFor}
                wakeAt={dayEdge(currentPlanWake(data?.plan_wake_time), wakeDefault, clock)}
                upAt={upAt}
                onUp={showUp ? onUp : undefined}
                finish={finish}
                onFinish={onFinish}
                onAway={onAway}
              />
              <WeatherNote text={weatherText} />
              <MedsNote doses={medsDue} onTaken={onTaken} />
            </>
          )}
          {(!onWay || stuck) && <NextThing
            result={now}
            onReset={onReset}
            onDoneBasic={onDoneBasic}
            resting={!!restUntil && clock < restUntil}
            onRest={onRest}
            onNotForMe={s => onNotForMe(s, true)}
            chosen={chosenIntention}
            stuck={!!stuck}
            canAddDaylight={!place && typeof navigator !== 'undefined' && 'geolocation' in navigator}
            onAddDaylight={onAddDaylight}
            onDoing={onDoing}
            onDoneChosen={onDoneChosen}
            onClearChosen={onClearChosen}
          />}
          {stuck ? (
            <div className="tv-actions">
              <button className="tv-close" onClick={() => setStuckStep(null)}>back to today</button>
            </div>
          ) : canGetStuck && (
            <div className="tv-actions" data-tour-target="unstick">
              <Button variant="quiet" hint="one tap" onClick={onStuck}>
                Can’t get going?
              </Button>
            </div>
          )}
          {(stuck || (canGetStuck && !now.askChain)) && <WithSomeone />}
          {!stuck && !onWay && !now.late && (
            <IntentionsEditor
              intentions={intentions}
              onSave={onSaveIntention}
              onRemove={onRemoveIntention}
              hidden={notForMe}
              onBringBack={s => onNotForMe(s, false)}
              startOpen={mode === 'no-plan' && intentions.length === 0}
            />
          )}
        </>
      )}

      {!ended && night && showNow && !stuck && <TonightCard night={night.n} target={night.target} timeFormat={timeFormat} rhythmSet={rhythmSet} meds={medsLater} />}
      {!ended && night && showNow && !stuck && <EveningCard key={nightKey(clock)} now={clock} late={eveningLate} />}
      {!ended && evening && tomorrow && showNow && !stuck && <TomorrowCard blocks={tomorrow} timeFormat={timeFormat} wakeAt={tomorrowUp} />}
      {!ended && evening && tomorrow === null && openTomorrow && showNow && !stuck && (
        <OpenTomorrowCard kind={openTomorrow} firstStep={firstOfChain} planLink={mode !== 'no-plan'} />
      )}

      {!ended && mode === 'no-plan' && (
        <div className="tv-actions">
          <Button variant="quiet" hint="→" onClick={() => { window.location.href = '/plan'; }}>
            {evening ? (tomorrow ? 'Change tomorrow' : 'Plan tomorrow') : 'Build a chain for today'}
          </Button>
          <Button variant="ghost" hint="close" onClick={() => setMode('helpful')}>
            End the day in the app
          </Button>
        </div>
      )}

      {!ended && mode === 'skip' && now && (
        <SkipChooser
          result={now}
          timeFormat={timeFormat}
          onSkip={handleSkipMany}
          onNotGoing={handleNotGoing}
          onAway={now.anchor && now.anchor.travelMinutes > 0 ? () => onAway(now.anchor!.id) : undefined}
          onClose={() => setMode('timeline')}
        />
      )}

      {!ended && mode === 'timeline' && data && (
        <>
          <div className="tv-actions">
            {now && now.prep.length > 0 && (
              <Button variant="quiet" hint="choose" onClick={() => setMode('skip')}>
                What can I skip?
              </Button>
            )}
            {now && now.anchor && now.phase === 'toward-anchor' && now.prep.some(st => !st.gate) && (
              <Button variant="quiet" hint="all done" onClick={onReadyToLeave}>
                I’m ready, just need to leave
              </Button>
            )}
          </div>

          <details className="tv-now-day">
            <summary className="tv-label">whole day · {dayBlocks.length} blocks</summary>
            <section aria-label="today's chain" style={{ display: 'flex', flexDirection: 'column', paddingTop: 8 }}>
              {dayBlocks.map(block => {
                const bState = deriveBlockState(block, clock);
                const isOpen = openBlock === block.id;
                const isAnchor = block.metadata?.role?.type === 'anchor';
                const isKeystone = isKeystoneBlock(block);
                return (
                  <React.Fragment key={block.id}>
                    <article
                      className={['tv-block', `tv-block--${bState}`, isKeystone ? 'tv-block--keystone' : ''].filter(Boolean).join(' ')}
                      onClick={() => setOpenBlock(isOpen ? null : block.id)}
                      style={{ cursor: 'default' }}
                    >
                      <div className="tv-block__time">{formatTime(block.startTime, timeFormat)}</div>
                      <div className="tv-block__gutter">
                        {bState === 'now' ? '›' : bState === 'past' ? (isKeystone ? '·' : '×') : ''}
                      </div>
                      <div className="tv-block__body">
                        <div className="tv-block__name" style={isAnchor ? { fontStyle: 'italic' } : undefined}>
                          {block.activityName}
                        </div>
                        <div className="tv-block__meta">{blockEnv(block)}</div>
                      </div>
                    </article>
                    {isOpen && bState !== 'past' && !isAnchor && (
                      <div style={{ display: 'flex', gap: 8, padding: '6px 0 6px 80px', borderBottom: '1px solid var(--rule)' }}>
                        <button className="tv-close" onClick={e => { e.stopPropagation(); handleComplete(block.id); }}>done</button>
                        <button className="tv-close" onClick={e => { e.stopPropagation(); handleSkip(block.id); }}>skip</button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </section>
          </details>

          <div className="tv-actions">
            <Button variant="ghost" hint="close" onClick={() => setMode('helpful')}>
              End the day in the app
            </Button>
          </div>
          <p className="tv-foot-note">{copy.footer[v]}</p>
        </>
      )}

      {!ended && mode === 'helpful' && (
        <FeltHelpfulView voice={v} onAnswer={handleFeltHelpful} onClose={() => setMode('timeline')} />
      )}

    </Page>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const DECLARABLE_STATES = ['starting_day', 'ready_for_anchor', 'mid_chain', 'at_anchor', 'missed_it', 'just_checking'] as const;

function FeltHelpfulView({ voice, onAnswer, onClose }: {
  voice: Register;
  onAnswer: (response: string) => void;
  onClose: () => void;
}) {
  const fh = copy.feltHelpful;
  const options = [
    { response: 'yes',        label: 'Yes, it helped.' },
    { response: 'somewhat',   label: 'Somewhat.' },
    { response: 'not_really', label: 'Not really.' },
  ];
  return (
    <div className="tv-prompt" role="dialog" aria-label="felt helpful">
      <div className="tv-prompt__header">
        <div className="tv-label">closing the day</div>
        <button className="tv-close" onClick={onClose}>back</button>
      </div>
      <h2 className="tv-prompt__title">{fh.title[voice]}</h2>
      <p className="tv-prompt__caption">{fh.caption[voice]}</p>
      <div className="tv-actions">
        {options.map(o => (
          <button key={o.response} className="tv-btn" onClick={() => onAnswer(o.response)}>
            <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{o.label}</span>
            <span className="tv-btn__hint">→</span>
          </button>
        ))}
      </div>
      <p className="tv-foot-note">{fh.footer[voice]}</p>
    </div>
  );
}
