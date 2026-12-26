// Weather that can upset the day: rain, snow, ice, strong wind, heat.
//
// Opt-in, device-only. When on, the browser asks Open-Meteo (free, no key, no
// account) for the forecast at the rough place already kept for daylight
// (rounded to ~10 km). traverse's server never sees it, and nothing is stored
// but the last forecast, on the device, for an hour.

const MIN = 60_000;
const ON_KEY = 'traverse.weather';
const CACHE_KEY = 'traverse.forecast';
const FRESH_MINUTES = 60;

export interface Hour {
  at: Date;
  /** Chance of precipitation, 0–100. */
  rainChance: number;
  /** mm in the hour. */
  rain: number;
  /** cm in the hour. */
  snow: number;
  tempC: number;
  gustKmh: number;
}

export interface WeatherNote {
  kind: 'snow' | 'ice' | 'rain' | 'wind' | 'heat';
  at: Date;
  text: string;
}

export function weatherOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setWeatherOn(on: boolean) {
  try {
    if (on) localStorage.setItem(ON_KEY, 'on');
    else {
      localStorage.removeItem(ON_KEY);
      localStorage.removeItem(CACHE_KEY);
    }
  } catch {
    /* private mode: stays off */
  }
}

/** Open-Meteo's hourly arrays into hours. Bad or missing data gives []. */
export function parseForecast(json: unknown): Hour[] {
  const h = (json as { hourly?: Record<string, unknown[]> })?.hourly;
  if (!h || !Array.isArray(h.time)) return [];
  const num = (k: string, i: number) => {
    const v = (h[k] as unknown[] | undefined)?.[i];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  return h.time.flatMap((t, i) => {
    // With timezone=auto the times are the place's local wall time, no offset.
    const at = typeof t === 'string' ? new Date(t) : null;
    if (!at || Number.isNaN(at.getTime())) return [];
    return [{
      at,
      rainChance: num('precipitation_probability', i),
      rain: num('precipitation', i),
      snow: num('snowfall', i),
      tempC: num('temperature_2m', i),
      gustKmh: num('wind_gusts_10m', i),
    }];
  });
}

function hhmm(d: Date): string {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * The one thing worth knowing about the weather around `at` (an hour either
 * side), most disruptive first. `when` names the moment: "when you leave".
 */
export function weatherAround(hours: Hour[], at: Date, when: string): WeatherNote | null {
  const near = hours.filter(h => Math.abs(h.at.getTime() - at.getTime()) <= 60 * MIN);
  if (near.length === 0) return null;
  const t = hhmm(at);
  const snow = near.find(h => h.snow >= 0.2);
  if (snow) return { kind: 'snow', at, text: `Snow likely around ${t}, ${when}. Allow extra time and check your route.` };
  const ice = near.find(h => h.tempC <= 0 && (h.rain > 0.1 || h.rainChance >= 50));
  if (ice) return { kind: 'ice', at, text: `Could be icy around ${t}, ${when}. Grippy shoes, and a few minutes spare.` };
  const rain = near.find(h => h.rainChance >= 60 || h.rain >= 1);
  if (rain) return { kind: 'rain', at, text: `Rain likely around ${t}, ${when}. Coat or umbrella by the door.` };
  const wind = near.find(h => h.gustKmh >= 60);
  if (wind) return { kind: 'wind', at, text: `Strong wind around ${t}, ${when}. Leave the umbrella; a hood works better.` };
  const heat = near.find(h => h.tempC >= 30);
  if (heat) return { kind: 'heat', at, text: `Hot around ${t}, ${when}. Take water.` };
  return null;
}

/** Wet or wild in the next two hours: no point suggesting a park. */
export function badOutSoon(hours: Hour[], now: Date): boolean {
  return hours.some(h => {
    const d = (h.at.getTime() - now.getTime()) / MIN;
    return d >= -30 && d <= 120 && (h.rainChance >= 60 || h.rain >= 1 || h.snow >= 0.2 || h.gustKmh >= 60);
  });
}

export function forecastUrl(lat: number, lon: number): string {
  const p = new URLSearchParams({
    latitude: lat.toFixed(1),
    longitude: lon.toFixed(1),
    hourly: 'precipitation_probability,precipitation,snowfall,temperature_2m,wind_gusts_10m',
    forecast_days: '2',
    timezone: 'auto',
  });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}

/** The forecast for a rough place, from the device cache if under an hour old. */
export async function loadForecast(place: { lat: number; lon: number }, now = new Date()): Promise<Hour[]> {
  const key = `${place.lat.toFixed(1)},${place.lon.toFixed(1)}`;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.key === key && now.getTime() - c.at < FRESH_MINUTES * MIN) return parseForecast(c.json);
  } catch {
    /* fall through to a fresh fetch */
  }
  const res = await fetch(forecastUrl(place.lat, place.lon));
  if (!res.ok) return [];
  const json = await res.json();
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ key, at: now.getTime(), json }));
  } catch {
    /* no room: fine */
  }
  return parseForecast(json);
}

export interface Town { name: string; area: string; lat: number; lon: number }

/** Find a town by name (Open-Meteo's free place search, from the browser). For people who'd rather not share location. */
export async function searchTown(query: string, fetcher: typeof fetch = fetch): Promise<Town[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const r = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(String(r.status));
  const json = (await r.json()) as { results?: Array<{ name?: string; admin1?: string; country?: string; latitude?: number; longitude?: number }> };
  return (json.results ?? [])
    .filter(t => typeof t.latitude === 'number' && typeof t.longitude === 'number' && t.name)
    .map(t => ({ name: t.name!, area: [t.admin1, t.country].filter(Boolean).join(', '), lat: t.latitude!, lon: t.longitude! }));
}
