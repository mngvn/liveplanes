import { airportName, airportPlace, type Airport, type AirportIndex } from './airports.ts';
import { bearingGap, bearingTo, distanceNm, type Point } from './geo.ts';
import { planeShape } from './planeInfo.ts';
import type { RouteAirport } from './planeLookup.ts';
import type { Plane } from './planes.ts';
import { arrivingAt } from './traffic.ts';

/**
 * Where a plane is going, as well as anyone on the ground can tell.
 *
 * Three answers, from most to least certain:
 *
 * - `destination`: its published route, when the route database has one and
 *   the plane is actually on it.
 * - `landing`: no route (most small planes have none), but it is low,
 *   descending and pointed at an airport a few miles ahead.
 * - `toward`: neither, so the direction it is flying and the airport
 *   that lies that way: "west, towards Denver".
 */

export interface BoundPlace extends Point {
  code: string;
  /** "Flying Cloud", "Denver". */
  name: string;
}

export interface Bound {
  kind: 'destination' | 'landing' | 'toward';
  place: BoundPlace;
  /** Straight-line distance. */
  nm: number;
  /** At its current ground speed; null when it is hardly moving. */
  minutes: number | null;
}

/** Nearer than this and "landing at" is a fair thing to say. */
const LANDING_NM = 16;
const LANDING_FT = 6000;

function bound(kind: Bound['kind'], plane: Plane, place: BoundPlace): Bound {
  const nm = distanceNm(plane, place);
  const knots = plane.groundSpeed ?? 0;
  return { kind, place, nm, minutes: knots > 20 ? (nm / knots) * 60 : null };
}

/** A jet might be off to any major airport; a Cessna is not on its way to Seattle from Minneapolis. */
function candidates(plane: Plane, index: AirportIndex): Airport[] {
  if (planeShape(plane) !== 'jet') return index.near(plane, 250, 1).flatMap(({ airport }) => (airport.scheduled ? [airport] : []));
  // Latitude is a quick first look: most of the world is out of range.
  return index.major.filter((airport) => Math.abs(airport.lat - plane.lat) < 24 && distanceNm(plane, airport) < 1400);
}

export function whereBound(plane: Plane, route: { destination: RouteAirport } | null, index: AirportIndex | null): Bound | null {
  if (route) {
    const d = route.destination;
    return bound('destination', plane, { code: d.iata, name: d.city || d.name, lat: d.lat, lon: d.lon });
  }
  if (!index || plane.onGround || plane.track === undefined || (plane.groundSpeed ?? 0) < 30) return null;

  const arrival = arrivingAt(plane, index);
  if (arrival && arrival.nm < LANDING_NM && (plane.altitude ?? Infinity) - arrival.airport.elevation < LANDING_FT) {
    const { short, lat, lon } = arrival.airport;
    return bound('landing', plane, { code: short, name: airportName(arrival.airport), lat, lon });
  }

  // Otherwise the nearest notable airport that lies along its heading.
  let ahead: { place: BoundPlace; score: number } | null = null;
  for (const airport of candidates(plane, index)) {
    const nm = distanceNm(plane, airport);
    if (nm < 25) continue;
    const off = bearingGap(plane.track, bearingTo(plane, airport));
    if (off > 12) continue;
    const score = nm * (1 + off / 12);
    if (!ahead || score < ahead.score) {
      ahead = { place: { code: airport.short, name: airportPlace(airport), lat: airport.lat, lon: airport.lon }, score };
    }
  }
  return ahead ? bound('toward', plane, ahead.place) : null;
}
