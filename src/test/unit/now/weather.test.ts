import { describe, it, expect } from 'vitest';
import { parseForecast, weatherAround, badOutSoon, forecastUrl, type Hour } from '@/lib/now/weather';
import { whatNow } from '@/lib/now';

const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m);
const hour = (h: number, x: Partial<Hour> = {}): Hour => ({ at: at(h), rainChance: 0, rain: 0, snow: 0, tempC: 8, gustKmh: 10, ...x });
const day = (x: Record<number, Partial<Hour>>) => Array.from({ length: 24 }, (_, h) => hour(h, x[h]));

describe('weather that can upset the day', () => {
  it('reads Open-Meteo hourly data, and nothing from junk', () => {
    const hs = parseForecast({ hourly: { time: ['2026-12-22T09:00'], precipitation_probability: [70], precipitation: [0.4], snowfall: [0], temperature_2m: [5], wind_gusts_10m: [20] } });
    expect(hs).toHaveLength(1);
    expect(hs[0].rainChance).toBe(70);
    expect(hs[0].at.getHours()).toBe(9);
    expect(parseForecast({})).toEqual([]);
    expect(parseForecast(null)).toEqual([]);
  });

  it('rain around leaving: a coat by the door', () => {
    const n = weatherAround(day({ 9: { rainChance: 80 } }), at(9, 20), 'when you leave');
    expect(n?.kind).toBe('rain');
    expect(n?.text).toMatch(/when you leave\. Coat or umbrella/);
  });

  it('snow beats rain, and freezing rain reads as ice', () => {
    expect(weatherAround(day({ 9: { rainChance: 90, snow: 1 } }), at(9), 'x')?.kind).toBe('snow');
    expect(weatherAround(day({ 9: { rainChance: 70, tempC: -1 } }), at(9), 'x')?.kind).toBe('ice');
  });

  it('a dry, mild morning says nothing', () => {
    expect(weatherAround(day({}), at(9), 'x')).toBeNull();
    expect(weatherAround(day({ 15: { rainChance: 90 } }), at(9), 'x')).toBeNull();
  });

  it('wet soon: no park, and stepping outside drops back', () => {
    const hs = day({ 15: { rainChance: 80 } });
    expect(badOutSoon(hs, at(14))).toBe(true);
    expect(badOutSoon(hs, at(9))).toBe(false);
    const ids = whatNow({ now: at(14), anchors: [], steps: [], reset: { space: 'fine', body: 'fresh' }, daylightEnd: at(16, 30), dayEnd: at(23), badOut: true }).suggestions.map(s => s.id);
    expect(ids).not.toContain('basic:park');
    expect(ids[0]).not.toBe('basic:outside');
  });

  it('sends only a place rounded to about 10 km', () => {
    expect(forecastUrl(52.48612, -1.89034)).toContain('latitude=52.5&longitude=-1.9');
  });
});

describe('finding a town without sharing location', () => {
  it('turns place search results into rough places', async () => {
    const { searchTown } = await import('@/lib/now/weather');
    const fake = (async () => new Response(JSON.stringify({ results: [
      { name: 'Birmingham', admin1: 'England', country: 'United Kingdom', latitude: 52.48, longitude: -1.89 },
      { name: 'Nowhere' },
    ] }))) as unknown as typeof fetch;
    expect(await searchTown('Birm', fake)).toEqual([{ name: 'Birmingham', area: 'England, United Kingdom', lat: 52.48, lon: -1.89 }]);
    expect(await searchTown('B', fake)).toEqual([]);
  });
});
