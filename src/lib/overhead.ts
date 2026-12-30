import { bearingTo, distanceKm, EARTH_KM, KM_PER_NM, type Point } from './geo.ts';
import type { Plane } from './planes.ts';

/**
 * What can be seen from where someone is standing: which way to look, how
 * far up, and when a plane passes closest.
 */

export interface Sighting {
  /** Degrees true, from the observer to the plane. */
  bearing: number;
  /** Degrees above the horizon; negative is below it. */
  elevation: number;
  /** Over the ground, nautical miles. */
  nm: number;
  /** The nearest it will come if it carries on as it is, and when. */
  closest: { nm: number; seconds: number } | null;
}

/** Under this a plane is behind houses and trees, if it can be seen at all. */
export const VISIBLE_ELEVATION = 10;

const FEET_PER_KM = 3280.84;

export function sight(observer: Point, plane: Plane): Sighting {
  const km = distanceKm(observer, plane);
  const bearing = bearingTo(observer, plane);
  // The ground curves away beneath it: a jet 200 km off has sunk 3 km.
  const height = (plane.altitude ?? 0) / FEET_PER_KM - (km * km) / (2 * EARTH_KM);
  const elevation = (Math.atan2(height, km) * 180) / Math.PI;
  return { bearing, elevation, nm: km / KM_PER_NM, closest: closestPass(plane, km / KM_PER_NM, bearing) };
}

/** On a flat plane centred on the observer, which is close enough within a hundred miles. */
function closestPass(plane: Plane, nm: number, bearing: number): Sighting['closest'] {
  if (plane.onGround || plane.track === undefined || !plane.groundSpeed || plane.groundSpeed < 40) return null;
  const rad = Math.PI / 180;
  const x = nm * Math.sin(bearing * rad);
  const y = nm * Math.cos(bearing * rad);
  const speed = plane.groundSpeed / 3600;
  const vx = speed * Math.sin(plane.track * rad);
  const vy = speed * Math.cos(plane.track * rad);
  const seconds = -(x * vx + y * vy) / (speed * speed);
  if (seconds <= 0) return null;
  return { seconds, nm: Math.hypot(x + vx * seconds, y + vy * seconds) };
}

/** "straight up", "high in the south", "low in the west". */
export function whereToLook(elevation: number, compass: string): string {
  if (elevation >= 75) return 'almost straight up';
  if (elevation >= 45) return `high in the ${compass}`;
  if (elevation >= 20) return `halfway up in the ${compass}`;
  return `low in the ${compass}`;
}
