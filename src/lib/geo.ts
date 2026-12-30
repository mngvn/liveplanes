/** Distances, bearings and great circles on a round earth. */

export interface Point {
  lat: number;
  lon: number;
}

export const EARTH_KM = 6371;
export const KM_PER_NM = 1.852;
const rad = Math.PI / 180;

export function distanceKm(a: Point, b: Point): number {
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const distanceNm = (a: Point, b: Point): number => distanceKm(a, b) / KM_PER_NM;

/** Initial great-circle bearing from a to b, degrees clockwise from north. */
export function bearingTo(a: Point, b: Point): number {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x =
    Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
    Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** How far apart two bearings are, 0..180. */
export const bearingGap = (a: number, b: number): number => Math.abs(((b - a + 540) % 360) - 180);

/**
 * The great circle from a to b as [lon, lat] points: how a plane actually
 * flies, and why a line to Tokyo leaves Minneapolis heading north-west.
 * Longitudes run on past ±180 rather than jumping, so the line can be drawn
 * across the date line in one piece.
 */
export function greatCircle(a: Point, b: Point, steps = 64): [number, number][] {
  const d = distanceKm(a, b) / EARTH_KM;
  if (d < 1e-6) return [[a.lon, a.lat], [b.lon, b.lat]];
  const [la1, lo1, la2, lo2] = [a.lat * rad, a.lon * rad, b.lat * rad, b.lon * rad];
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
    const z = A * Math.sin(la1) + B * Math.sin(la2);
    let lon = Math.atan2(y, x) / rad;
    const last = out[out.length - 1];
    if (last) while (lon - last[0] > 180) lon -= 360;
    if (last) while (lon - last[0] < -180) lon += 360;
    out.push([lon, Math.atan2(z, Math.hypot(x, y)) / rad]);
  }
  return out;
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** "northwest". */
export function compassWord(degrees: number): string {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}
