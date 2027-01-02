import React, { useEffect, useState } from 'react';
import { weatherOn, setWeatherOn, searchTown, type Town } from '@/lib/now/weather';
import { loadPlace, savePlace } from '@/lib/now/local-store';
import { giveLinks } from '@/lib/donate';
import { sourceUrl, licenceUrl } from '@/lib/site';
import { Page, Setting, Seg, Card, Button, HelpCard, TherapyCard, resetTour } from '@/components/tv';
import { DEFAULT_WAKE, SLEEP_CHOICES, hoursBefore, rememberOldWake, type Rhythm } from '@/lib/rhythm';
import { forgetDay } from '@/lib/pwa/forget';
import { GuestAccount } from './GuestAccount';
import { DOSE_PRESETS, MAX_DOSES, newDoseId, type Dose } from '@/lib/meds';

/**
 * Meds at your own times. A dose is a time and the words you use for it.
 * Today mentions it around then; nothing is counted.
 */
/**
 * Weather, opt-in and on this device only. It needs the rough place daylight
 * uses; turning it on asks for one if there isn't one yet.
 */
function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function WeatherSetting() {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [town, setTown] = useState('');
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [finding, setFinding] = useState(false);
  useEffect(() => setOn(weatherOn()), []);
  const done = () => { setWeatherOn(true); setOn(true); setNote(null); setTowns(null); setAsking(false); };
  const askTown = (why: string) => { setNote(why); setAsking(true); };
  const turnOn = () => {
    if (loadPlace()) return done();
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return askTown('This browser can’t share a location. Type your town instead.');
    }
    setNote('Asking for your rough location…');
    navigator.geolocation.getCurrentPosition(
      pos => { savePlace({ lat: pos.coords.latitude, lon: pos.coords.longitude }); done(); },
      err => askTown(err.code === 1
        ? isIOS()
          ? 'Location is off for this site. To allow it: Settings › Privacy & Security › Location Services › Safari Websites › While Using. Or just type your town.'
          : 'Location wasn’t shared. You can allow it in your browser’s site settings, or just type your town.'
        : 'Couldn’t get a location just now. Type your town instead.'),
      { enableHighAccuracy: false, maximumAge: 7 * 24 * 60 * 60_000, timeout: 15_000 },
    );
  };
  const find = async () => {
    setFinding(true);
    try {
      const found = await searchTown(town);
      setTowns(found);
      if (!found.length) setNote('No town by that name. Try a nearby city.');
    } catch {
      setNote('Couldn’t look that up just now. Try again in a bit.');
    } finally {
      setFinding(false);
    }
  };
  return (
    <section aria-label="weather">
      <Setting name="Weather"
        hint="One line on Today if rain, snow, ice, wind or heat is due around when you leave. Your device asks Open-Meteo, a free weather service, for your rough area (about 10 km). It never comes to us."
        control={<Seg value={on ? 'on' : 'off'} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}
          onChange={(v) => { if (v === 'on') turnOn(); else { setWeatherOn(false); setOn(false); setAsking(false); setNote(null); } }} />} />
      {note && <p className="tv-ui-s" role="status" style={{ margin: '0 0 8px', color: 'var(--ink-soft)' }}>{note}</p>}
      {asking && !on && (
        <form className="tv-chain__line" style={{ marginBottom: 8 }} onSubmit={e => { e.preventDefault(); void find(); }}>
          <input className="tv-field__input tv-chain__name" aria-label="your town" placeholder="Your town or city"
            value={town} onChange={e => setTown(e.target.value)} />
          <button type="submit" className="tv-btn tv-btn--quiet tv-inline-btn" disabled={town.trim().length < 2 || finding}>
            {finding ? '…' : 'Find'}
          </button>
        </form>
      )}
      {asking && !on && towns && towns.length > 0 && (
        <div className="tv-actions" style={{ marginBottom: 8 }}>
          {towns.map(t => (
            <button key={`${t.lat},${t.lon}`} type="button" className="tv-btn tv-btn--quiet"
              onClick={() => { savePlace({ lat: t.lat, lon: t.lon }); done(); }}>
              <span>{t.name}</span><span className="tv-btn__hint">{t.area}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function MedsSettings({ doses, onChange }: { doses: Dose[]; onChange: (next: Dose[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [at, setAt] = useState('19:30');
  const sorted = [...doses].sort((a, b) => a.at.localeCompare(b.at));
  const add = (d: { label: string; at: string }) => {
    onChange([...doses, { id: newDoseId(), label: d.label.trim() || d.at, at: d.at }]);
    setAdding(false); setLabel(''); setAt('19:30');
  };
  const field: React.CSSProperties = { border: '1px solid var(--rule-strong)', padding: '6px 8px', background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--mono)', fontSize: 13 };
  return (
    <section id="meds" aria-label="meds" data-tour-target="meds">
      <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>meds</div>
      <p className="tv-ui-s" style={{ margin: '0 0 8px' }}>
        If you take any, add when. Today mentions each one around its time, in your words. Only you see it, and
        nothing is counted.
      </p>
      {sorted.map(d => (
        <div key={d.id} className="tv-profile-row">
          <div className="tv-profile-row__label">{d.label} <span className="tv-ui-s">· {d.at}</span></div>
          <button className="tv-close" aria-label={`remove ${d.label}`} onClick={() => onChange(doses.filter(x => x.id !== d.id))}>remove</button>
        </div>
      ))}
      {doses.length < MAX_DOSES && !adding && (
        <button className="tv-btn" onClick={() => setAdding(true)}>
          <span>+ add a time</span><span className="tv-btn__hint">{doses.length ? 'another one' : 'optional'}</span>
        </button>
      )}
      {adding && (
        <Card>
          <div className="tv-label">when do you take it?</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0 10px' }}>
            {DOSE_PRESETS.filter(p => !doses.some(d => d.label === p.label)).map(p => (
              <button key={p.label} className="tv-btn tv-btn--quiet" style={{ width: 'auto' }} onClick={() => { setLabel(p.label); setAt(p.at); }}>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input aria-label="dose name" placeholder="e.g. after dinner" value={label} onChange={e => setLabel(e.target.value)} style={{ ...field, fontFamily: 'var(--serif)', fontSize: 15, flex: '1 1 160px' }} />
            <span className="tv-ui-s">around</span>
            <input type="time" aria-label="dose time" value={at} onChange={e => setAt(e.target.value)} style={field} />
          </div>
          <div className="tv-actions">
            <Button variant="primary" hint="save" onClick={() => add({ label, at })}>Add</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </Card>
      )}
    </section>
  );
}

type Theme = 'daylight' | 'lamp';
type Motion = 'full' | 'off';
type Density = 'standard' | 'roomy';
type Voice = 'plain' | 'clinical' | 'warm';
type TimeFormat = 'clock' | 'chunks';
type Anchorless = 'choice' | 'suggest' | 'refuse';

export interface Props {
  email: string;
  /** Set for someone using traverse without a login yet. */
  guest?: { name: string; google: boolean } | null;
  theme: Theme;
  motion: Motion;
  density: Density;
  voice: Voice;
  timeFormat: TimeFormat;
  anchorless: Anchorless;
  /** Saved rhythm, or a starting point from onboarding. */
  rhythm?: Rhythm;
  rhythmSaved?: boolean;
  meds?: Dose[];
}

const GIVE = giveLinks(import.meta.env.PUBLIC_DONATION_URL as string | undefined);

function save(patch: Record<string, unknown>) {
  fetch('/api/auth/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  }).catch(() => {});
}

export default function SettingsPageContent({ email, guest = null, theme: initTheme, motion: initMotion, density: initDensity, voice: initVoice, timeFormat: initTimeFormat, anchorless: initAnchorless, rhythm: initRhythm = { wake: DEFAULT_WAKE, hours: 8 }, rhythmSaved = false, meds: initMeds = [] }: Props) {
  const [meds, setMeds] = useState<Dose[]>(initMeds);
  const saveMeds = (next: Dose[]) => { setMeds(next); save({ meds: next }); };
  const [rhythm, setRhythm] = useState<Rhythm>(initRhythm);
  const [rhythmIsSaved, setRhythmIsSaved] = useState(rhythmSaved);
  const saveRhythm = (next: Rhythm) => {
    if (next.wake !== rhythm.wake) rememberOldWake(rhythm.wake);
    setRhythm(next);
    setRhythmIsSaved(true);
    save({ rhythm: next });
  };
  const [theme, setTheme] = useState<Theme>(initTheme);
  const [motion, setMotion] = useState<Motion>(initMotion);
  const [deleting, setDeleting] = useState(false);
  // Back from adding a login: say how it went, once.
  const [accountNote, setAccountNote] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('saved') === '1') setAccountNote('Saved. You can sign in with that from any device now.');
    else if (q.get('link') === 'exists') setAccountNote('That Google account already has its own traverse. Use a different one, or an email and password.');
    else if (q.get('link')) setAccountNote('Google didn’t finish. Nothing changed; try again whenever you like.');
    else return;
    window.history.replaceState(null, '', '/settings#account');
  }, []);

  return (
    <Page theme={theme} density={initDensity} motion={motion === 'full'} active="settings">
      <header className="tv-head">
        <div className="tv-head__date">comfort & focus</div>
        <div className="tv-head__clock">settings</div>
      </header>

      <h1 className="tv-display" style={{ fontSize: 28 }}>Settings</h1>
      <p className="tv-prose">
        These follow you across devices. Nothing here is analysed.
      </p>

      <section>
        <div className="tv-label" style={{ paddingTop: 8, paddingBottom: 4 }}>look</div>

        <Setting name="Theme" hint="Paper-light is the default. Lamp is a low-stim warm dark, not pure black."
          control={
            <Seg value={theme} options={[{ value: 'daylight', label: 'Daylight' }, { value: 'lamp', label: 'Lamp' }]}
              onChange={(v) => { setTheme(v as Theme); save({ theme: v }); }} />
          } />

      </section>

      <Setting name="Your chain" hint="The steps between bed and the door. Add, remove, rename or reorder them."
        control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/plan#chain'; }}>Edit</Button>} />

      <section id="rhythm" aria-label="your rhythm" data-tour-target="rhythm">
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>your rhythm</div>
        <p className="tv-ui-s" style={{ margin: '0 0 8px' }}>
          Most adults do best on 7 or more hours, and waking at about the same time each day helps as much as the hours
          do. Tonight’s suggestion on Today works back from here. It’s a suggestion, never a score.
        </p>

        <Setting name="Usual wake time" hint="Roughly when you’d like to be up on an ordinary day. A plan can ask for earlier."
          control={
            <input type="time" aria-label="usual wake time" className="tv-field__input" value={rhythm.wake}
              onChange={e => { if (/^\d{2}:\d{2}$/.test(e.target.value)) saveRhythm({ ...rhythm, wake: e.target.value }); }} />
          } />

        <Setting name="Sleep you need"
          hint={`Asleep around ${hoursBefore(rhythm.wake, rhythm.hours)} for ${rhythm.wake}.${rhythmIsSaved ? '' : ' Not saved yet: pick one to keep it.'}`}
          control={
            <Seg value={String(rhythm.hours)}
              options={SLEEP_CHOICES.map(h => ({ value: String(h), label: Number.isInteger(h) ? `${h}h` : `${Math.floor(h)}½` }))}
              onChange={(v) => saveRhythm({ ...rhythm, hours: Number(v) })} />
          } />
      </section>

      <MedsSettings doses={meds} onChange={saveMeds} />

      <WeatherSetting />

      <section>
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>data & connections</div>

        <Setting name="Calendar" hint="Connect Google, or paste a calendar link, to pull anchors in."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/settings/calendar'; }}>Open</Button>} />

        <Setting name="Travel profiles" hint="Reusable location-to-location travel times and lateness overrides."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/settings/travel'; }}>Open</Button>} />

      </section>

      <section id="account">
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>account</div>
        {accountNote && <p className="tv-ui-s" role="status" style={{ margin: '4px 0' }}>{accountNote}</p>}

        {guest ? (
          // No "sign out" for a guest: there'd be no way back in.
          <>
            {guest.name && <Setting name="Using traverse as" hint="Just a name, kept with your guest account." control={<span className="tv-ui-s">{guest.name}</span>} />}
            <GuestAccount google={guest.google} />
          </>
        ) : (
          <>
            <Setting name="Signed in as" hint="Only used to restore chains between devices." control={<span className="tv-ui-s">{email}</span>} />

            <Setting name="Sign out" hint="Ends this session on this device."
              control={
                <form method="POST" action="/api/auth/logout" onSubmit={() => forgetDay()}>
                  <button className="tv-btn tv-btn--quiet tv-inline-btn" type="submit">Sign out</button>
                </form>
              } />
          </>
        )}

        <Setting name="Export my data" hint="Your raw preferences record, as stored."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/api/auth/preferences'; }}>Export</Button>} />

        <Setting name="Delete account" hint="Removes your account and everything stored with it. Permanent. There is no undo."
          control={!deleting
            ? <Button variant="quiet" className="tv-inline-btn" onClick={() => setDeleting(true)}>Delete…</Button>
            : <span className="tv-ui-s">below ↓</span>} />

        {deleting && <DeleteAccount onCancel={() => setDeleting(false)} />}
      </section>

      <div className="tv-actions">
        <Button variant="quiet" hint="2 min" onClick={() => { resetTour(); window.location.href = '/today?tour'; }}>
          Show the tour again
        </Button>
      </div>

      <section aria-label="feedback and sharing" data-tour-target="tell-us">
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>tell us · pass it on</div>
        <Setting name="Send feedback" hint="Something broke, an idea, or kind words. Goes straight to the person who makes traverse."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/feedback?from=/settings'; }}>Write</Button>} />
        <Setting name="Share traverse" hint="Send it to someone who’d get it: share sheet, WhatsApp, email or a QR code."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/share'; }}>Share</Button>} />
      </section>

      <TherapyCard />
      <HelpCard />

      <Card variant="quote" style={{ marginTop: 16 }}>
        <div className="tv-label">a note</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          Nothing is logged for analytics, and no model of your behaviour is built. The point of this software is that you can stop using it when you no longer need it. Not that you stay forever. <a href="/privacy" style={{ color: 'var(--accent)' }}>What’s kept, and where</a>.
        </p>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <div className="tv-label">tracking habits?</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          traverse doesn't track habits or streaks. It helps you get through today. If you want a tracker,{' '}
          <a href="https://loophabits.org" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>Loop Habit Tracker</a>{' '}
          is a good one: free, open source, no ads, and your data stays on your phone. We're not affiliated; we just like it.
        </p>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <div className="tv-label">support traverse</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          traverse is free and stays free: no trial, no paywall, nothing gets locked.
          {GIVE.length > 0 ? (
            <>
              {' '}If it's carried some of the load for you and you have spare to give,{' '}
              <a href={GIVE[0].url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>a small donation</a>{' '}
              keeps it running. Entirely optional.
            </>
          ) : null}{' '}
          <a href="/support" style={{ color: 'var(--accent)' }}>Where it goes, and free ways to help</a>.
        </p>
        <p className="tv-ui-s" style={{ margin: '8px 0 0' }}>
          Open source under the <a href={licenceUrl()} target="_blank" rel="noopener noreferrer license" style={{ color: 'var(--accent)' }}>AGPL-3.0</a>.{' '}
          <a href={sourceUrl()} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>The code is on GitHub</a>.
        </p>
      </Card>

      <div className="tv-actions" style={{ marginTop: 8 }}>
        <Button hint="→" onClick={() => { window.location.href = '/clinical'; }}>Read the clinical reasoning</Button>
        <Button variant="ghost" onClick={() => { window.location.href = '/today'; }}>← back to today</Button>
      </div>
    </Page>
  );
}

function DeleteAccount({ onCancel }: { onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmDelete = async () => {
    setWorking(true);
    setError(null);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ confirm: 'delete' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.queued) throw new Error(body.message || "Couldn't delete the account. Nothing was removed.");
      forgetDay();
      window.location.href = '/login';
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete the account. Nothing was removed.");
      setWorking(false);
    }
  };

  return (
    <Card variant="quote" style={{ marginTop: 8 }}>
      <div className="tv-label">delete account · permanent</div>
      <p className="tv-prose" style={{ margin: 0 }}>
        This deletes your plans, anchors, travel profiles, preferences and sign-in. Export first if you want a copy. Type <strong>delete</strong> to confirm.
      </p>
      <input
        aria-label="type delete to confirm"
        value={typed}
        onChange={e => setTyped(e.target.value)}
        autoComplete="off"
        style={{ border: '1px solid var(--rule-strong)', padding: '8px 10px', background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--mono)', fontSize: 14, marginTop: 8 }}
      />
      {error && <p className="tv-prose" role="alert" style={{ margin: '8px 0 0' }}>{error}</p>}
      <div className="tv-actions">
        <Button variant="primary" hint={working ? '…' : 'permanent'} onClick={() => { if (typed.trim().toLowerCase() === 'delete' && !working) confirmDelete(); }}>
          Delete my account
        </Button>
        <Button variant="ghost" onClick={onCancel}>Keep my account</Button>
      </div>
    </Card>
  );
}
