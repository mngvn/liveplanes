import { airlineOf } from './airlines.ts';
import type { Plane } from './planes.ts';
import type { Units } from './units.ts';

/** How an aircraft is named and described, on the map, in lists and in its panel. */

/** The jet the map draws, nose up in a 40×40 box, for the legend and panels. */
export const PLANE_PATH =
  'M20 4.5c.8 0 1.5.7 1.5 1.5v8.7L35 23v2.6l-13.5-3.6v7.4l5 3.8v2l-6.5-1.6-6.5 1.6v-2l5-3.8v-7.4L5 25.6V23l13.5-8.3V6c0-.8.7-1.5 1.5-1.5Z';

/** The silhouette the map draws: an airliner, a light aircraft, a helicopter. */
export type PlaneShape = 'jet' | 'light' | 'heli';

/** ICAO type designators of common light aircraft, for feeds that omit the category. */
const LIGHT_TYPES = /^(C1\d\d|C2\d\d|C3\d\d|P28|P32|PA\d|SR2\d|BE\d|M20|DA[24]\d|RV\d|AA5|G1\d\d|CH\d|TBM|PC12|AT\d|C77R)/;
/** And of helicopters. */
const ROTOR_TYPES = /^(EC\d|AS\d|H\d\d|R22|R44|R66|B06|B407|B412|B429|A109|A119|A139|S76|MD\d|EN28|BK17|UH\d|CH47|V22)/;

export function planeShape(plane: Pick<Plane, 'category' | 'typeCode'>): PlaneShape {
  const category = plane.category ?? '';
  if (category === 'A7') return 'heli';
  // A1 light, B1 glider, B4 ultralight, B6 drone.
  if (/^(A1|B1|B4|B6)$/.test(category)) return 'light';
  const type = plane.typeCode?.toUpperCase() ?? '';
  if (ROTOR_TYPES.test(type)) return 'heli';
  if (!category && LIGHT_TYPES.test(type)) return 'light';
  return 'jet';
}

/** What an aircraft is up there for, for the filters. */
export type PlaneKind = 'airline' | 'cargo' | 'private' | 'helicopter' | 'military';

export const KIND_LABELS: Record<PlaneKind, string> = {
  airline: 'Airlines',
  cargo: 'Cargo',
  private: 'Private',
  helicopter: 'Helicopters',
  military: 'Military',
};

export function planeKind(plane: Plane): PlaneKind {
  if (plane.military) return 'military';
  if (planeShape(plane) === 'heli') return 'helicopter';
  const airline = airlineOf(plane.callsign);
  if (airline) return airline.kind;
  // An airline this app has no name for: three letters and a number, on
  // something bigger than a light aircraft.
  if (/^[A-Z]{3}\d/.test(plane.callsign ?? '') && planeShape(plane) === 'jet' && plane.category !== 'A2') return 'airline';
  return 'private';
}

/** The short name drawn beside a plane: its callsign, else its tail number. */
export function planeLabel(plane: Pick<Plane, 'callsign' | 'registration' | 'id'>): string {
  return plane.callsign ?? plane.registration ?? plane.id.replace(/^~/, '').toUpperCase();
}

/** "34,000 ft", "On the ground", or nothing when the height is not reported. */
export function planeHeight(plane: Pick<Plane, 'altitude' | 'onGround'>, units: Units): string {
  if (plane.onGround) return 'On the ground';
  return plane.altitude === undefined ? '' : units.altitude(plane.altitude);
}

export type Trend = 'climbing' | 'descending' | 'level';

/** Climbing, descending or level, from the vertical rate. */
export function planeTrend(plane: Pick<Plane, 'verticalRate' | 'onGround'>): Trend | null {
  if (plane.onGround || plane.verticalRate === undefined) return null;
  // Under a few hundred feet a minute is a plane holding its height.
  if (plane.verticalRate > 300) return 'climbing';
  if (plane.verticalRate < -300) return 'descending';
  return 'level';
}

export const TREND_MARKS: Record<Trend, string> = { climbing: '↑', descending: '↓', level: '' };

