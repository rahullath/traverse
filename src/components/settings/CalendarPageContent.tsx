import React, { useState, useEffect } from 'react';
import { Page, Card, Button, NetworkBanner } from '@/components/tv';
import { wrongLinkHint } from '@/lib/calendar/ical-url';

interface Source {
  id: string;
  name: string;
  type: 'google' | 'outlook' | 'ical' | 'manual';
  is_active: boolean;
  last_sync: string | null;
}

export interface Props {
  theme?: 'daylight' | 'lamp';
  density?: 'standard' | 'roomy';
  motion?: boolean;
  /** Google's keys are set on the server, so "Connect Google" works. */
  providers?: { google: boolean };
}

// Where to find the subscribe link, one short numbered list per place.
// Written for someone doing it for the first time, half awake.
type Kind = 'google' | 'outlook' | 'apple' | 'other';
const KINDS: Array<{ id: Kind; label: string; name: string; steps: React.ReactNode[]; note?: string }> = [
  {
    id: 'google', label: 'Google', name: 'Google Calendar',
    steps: [
      <>On a <strong>computer</strong>, open <strong>calendar.google.com</strong>. (The phone app can’t do this.)</>,
      <>Click the <strong>⚙ gear</strong> at the top right, then <strong>Settings</strong>.</>,
      <>On the left, under <strong>Settings for my calendars</strong>, click your calendar’s name.</>,
      <>Scroll down to <strong>Secret address in iCal format</strong> and copy it.</>,
      <>Paste it below.</>,
    ],
    note: 'Keep that link to yourself: anyone with it can see your calendar.',
  },
  {
    id: 'outlook', label: 'Outlook', name: 'Outlook calendar',
    steps: [
      <>On a <strong>computer</strong>, open <strong>outlook.com</strong> (work or uni: <strong>outlook.office.com</strong>) and sign in.</>,
      <>Click the <strong>⚙ gear</strong> at the top right, then <strong>Calendar</strong> → <strong>Shared calendars</strong>.</>,
      <>Under <strong>Publish a calendar</strong>, pick your calendar and <strong>Can view all details</strong>, then <strong>Publish</strong>.</>,
      <>Two links appear. Copy the <strong>ICS</strong> one (it ends in .ics), not HTML.</>,
      <>Paste it below.</>,
    ],
    note: 'No “Publish a calendar”? Your work or uni may have switched it off. Add those anchors in Plan by hand instead.',
  },
  {
    id: 'apple', label: 'iPhone', name: 'iCloud calendar',
    steps: [
      <>Open the <strong>Calendar</strong> app and tap <strong>Calendars</strong> at the bottom.</>,
      <>Tap the <strong>ⓘ</strong> next to your calendar.</>,
      <>Turn on <strong>Public Calendar</strong>, tap <strong>Share Link…</strong>, then <strong>Copy</strong>.</>,
      <>Paste it below.</>,
    ],
  },
  {
    id: 'other', label: 'Timetable', name: 'Timetable',
    steps: [
      <>Open your uni, school or work timetable.</>,
      <>Look for <strong>Subscribe</strong>, <strong>iCal</strong>, <strong>ICS</strong> or <strong>Add to calendar</strong>.</>,
      <>Copy that link (on a phone: press and hold it, then <strong>Copy Link</strong>).</>,
      <>Paste it below.</>,
    ],
  },
];

