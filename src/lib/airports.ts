import { useEffect, useState } from 'react';
import { distanceNm, type Point } from './geo.ts';

/**
 * Every airport worth naming, for the map, search, and working out where a
 * plane is going.
 *
 * Built ahead of time by `scripts/build-airports.mjs` from two public-domain
 * sources: OurAirports for the world's medium and large airports, and the
 * FAA's own data for US public airports, their runways and frequencies.
 * Fetched after the map is up; the runways only once close enough to see one.
 */

/** 0 a small field, 1 a regional airport, 2 a major one. */
export type AirportSize = 0 | 1 | 2;

export interface Airport extends Point {
  /** ICAO code where it has one, else the local one: "KMSP", "21D". */
  code: string;
  /** What people call it: "MSP", "21D". */
  short: string;
  name: string;
  city: string;
  country: string;
  /** Feet above sea level. */
  elevation: number;
  size: AirportSize;
  /** Has airline service. */
  scheduled: boolean;
}

export interface RunwayEnd extends Point {
  /** "30L". */
  id: string;
  /** Degrees true. */
  heading: number;
  /** ILS frequency, MHz. */
  ils: number | null;
}

export interface Runway {
  lengthFt: number;
  widthFt: number;
  surface: string;
  ends: [RunwayEnd, RunwayEnd];
}

export interface AirportField {
  runways: Runway[];
  /** Label and MHz, in the order a pilot uses them. */
  frequencies: { label: string; mhz: number[] }[];
}

type AirportRow = [string, string, string, string, string, number, number, number, AirportSize, 0 | 1];
type EndRow = [string, number, number, number, number | null];
type FieldRow = { r: [number, number, string, EndRow, EndRow][]; f: [string, number][] };

/** Cells of the lookup grid, in degrees. */
const CELL = 2;

export class AirportIndex {
  private readonly byCode = new Map<string, Airport>();
  private readonly cells = new Map<string, Airport[]>();
  /** Lower-case text each airport is searched by. */
  private readonly text = new Map<Airport, string>();
  readonly major: Airport[];

  constructor(readonly all: Airport[]) {
    for (const airport of all) {
      this.byCode.set(airport.code, airport);
      const key = cell(airport.lat, airport.lon);
      const list = this.cells.get(key);
      if (list) list.push(airport);
      else this.cells.set(key, [airport]);
      this.text.set(airport, fold(`${airport.city} ${airport.name}`));
    }
    // By short code too, where no other airport claims it outright.
    for (const airport of [...all].sort((a, b) => b.size - a.size)) {
      if (!this.byCode.has(airport.short)) this.byCode.set(airport.short, airport);
    }
    this.major = all.filter((a) => a.size === 2);
  }

  get(code: string | null | undefined): Airport | undefined {
    return code ? this.byCode.get(code.toUpperCase()) : undefined;
  }

  /** Airports within `nm` of a point, nearest first. */
  near(point: Point, nm: number, minSize: AirportSize = 0): { airport: Airport; nm: number }[] {
    const dLat = nm / 60;
    const dLon = Math.min(180, dLat / Math.max(0.05, Math.cos((point.lat * Math.PI) / 180)));
    const out: { airport: Airport; nm: number }[] = [];
    const seen = new Set<string>();
    for (let lat = point.lat - dLat; lat <= point.lat + dLat + CELL; lat += CELL) {
      for (let lon = point.lon - dLon; lon <= point.lon + dLon + CELL; lon += CELL) {
        const key = cell(lat, lon);
        if (seen.has(key)) continue;
        seen.add(key);
        for (const airport of this.cells.get(key) ?? []) {
          if (airport.size < minSize) continue;
          const away = distanceNm(point, airport);
          if (away <= nm) out.push({ airport, nm: away });
        }
      }
    }
    return out.sort((a, b) => a.nm - b.nm);
  }

  /** Airports matching a code, a city or a name, the likeliest first. */
  search(query: string, limit = 20, near?: Point): Airport[] {
    const q = fold(query);
    if (!q) return [];
    const code = query.trim().toUpperCase();
    const scored: { airport: Airport; score: number }[] = [];
    for (const airport of this.all) {
      let score = 0;
      if (airport.short === code || airport.code === code) score = 100;
      else {
        const text = this.text.get(airport)!;
        if (text.startsWith(q)) score = 50;
        else if (text.includes(` ${q}`)) score = 30;
        else if (q.length >= 3 && airport.code.startsWith(code)) score = 20;
        else continue;
      }
      score += airport.size * 12 + (airport.scheduled ? 4 : 0);
      if (near && distanceNm(near, airport) < 200) score += 6;
      scored.push({ airport, score });
    }
    return scored
      .sort((a, b) => b.score - a.score || a.airport.name.localeCompare(b.airport.name))
      .slice(0, limit)
      .map((s) => s.airport);
  }
}

const cell = (lat: number, lon: number): string => {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  return `${Math.floor(lat / CELL)},${Math.floor(wrapped / CELL)}`;
};

