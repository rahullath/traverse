import { describe, it, expect, beforeEach } from 'vitest';
import { REGIONS, ANYWHERE, regionByCode, regionFromTimeZone, deviceRegion, chooseRegion } from '@/lib/regions';

describe('regions', () => {
  beforeEach(() => localStorage.clear());

  it('every country has an emergency line, urgent help and where it was checked', () => {
    for (const r of [...REGIONS, ANYWHERE]) {
      expect(r.code, r.name).toMatch(/^[a-z]{2}$/);
      expect(r.emergency.href, r.name).toMatch(/^(tel:|https:)/);
      expect(r.urgent.length, r.name).toBeGreaterThan(0);
      for (const l of r.urgent) expect(l.href, l.name).toMatch(/^(tel:\+?\d+|sms:\d+|https:\/\/)/);
      expect(r.checked.length, r.name).toBeGreaterThan(0);
      for (const c of r.checked) expect(c.source).toMatch(/^https:\/\//);
    }
  });

  it('codes and time zones never clash', () => {
    const codes = REGIONS.map(r => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    const zones = REGIONS.flatMap(r => r.timeZones);
    expect(new Set(zones).size).toBe(zones.length);
  });

  it('guesses from the time zone, and the user’s choice wins', () => {
    expect(regionFromTimeZone('Europe/London')?.code).toBe('gb');
    expect(regionFromTimeZone('Asia/Kolkata')?.code).toBe('in');
    expect(regionFromTimeZone('Asia/Tokyo')).toBeNull();
    expect(regionByCode('UK')?.code).toBe('gb');
    chooseRegion('au');
    expect(deviceRegion().code).toBe('au');
  });

  it('anywhere without checked numbers gets a directory, not a guess', () => {
    expect(regionByCode('jp')).toBeNull();
    expect(ANYWHERE.urgent[0].href).toBe('https://findahelpline.com');
  });
});
