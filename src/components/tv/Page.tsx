import React from 'react';
import { Footer } from './Footer';
import { Sidebar } from './Sidebar';
import { ReportProblem } from './ReportProblem';
import { Tour } from './Tour';
import type { RouteKey } from './nav';

interface PageProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  motion?: boolean;
  theme?: 'daylight' | 'lamp';
  density?: 'standard' | 'roomy';
  active?: RouteKey;
  wide?: boolean;
  /** False on screens outside the tabs (first run): no tab bar to wander off to. */
  nav?: boolean;
}

export function Page({ children, header, motion = true, theme, density, active, wide, nav = true }: PageProps) {
  const style: React.CSSProperties = density === 'roomy' ? { ['--density' as string]: '1.15' } : {};
  return (
    <div
      className="tv-app"
      data-theme={theme ?? undefined}
      data-motion={motion ? undefined : 'off'}
      style={style}
    >
      {nav && <Sidebar active={active} />}
      {active && <ReportProblem />}
      <div className="tv-content">
        {header && header}
        <main id="main" tabIndex={-1} className={`tv-page${motion ? ' tv-fade' : ''}`} data-wide={wide ? 'true' : undefined}>
          {children}
        </main>
      </div>
      {nav && <Footer active={active} />}
      {active && <Tour page={active} theme={theme ?? undefined} />}
    </div>
  );
}
