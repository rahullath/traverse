// Sunset from a rough location, computed on the device. No API, no address:
// a location rounded to ~10 km is plenty for "how much light is left".
//
// The standard sunrise equation (as used by NOAA's simplified calculator),
// accurate to a couple of minutes away from the polar circles.

const RAD = Math.PI / 180;
const J2000 = 2451545;
const toJulian = (d: Date) => d.getTime() / 86_400_000 + 2440587.5;
const fromJulian = (j: number) => new Date((j - 2440587.5) * 86_400_000);

/**
 * Sunset on the local calendar day of `day`, or null where the sun doesn't
 * set or rise that day (polar day or night).
 */
export function sunsetOn(day: Date, lat: number, lon: number): Date | null {
  // Solar noon of the local day is close to local midday: start from there.
  const midday = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  const n = Math.round(toJulian(midday) - J2000 + 0.0008);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDecl = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosHour = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDecl) / (Math.cos(lat * RAD) * cosDecl);
  if (cosHour < -1 || cosHour > 1) return null;
  return fromJulian(transit + Math.acos(cosHour) / RAD / 360);
}