/**
 * Altitude in four bands, low to high: around an airport, climbing and
 * descending, the mid levels, and cruise. The map colours aircraft by band.
 */
export const ALTITUDE_BANDS = [0, 5000, 15000, 28000] as const;

export function altitudeBand(feet: number | undefined): number {
  const altitude = feet ?? 0;
  for (let i = ALTITUDE_BANDS.length - 1; i > 0; i--) if (altitude >= ALTITUDE_BANDS[i]) return i;
  return 0;
}

/** The colour index of an aircraft: its altitude band, or on the ground, or in trouble. */
export function bandOf(plane: { altitude?: number; onGround: boolean }, alarming: boolean): number {
  if (alarming) return 5;
  if (plane.onGround) return 4;
  return altitudeBand(plane.altitude);
}

export interface FlightName {
  /** "Delta 1554", "N1588J". */
  title: string;
  /** The airline, when the callsign names one. */
  airline?: string;
  /** "Delta Connection", when a regional flies under someone else's name. */
  brand?: string;
}

/**
 * Names a flight from its callsign alone.
 *
 * Airline callsigns are three letters and a number: DAL1554 is Delta's 1554.
 * A tail number is a private aircraft flying under its registration.
 * Anything else is shown as transmitted.
 */
export function flightName(plane: Pick<Plane, 'callsign' | 'registration' | 'id'>): FlightName {
  const airline = airlineOf(plane.callsign);
  if (airline) return { title: `${airline.name} ${plane.callsign!.slice(3)}`, airline: airline.name, brand: airline.brand };
  return { title: planeLabel(plane) };
}

export interface Emergency {
  /** "Squawking 7700". */
  title: string;
  /** What that means. */
  meaning: string;
}

/** What an aircraft telling air traffic control it is in trouble is saying. */
export function planeEmergency(plane: Pick<Plane, 'squawk' | 'emergency'>): Emergency | null {
  switch (plane.squawk) {
    case '7700':
      return { title: 'Squawking 7700', meaning: 'General emergency: anything from a sick passenger to an engine problem.' };
    case '7600':
      return { title: 'Squawking 7600', meaning: 'Lost radio contact with air traffic control.' };
    case '7500':
      return { title: 'Squawking 7500', meaning: 'Unlawful interference. Usually set by mistake, and checked quickly.' };
  }
  switch (plane.emergency) {
    case undefined:
      return null;
    case 'lifeguard':
      return { title: 'Medical flight', meaning: 'Flying a patient or organs, with priority.' };
    case 'minfuel':
      return { title: 'Minimum fuel', meaning: 'Cannot accept much delay before landing.' };
    case 'nordo':
      return { title: 'No radio', meaning: 'Lost radio contact with air traffic control.' };
    case 'general':
      return { title: 'Declared an emergency', meaning: 'General emergency: anything from a sick passenger to an engine problem.' };
    default:
      return { title: 'Emergency status', meaning: `The aircraft is transmitting "${plane.emergency}".` };
  }
}

/** Whether to raise it: a medical flight is worth a note, not an alarm. */
export const isAlarming = (plane: Pick<Plane, 'squawk' | 'emergency'>): boolean =>
  planeEmergency(plane) !== null && planeEmergency(plane)!.title !== 'Medical flight';

/** "DELTA AIR LINES INC" reads as shouting; "Delta Air Lines Inc" does not. */
export function titleCase(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Llc|Usa|Us|Ii|Iii|Lp|Plc)\b/g, (w) => w.toUpperCase());
}

/** "just now", "8 s ago", "3 min ago". */
export function relativeAge(at: number, now = Date.now() / 1000): string {
  const seconds = Math.max(0, Math.round(now - at));
  if (seconds < 3) return 'just now';
  if (seconds < 90) return `${seconds} s ago`;
  return `${Math.round(seconds / 60)} min ago`;
}

/** "about 25 min", "about 2 hr 10 min". */
export function flyingTime(minutes: number): string {
  const step = minutes > 60 ? 5 : 1;
  const m = Math.max(1, Math.round(minutes / step) * step);
  if (m < 60) return `about ${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `about ${h} hr` : `about ${h} hr ${rest} min`;
}
