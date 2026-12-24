// Where to get help when it's more than "stuck", for the country the device
// is in (src/lib/regions). Plain links: nothing is recorded about who opens
// this or when, and the country choice stays on the device.

import React, { useEffect, useState } from 'react';
import { REGIONS, ANYWHERE, deviceRegion, chooseRegion, regionByCode, type Region } from '@/lib/regions';

function useRegion(): [Region | null, (code: string) => void] {
  // Decided after mount: the server doesn't know where the device is.
  const [region, setRegion] = useState<Region | null>(null);
  useEffect(() => { setRegion(deviceRegion()); }, []);
  const change = (code: string) => { chooseRegion(code); setRegion(regionByCode(code) ?? ANYWHERE); };
  return [region, change];
}

function Lines({ region }: { region: Region }) {
  return (
    <>
      {region.urgent.map(l => (
        <div key={l.name} className="tv-setting">
          <div className="tv-setting__label">
            <span className="tv-setting__name">{l.name}</span>
            <span className="tv-setting__hint">{l.what}</span>
          </div>
          <a className="tv-btn tv-btn--quiet tv-inline-btn" href={l.href}
            {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{l.action}</a>
        </div>
      ))}
      <p className="tv-ui-s" style={{ margin: '8px 0 0' }}>
        <a href={region.emergency.href} style={{ color: 'var(--accent)' }}>{region.emergency.text}</a>
      </p>
    </>
  );
}

function Therapy({ region }: { region: Region }) {
  const t = region.therapy;
  if (!t) return null;
  return (
    <p className="tv-prose" style={{ margin: 0 }}>
      <strong>{t.name}.</strong> {t.what}{' '}
      <a href={t.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>{t.action}</a>.
    </p>
  );
}

function Where({ region, onChange }: { region: Region; onChange: (code: string) => void }) {
  return (
    <label className="tv-ui-s" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
      <span>help for</span>
      <select aria-label="which country's help to show" value={region.code} onChange={e => onChange(e.target.value)}
        style={{ font: 'inherit', background: 'transparent', color: 'var(--ink)', border: '1px solid var(--rule)', padding: '2px 4px' }}>
        {REGIONS.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
        <option value={ANYWHERE.code}>{ANYWHERE.name}</option>
      </select>
    </label>
  );
}

/** Settings: always visible, calm. */
export function HelpCard() {
  const [region, change] = useRegion();
  return (
    <section className="tv-card" aria-label="if it's more than a hard day" style={{ marginTop: 16 }}>
      <div className="tv-label">if it’s more than a hard day</div>
      <p className="tv-prose" style={{ margin: 0 }}>
        traverse helps with getting started. It isn’t a crisis service. These are:
      </p>
      {region && (
        <>
          <Lines region={region} />
          {region.therapy && (
            <div style={{ borderTop: '1px solid var(--rule)', marginTop: 12, paddingTop: 12 }}>
              <Therapy region={region} />
            </div>
          )}
          <Where region={region} onChange={change} />
        </>
      )}
    </section>
  );
}

/** Inside "can't get going": one quiet line, opens on tap. */
export function HelpQuiet() {
  const [region, change] = useRegion();
  return (
    <details className="tv-now-help">
      <summary className="tv-ui-s" style={{ cursor: 'pointer' }}>If this is more than stuck</summary>
      {region && (
        <div style={{ paddingTop: 8 }}>
          <Lines region={region} />
          {region.therapy && <div style={{ marginTop: 12 }}><Therapy region={region} /></div>}
          <Where region={region} onChange={change} />
        </div>
      )}
    </details>
  );
}
