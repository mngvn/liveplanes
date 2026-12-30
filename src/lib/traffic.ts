import type { Airport, AirportField, AirportIndex, RunwayEnd } from './airports.ts';
import { bearingGap, bearingTo, distanceNm } from './geo.ts';
import { planeShape } from './planeInfo.ts';
import type { Plane } from './planes.ts';

/**
 * Who is arriving at, leaving and sitting at an airport, worked out from
 * what aircraft are doing rather than from a timetable.
 *
 * Nobody publishes a free worldwide feed of schedules, but a plane gives
 * itself away: one that is descending, roughly on a normal glide path and
 * pointed at an airport is landing there. It is a guess, and the panel says
 * so; it is right nearly always in the last twenty miles, and a neighbouring
 * airport's traffic is the usual way it is wrong.
 */

/** How far out arrivals and departures are looked for. */
export const TRAFFIC_NM = 40;

/** Feet per nautical mile of a normal three-degree descent. */
const GLIDE = 318;

export interface Movement {
  airport: Airport;
  nm: number;
  /** Straight-line flying time at its present speed. */
  minutes: number | null;
}

const moving = (plane: Plane): plane is Plane & { track: number; groundSpeed: number } =>
  !plane.onGround && plane.track !== undefined && (plane.groundSpeed ?? 0) > 30;

/** An airliner needs a real runway; a Cessna might be going to any of them. */
const smallest = (plane: Plane): 0 | 1 => (planeShape(plane) === 'jet' ? 1 : 0);

/** How much an airport is favoured by its size: airliners go to the big one. */
const pull = (plane: Plane, airport: Airport): number =>
  planeShape(plane) === 'jet' ? [1.6, 1.2, 0.7][airport.size] : 1;

function best(
  plane: Plane,
  index: AirportIndex,
  fits: (airport: Airport, nm: number) => number | null,
): Movement | null {
  let found: { airport: Airport; nm: number; score: number } | null = null;
  for (const { airport, nm } of index.near(plane, TRAFFIC_NM, smallest(plane))) {
    const off = fits(airport, nm);
    if (off === null) continue;
    const score = (nm + 1) * (1 + off / 30) * pull(plane, airport);
    if (!found || score < found.score) found = { airport, nm, score };
  }
  if (!found) return null;
  const { airport, nm } = found;
  return { airport, nm, minutes: plane.groundSpeed ? (nm / plane.groundSpeed) * 60 : null };
}

/** The airport a plane looks to be landing at, if it looks to be landing. */
export function arrivingAt(plane: Plane, index: AirportIndex): Movement | null {
  if (!moving(plane) || plane.altitude === undefined) return null;
  const rate = plane.verticalRate ?? 0;
  if (rate > 200) return null;
  const { altitude, track } = plane;
  return best(plane, index, (airport, nm) => {
    const height = altitude - airport.elevation;
    // On or under a somewhat steep glide path to it.
    if (height < -300 || height > 2500 + nm * GLIDE * 1.4) return null;
    // Not descending is only an arrival when it is already low and close:
    // levelled off waiting to turn in.
    if (rate > -200 && !(height < 5000 && nm < 15)) return null;
    const off = bearingGap(track, bearingTo(plane, airport));
    // Pointed at it, unless it is close enough to be flying the pattern.
    if (off > (nm < 3 ? 100 : nm < 12 ? 60 : 30)) return null;
    // Level and low could be passing by: ask for better aim.
    if (rate > -200 && off > 20) return null;
    return off;
  });
}

/** The airport a plane looks to have just left. */
export function departingFrom(plane: Plane, index: AirportIndex): Movement | null {
  if (!moving(plane) || plane.altitude === undefined || (plane.verticalRate ?? 0) < 300) return null;
  const { altitude, track } = plane;
  return best(plane, index, (airport, nm) => {
    const height = altitude - airport.elevation;
    if (height < -300 || height > 3000 + nm * 700) return null;
    const off = bearingGap(track, bearingTo(airport, plane));
    if (off > (nm < 5 ? 120 : 70)) return null;
    return off;
  });
}

export interface AirportTraffic {
  arrivals: { plane: Plane; nm: number; minutes: number | null; runway: string | null }[];
  departures: { plane: Plane; nm: number; runway: string | null }[];
  ground: Plane[];
  /** Runways seen in use just now, busiest first. */
  landing: string[];
  departing: string[];
}

const GROUND_NM = [0.8, 1.5, 3];

/**
 * The runway a plane is lined up with: landing on, or just off the end of.
 * Parallel runways can be half a mile apart, so it has to be close to one's
 * centreline, and the closest wins.
 */
export function runwayFor(plane: Plane, field: AirportField, doing: 'landing' | 'departing'): string | null {
  if (plane.track === undefined) return null;
  let found: { id: string; across: number } | null = null;
  for (const runway of field.runways) {
    for (const end of runway.ends) {
      if (bearingGap(plane.track, end.heading) > 12) continue;
      const { along, across } = offCentreline(plane, end);
      const lengthNm = runway.lengthFt / 6076;
      const fits = doing === 'landing' ? along < 12 && along > -lengthNm : along < 0 && along > -(lengthNm + 5);
      // Tight near the runway, looser further out, where a degree is a long way.
      if (!fits || across > 0.12 + Math.abs(along) * 0.035) continue;
      if (!found || across < found.across) found = { id: end.id, across };
    }
  }
  return found?.id ?? null;
}

/** Miles still to run to a runway's threshold (negative once past it), and miles off its centreline. */
function offCentreline(plane: Plane, end: RunwayEnd): { along: number; across: number } {
  const nm = distanceNm(plane, end);
  const angle = ((bearingTo(plane, end) - end.heading) * Math.PI) / 180;
  return { along: nm * Math.cos(angle), across: Math.abs(nm * Math.sin(angle)) };
}

const tally = (ids: (string | null)[]): string[] => {
  const counts = new Map<string, number>();
  for (const id of ids) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
};

export function airportTraffic(
  airport: Airport,
  planes: readonly Plane[],
  index: AirportIndex,
  field: AirportField | null,
): AirportTraffic {
  const arrivals: AirportTraffic['arrivals'] = [];
  const departures: AirportTraffic['departures'] = [];
  const ground: Plane[] = [];
  for (const plane of planes) {
    const nm = distanceNm(plane, airport);
    if (nm > TRAFFIC_NM) continue;
    if (plane.onGround) {
      if (nm < GROUND_NM[airport.size]) ground.push(plane);
      continue;
    }
    const arrival = arrivingAt(plane, index);
    if (arrival) {
      if (arrival.airport.code === airport.code) {
        arrivals.push({ plane, nm, minutes: arrival.minutes, runway: field && runwayFor(plane, field, 'landing') });
      }
      continue;
    }
    const departure = departingFrom(plane, index);
    if (departure?.airport.code === airport.code) {
      departures.push({ plane, nm, runway: field && runwayFor(plane, field, 'departing') });
    }
  }
  arrivals.sort((a, b) => a.nm - b.nm);
  departures.sort((a, b) => a.nm - b.nm);
  return { arrivals, departures, ground, landing: tally(arrivals.map((a) => a.runway)), departing: tally(departures.map((d) => d.runway)) };
}
