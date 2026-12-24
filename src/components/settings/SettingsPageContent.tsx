import React, { useEffect, useState } from 'react';
import { weatherOn, setWeatherOn } from '@/lib/now/weather';
import { loadPlace, savePlace } from '@/lib/now/local-store';
import { giveLinks } from '@/lib/donate';
import { sourceUrl, licenceUrl } from '@/lib/site';
import { Page, Setting, Seg, Card, Button, HelpCard, resetTour } from '@/components/tv';
import { SLEEP_CHOICES, hoursBefore, type Rhythm } from '@/lib/rhythm';
import { DOSE_PRESETS, MAX_DOSES, newDoseId, type Dose } from '@/lib/meds';

/**
 * Meds at your own times. A dose is a time and the words you use for it.
 * Today mentions it around then; nothing is counted.
 */
/**
 * Weather, opt-in and on this device only. It needs the rough place daylight
 * uses; turning it on asks for one if there isn't one yet.
 */
function WeatherSetting() {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setOn(weatherOn()), []);
  const turnOn = () => {
    const done = () => { setWeatherOn(true); setOn(true); setNote(null); };
    if (loadPlace()) return done();
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setNote('This browser can’t share a rough location, so weather can’t work here.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => { savePlace({ lat: pos.coords.latitude, lon: pos.coords.longitude }); done(); },
      () => setNote('No location shared, so weather stays off. That’s fine.'),
      { enableHighAccuracy: false, maximumAge: 7 * 24 * 60 * 60_000, timeout: 15_000 },
    );
  };
  return (
    <section aria-label="weather">
      <Setting name="Weather"
        hint="Rain, snow, ice, strong wind or heat around when you leave, on Today. When on, this device asks Open-Meteo, a free weather service, for the forecast at your rough location (to about 10 km), about once an hour. It never goes to us, and nothing is kept."
        control={<Seg value={on ? 'on' : 'off'} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}
          onChange={(v) => { if (v === 'on') turnOn(); else { setWeatherOn(false); setOn(false); } }} />} />
      {note && <p className="tv-ui-s" style={{ margin: '0 0 8px', color: 'var(--ink-soft)' }}>{note}</p>}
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

export default function SettingsPageContent({ email, theme: initTheme, motion: initMotion, density: initDensity, voice: initVoice, timeFormat: initTimeFormat, anchorless: initAnchorless, rhythm: initRhythm = { wake: '08:00', hours: 8 }, rhythmSaved = false, meds: initMeds = [] }: Props) {
  const [meds, setMeds] = useState<Dose[]>(initMeds);
  const saveMeds = (next: Dose[]) => { setMeds(next); save({ meds: next }); };
  const [rhythm, setRhythm] = useState<Rhythm>(initRhythm);
  const [rhythmIsSaved, setRhythmIsSaved] = useState(rhythmSaved);
  const saveRhythm = (next: Rhythm) => {
    setRhythm(next);
    setRhythmIsSaved(true);
    save({ rhythm: next });
  };
  const [theme, setTheme] = useState<Theme>(initTheme);
  const [motion, setMotion] = useState<Motion>(initMotion);
  const [density, setDensity] = useState<Density>(initDensity);
  const [voice, setVoice] = useState<Voice>(initVoice);
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(initTimeFormat);
  const [anchorless, setAnchorless] = useState<Anchorless>(initAnchorless);
  const [deleting, setDeleting] = useState(false);

  return (
    <Page theme={theme} density={density} motion={motion === 'full'} active="settings">
      <header className="tv-head">
        <div className="tv-head__date">comfort & focus</div>
        <div className="tv-head__clock">settings</div>
      </header>

      <h1 className="tv-display" style={{ fontSize: 28 }}>How should the app feel today?</h1>
      <p className="tv-prose">
        These settings sync to your account so they follow you across devices. No analytics, no behavioural model, just comfort preferences.
      </p>

      <section>
        <div className="tv-label" style={{ paddingTop: 8, paddingBottom: 4 }}>sensory</div>

        <Setting name="Theme" hint="Paper-light is the default. Lamp is a low-stim warm dark, not pure black."
          control={
            <Seg value={theme} options={[{ value: 'daylight', label: 'Daylight' }, { value: 'lamp', label: 'Lamp' }]}
              onChange={(v) => { setTheme(v as Theme); save({ theme: v }); }} />
          } />

        <Setting name="Motion" hint="Animations are already minimal. You can remove them entirely."
          control={
            <Seg value={motion} options={[{ value: 'full', label: 'Subtle' }, { value: 'off', label: 'None' }]}
              onChange={(v) => { setMotion(v as Motion); save({ motion: v }); }} />
          } />

        <Setting name="Density" hint="Roomy if you find dense text overwhelming."
          control={
            <Seg value={density} options={[{ value: 'roomy', label: 'Roomy' }, { value: 'standard', label: 'Standard' }]}
              onChange={(v) => { setDensity(v as Density); save({ density: v }); }} />
          } />
      </section>

      <section>
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>language</div>

        <Setting name="Voice" hint="How the app phrases things. Plain is default. Clinical is for clinicians or coregulators. Warm is more personable."
          control={
            <Seg value={voice} options={[{ value: 'plain', label: 'Plain' }, { value: 'clinical', label: 'Clinical' }, { value: 'warm', label: 'Warm' }]}
              onChange={(v) => { setVoice(v as Voice); save({ voice: v }); }} />
          } />

        <Setting name="Time format" hint="Clock numbers can be hard to feel. Chunks (morning / afternoon) match how time blindness perceives the day."
          control={
            <Seg value={timeFormat} options={[{ value: 'clock', label: 'Clock' }, { value: 'chunks', label: 'Chunks' }]}
              onChange={(v) => { setTimeFormat(v as TimeFormat); save({ timeFormat: v }); }} />
          } />

        <Setting name="Anchor-less days" hint="When you open the app without a fixed event in mind."
          control={
            <Seg value={anchorless} options={[{ value: 'choice', label: 'Ask me' }, { value: 'suggest', label: 'Suggest' }, { value: 'refuse', label: 'Rest' }]}
              onChange={(v) => { setAnchorless(v as Anchorless); save({ anchorless: v }); }} />
          } />
      </section>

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

        <Setting name="Calendar" hint="Connect Google or Microsoft to pull anchors in, or export a chain as .ics."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/settings/calendar'; }}>Open</Button>} />

        <Setting name="Travel profiles" hint="Reusable location-to-location travel times and lateness overrides."
          control={<Button variant="quiet" className="tv-inline-btn" onClick={() => { window.location.href = '/settings/travel'; }}>Open</Button>} />

      </section>

      <section>
        <div className="tv-label" style={{ paddingTop: 16, paddingBottom: 4 }}>account</div>

        <Setting name="Signed in as" hint="Only used to restore chains between devices." control={<span className="tv-ui-s">{email}</span>} />

        <Setting name="Sign out" hint="Ends this session on this device."
          control={
            <form method="POST" action="/api/auth/logout">
              <button className="tv-btn tv-btn--quiet tv-inline-btn" type="submit">Sign out</button>
            </form>
          } />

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

      <HelpCard />

      <Card variant="quote" style={{ marginTop: 16 }}>
        <div className="tv-label">a note</div>
        <p className="tv-prose" style={{ margin: 0 }}>
          Nothing is logged for analytics, and no model of your behaviour is built. The point of this software is that you can stop using it when you no longer need it. Not that you stay forever.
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