/** Lower case, accents off, punctuation to spaces: "São Paulo–Guarulhos" → "sao paulo guarulhos". */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function readAirports(body: { rows: AirportRow[] }): AirportIndex {
  return new AirportIndex(
    body.rows.map(([code, short, name, city, country, lat, lon, elevation, size, scheduled]) => ({
      code, short, name, city, country, lat, lon, elevation, size, scheduled: scheduled === 1,
    })),
  );
}

/** "Flying Cloud Airport" → "Flying Cloud"; the word adds nothing next to a code. */
export function airportName(airport: Pick<Airport, 'name'>): string {
  return airport.name.replace(/\s+(International\s+)?Airport\b.*$/i, '').trim() || airport.name;
}

/** The city, or failing that the name: what a departures board would say. */
export const airportPlace = (airport: Pick<Airport, 'name' | 'city'>): string => airport.city || airportName(airport);

const dataUrl = (file: string): string => `${import.meta.env.BASE_URL}data/${file}`;

async function getData<T>(file: string): Promise<T> {
  const response = await fetch(dataUrl(file));
  if (!response.ok) throw new Error(`${file} answered ${response.status}`);
  return (await response.json()) as T;
}

/** The airports, once they have arrived; null until then. */
export function useAirports(): AirportIndex | null {
  const [index, setIndex] = useState<AirportIndex | null>(null);
  useEffect(() => {
    let cancelled = false;
    getData<{ rows: AirportRow[] }>('airports.json')
      .then((body) => {
        if (!cancelled) setIndex(readAirports(body));
      })
      // The map works without them; there is just nothing to name.
      .catch((err) => console.error('liveplanes: airports did not load', err));
    return () => {
      cancelled = true;
    };
  }, []);
  return index;
}

interface FieldData {
  /** The FAA data cycle: "2026-10-29". */
  cycle: string;
  airports: Record<string, FieldRow>;
}

let fields: Promise<FieldData> | null = null;

function loadFields(): Promise<FieldData> {
  fields ??= getData<FieldData>('runways.json').catch((err: unknown) => {
    // Asked again next time.
    fields = null;
    throw err;
  });
  return fields;
}

export function readField(row: FieldRow | undefined): AirportField | null {
  if (!row) return null;
  const frequencies: AirportField['frequencies'] = [];
  for (const [label, mhz] of row.f) {
    const last = frequencies.find((f) => f.label === label);
    if (last) last.mhz.push(mhz);
    else frequencies.push({ label, mhz: [mhz] });
  }
  const end = ([id, lat, lon, heading, ils]: EndRow): RunwayEnd => ({ id, lat, lon, heading, ils });
  return {
    runways: row.r.map(([lengthFt, widthFt, surface, a, b]) => ({ lengthFt, widthFt, surface, ends: [end(a), end(b)] })),
    frequencies,
  };
}

/** An airport's runways and frequencies: 'loading', or null when they are not known (outside the US). */
export function useAirportField(code: string | null): { field: AirportField; cycle: string } | null | 'loading' {
  const [loaded, setLoaded] = useState<{ code: string; value: { field: AirportField; cycle: string } | null } | null>(null);
  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    loadFields()
      .then((data) => {
        const field = readField(data.airports[code]);
        if (!cancelled) setLoaded({ code, value: field ? { field, cycle: data.cycle } : null });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ code, value: null });
      });
    return () => {
      cancelled = true;
    };
  }, [code]);
  if (!code) return null;
  return loaded?.code === code ? loaded.value : 'loading';
}

export interface RunwayLine {
  size: AirportSize;
  ends: [number, number][];
}

/** Every US runway as a line, once `wanted`: zoomed in far enough to see one. */
export function useRunwayLines(airports: AirportIndex | null, wanted: boolean): RunwayLine[] | null {
  const [lines, setLines] = useState<RunwayLine[] | null>(null);
  useEffect(() => {
    if (!airports || !wanted || lines) return;
    let cancelled = false;
    loadFields()
      .then(({ airports: rows }) => {
        if (cancelled) return;
        setLines(
          Object.entries(rows).flatMap(([code, { r }]) => {
            const size = airports.get(code)?.size ?? 0;
            return r.map(([, , , a, b]): RunwayLine => ({ size, ends: [[a[2], a[1]], [b[2], b[1]]] }));
          }),
        );
      })
      // The airports are still marked, and drawn in full closer in.
      .catch((err) => console.error('liveplanes: runways did not load', err));
    return () => {
      cancelled = true;
    };
  }, [airports, wanted, lines]);
  return lines;
}

const SURFACES: Record<string, string> = {
  ASPH: 'asphalt', CONC: 'concrete', TURF: 'grass', GRVL: 'gravel', GRAVEL: 'gravel', DIRT: 'dirt', WATER: 'water', SAND: 'sand', MATS: 'mats', TREATED: 'treated',
};

/** "concrete", "asphalt and concrete". */
export function surfaceName(surface: string): string {
  const names = surface.split('-').map((part) => SURFACES[part] ?? '').filter(Boolean);
  return [...new Set(names)].join(' and ');
}