const synced = (s: Source) => (s.last_sync ? `synced ${new Date(s.last_sync).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'not synced yet');

export default function CalendarPageContent({ theme, density, motion = true, providers = { google: false } }: Props) {
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [online, setOnline] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>(providers.google ? 'outlook' : 'google');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);

  useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    const params = new URLSearchParams(window.location.search);
    if (params.get('success')) setBanner(`Google Calendar is connected.${params.get('warning') ? ' The first sync didn’t finish; tap “Sync now”.' : ''}`);
    if (params.get('error')) setBanner('Connecting Google didn’t finish. Try again.');

    loadSources().finally(() => setLoading(false));
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const loadSources = () =>
    fetch('/api/calendar/sources')
      .then(r => (r.ok ? r.json() : { sources: [] }))
      .then(d => setSources(d.sources ?? []))
      .catch(() => setBanner('Couldn’t load your calendars. Check the connection and reload.'));

  const syncSource = async (source: Source) => {
    setSyncing(source.id);
    try {
      const res = await fetch(`/api/calendar/sync?source_id=${source.id}`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.queued) throw new Error(body.result?.errors?.[0] || body.error || 'sync failed');
      const r = body.result ?? {};
      const n = (r.events_added ?? 0) + (r.events_updated ?? 0);
      setBanner(`${source.name}: ${n ? `${n} event${n === 1 ? '' : 's'} ready to pick in Plan` : 'synced, nothing new'}.`);
      await loadSources();
    } catch (e) {
      setBanner(`Couldn’t sync ${source.name}: ${e instanceof Error ? e.message : 'try again'}.`);
    } finally {
      setSyncing(null);
    }
  };

  const hint = wrongLinkHint(url);
  const current = KINDS.find(k => k.id === kind)!;

  const addLink = async () => {
    if (!url.trim()) { setBanner('Paste the calendar link first.'); return; }
    if (hint) { setBanner(hint); return; }
    setAdding(true);
    try {
      const res = await fetch('/api/calendar/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: current.name, type: 'ical', url: url.trim(), color: '#3e5b7e', sync_frequency: 60 }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.queued) throw new Error(body.error || body.message || 'Couldn’t add that link.');
      setUrl('');
      setSources(s => [...s, body.source]);
      await syncSource(body.source);
    } catch (e) {
      setBanner(e instanceof Error ? e.message : 'Couldn’t add that link.');
    } finally {
      setAdding(false);
    }
  };

  const connectGoogle = async () => {
    setConnecting(true);
    try {
      const createRes = await fetch('/api/calendar/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Google Calendar', type: 'google', color: '#3e5b7e', sync_frequency: 60 }),
      });
      if (!createRes.ok) throw new Error('could not create source');
      const { source } = await createRes.json();
      const authRes = await fetch('/api/calendar/google/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId: source.id }),
      });
      if (!authRes.ok) {
        await fetch(`/api/calendar/sources?id=${source.id}`, { method: 'DELETE' }).catch(() => {});
        throw new Error('could not start authorization');
      }
      const { authUrl } = await authRes.json();
      window.location.href = authUrl;
    } catch {
      setConnecting(false);
      setBanner('Couldn’t start connecting Google. Try again, or paste a link below.');
    }
  };

  const remove = async (source: Source) => {
    const res = await fetch(`/api/calendar/sources?id=${source.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res || !res.ok) { setBanner(`Couldn’t remove ${source.name}. Try again.`); return; }
    setSources(s => s.filter(x => x.id !== source.id));
  };

  const active = sources.filter(s => s.is_active);
  const google = active.find(s => s.type === 'google') ?? null;

  return (
    <Page theme={theme} density={density} motion={motion} active="settings">
      <header className="tv-head">
        <div className="tv-head__date">settings · calendar</div>
        <div className="tv-head__clock">{active.length ? `${active.length} connected` : ''}</div>
      </header>

      <h1 className="tv-display" style={{ fontSize: 26 }}>Bring in your calendar</h1>
      <p className="tv-prose">
        Its events show up in Plan for you to pick as anchors. Nothing is added on its own. Only each event’s title and time are kept.
      </p>

      {!online && <NetworkBanner variant="offline" />}
      {banner && (
        <Card variant="quote">
          <p className="tv-prose" style={{ margin: 0 }}>{banner}</p>
        </Card>
      )}

      {!loading && active.length > 0 && (
        <section aria-label="your calendars">
          {active.map(s => (
            <article key={s.id} className="tv-connect-row">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div className="tv-connect-row__name">{s.name}</div>
                <div className="tv-connect-row__meta">{synced(s)}</div>
              </div>
              <Button variant="quiet" className="tv-inline-btn" disabled={!online || syncing === s.id} onClick={() => syncSource(s)}>
                {syncing === s.id ? 'syncing…' : 'Sync now'}
              </Button>
              <Button variant="quiet" className="tv-inline-btn" onClick={() => remove(s)}>Remove</Button>
            </article>
          ))}
          <div className="tv-actions">
            <Button variant="ghost" hint="→" onClick={() => { window.location.href = '/plan'; }}>Pick anchors in Plan</Button>
          </div>
        </section>
      )}

      {!loading && providers.google && !google && (
        <section>
          <Button variant="primary" hint={connecting ? '…' : '→'} disabled={!online || connecting} onClick={connectGoogle}>
            {connecting ? 'Opening Google…' : 'Connect Google Calendar'}
          </Button>
          <p className="tv-ui-s" style={{ margin: '6px 0 0', color: 'var(--ink-mute)' }}>
            One tap: Google asks you to allow read-only access, then you’re back here.
          </p>
          <p className="tv-ui-s" style={{ margin: '6px 0 0', color: 'var(--ink-mute)' }}>
            For now Google may say “Google hasn’t verified this app” while its review is pending. That’s temporary:
            tap <strong>Advanced</strong>, then <strong>Go to traverse</strong>. Or paste a link below instead.
          </p>
        </section>
      )}

      {!loading && (
        <Card>
          <div className="tv-label">{providers.google ? 'other calendars: paste a link' : 'paste your calendar’s link'}</div>
          <p className="tv-ui-s" style={{ margin: '6px 0 10px' }}>Where is your calendar?</p>
          <div className="tv-seg" role="group" aria-label="where your calendar is">
            {KINDS.map(k => (
              <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
            ))}
          </div>
          <ol className="tv-ui" style={{ margin: '14px 0 6px', paddingLeft: 20, lineHeight: 1.55, display: 'grid', gap: 6 }}>
            {current.steps.map((st, i) => <li key={i}>{st}</li>)}
          </ol>
          {current.note && <p className="tv-ui-s" style={{ margin: '0 0 6px', color: 'var(--ink-mute)' }}>{current.note}</p>}
          <input
            className="tv-ui"
            aria-label="calendar link"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Paste the link here"
            value={url}
            onChange={e => setUrl(e.target.value)}
            style={{ border: '1px solid var(--rule-strong)', padding: '12px', background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--mono)', fontSize: 13, width: '100%', boxSizing: 'border-box', marginTop: 8 }}
          />
          {hint && <p className="tv-ui-s" role="alert" style={{ margin: '6px 0 0', color: 'var(--accent)' }}>{hint}</p>}
          <div className="tv-actions">
            <Button variant="primary" hint={adding ? '…' : '→'} disabled={!online || adding || !url.trim()} onClick={addLink}>
              {adding ? 'Adding…' : 'Add this calendar'}
            </Button>
          </div>
        </Card>
      )}

      <div className="tv-actions">
        <Button variant="ghost" onClick={() => { window.location.href = '/settings'; }}>← back to settings</Button>
      </div>
    </Page>
  );
}
