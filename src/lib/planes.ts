/**
 * Aircraft over the map: what one is, and how to read the feeds that say so.
 *
 * Positions come from community ADS-B exchanges — adsb.lol and adsb.fi —
 * which aggregate what hobbyist receivers hear and publish it openly with no
 * key. Both speak the same "v2" JSON that readsb produces, so one reader
 * serves both. Neither sends CORS headers, so a page cannot read them
 * directly: the answers arrive through the relay in `relay/`.
 */

export interface Plane {
  /** ICAO 24-bit address in hex; a leading `~` marks a non-ICAO (TIS-B) target. */
  id: string;
  /** The flight's callsign as transmitted, trimmed: "DAL447", "N1588J". */
  callsign?: string;
  /** Tail number: "N137EV". */
  registration?: string;
  /** ICAO aircraft type designator: "CRJ9", "B738", "C172". */
  typeCode?: string;
  /** The type spelled out, when the feed knows it: "BOMBARDIER Regional Jet CRJ-900". */
  typeName?: string;
  /** Registered owner or operator, when the feed knows it. */
  owner?: string;
  /** ADS-B emitter category: A1 light … A5 heavy, A7 rotorcraft, B1 glider… */
  category?: string;
  lat: number;
  lon: number;
  /** Barometric altitude in feet; 0 on the ground; absent when not reported. */
  altitude?: number;
  onGround: boolean;
  /** Knots over the ground. */
  groundSpeed?: number;
  /** Degrees true, the direction it is moving over the ground. */
  track?: number;
  /** Feet per minute, positive climbing. */
  verticalRate?: number;
  /** Where the nose points, degrees true; in a crosswind not quite the track. */
  heading?: number;
  /** The altitude dialled into the autopilot, feet. */
  selectedAltitude?: number;
  /** The altimeter setting in the cockpit, hectopascals. */
  qnh?: number;
  /** Indicated and true airspeed, knots, and Mach number. */
  ias?: number;
  tas?: number;
  mach?: number;
  /** Wind at the aircraft: the direction it blows from, and knots. */
  windFrom?: number;
  windSpeed?: number;
  /** Outside air temperature, °C. */
  outsideTemp?: number;
  /** Year built, when the feed knows it. */
  year?: number;
  /** Listed as a military airframe. */
  military?: boolean;
  squawk?: string;
  /** Declared emergency, when there is one: "general", "lifeguard", "nordo"… */
  emergency?: string;
  /** Unix seconds when this position was received. */
  positionAt: number;
}

/** One answer from a feed, read. */
export interface PlanesResponse {
  planes: Plane[];
  /** Unix seconds, the feed's own clock. */
  now: number;
  /** Who the positions came from, for attribution: "adsb.lol". */
  source?: string;
  /** How far out the relay actually looked, nautical miles, when it says. */
  radiusNm?: number;
}

/** A circle to ask a feed about: centre and radius in nautical miles. */
export interface PlaneArea {
  lat: number;
  lon: number;
  radiusNm: number;
}

/** West, south, east, north; east may pass 180 when the view crosses the date line. */
export type Bounds = [number, number, number, number];

/** The feeds stop at 250 nautical miles around a point. */
export const MAX_RADIUS_NM = 250;

/**
 * The radii asked for. A handful of sizes, with the centre snapped to a grid
 * to match, so people looking at the same city ask the relay the very same
 * question and share its answer.
 */
const RADII_NM = [25, 50, 100, 150, 200, MAX_RADIUS_NM];

const halfDiagonalNm = ([west, south, east, north]: Bounds): number => {
  const lat = (south + north) / 2;
  // A nautical mile is a minute of latitude.
  const dy = ((north - south) / 2) * 60;
  const dx = ((east - west) / 2) * 60 * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
};

const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

/**
 * The circle to ask a feed about for a map showing `bounds`: big enough to
 * cover it with a margin, so a plane is already there as it flies into view
 * and a small pan asks for nothing new.
 */
export function viewArea(bounds: Bounds): PlaneArea {
  const [west, south, east, north] = bounds;
  const need = halfDiagonalNm(bounds) * 1.15 + 5;
  const radiusNm = RADII_NM.find((r) => r >= need) ?? MAX_RADIUS_NM;
  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  // A grid a tenth of the radius: at most seven percent off centre.
  const grid = radiusNm / 10 / 60;
  const lonGrid = grid / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return {
    lat: round(Math.max(-90, Math.min(90, Math.round(lat / grid) * grid)), 2),
    // The grid is rounded too, or neighbours would snap to slightly different ones.
    lon: round(wrapLon(Math.round(lon / round(lonGrid, 2)) * round(lonGrid, 2)), 2),
    radiusNm,
  };
}

/** Nautical miles between two nearby points. */
function flatNm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dx = wrapLon(b.lon - a.lon) * 60 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(dx, (b.lat - a.lat) * 60);
}

/** Whether every corner of the view is inside the circle. */
export function areaCovers(area: PlaneArea, [west, south, east, north]: Bounds): boolean {
  return [
    { lat: south, lon: west },
    { lat: south, lon: east },
    { lat: north, lon: west },
    { lat: north, lon: east },
  ].every((corner) => flatNm(area, corner) <= area.radiusNm);
}

/**
 * The circle to change to now the map shows `bounds`, or null to stay with
 * the one being watched: it still covers the view, and is not wastefully
 * larger than it.
 */
export function nextArea(current: PlaneArea | null, bounds: Bounds): PlaneArea | null {
  const ideal = viewArea(bounds);
  if (!current) return ideal;
  if (areaCovers(current, bounds)) return ideal.radiusNm * 2 < current.radiusNm ? ideal : null;
  // Zoomed out past what the feeds can see: stay until the map has moved a
  // good way, rather than chase every nudge.
  if (current.radiusNm === MAX_RADIUS_NM && ideal.radiusNm === MAX_RADIUS_NM) {
    const beyond = !areaCovers(ideal, bounds);
    if (beyond && flatNm(current, ideal) < MAX_RADIUS_NM * 0.3) return null;
  }
  return ideal;
}

function round(value: number, places: number): number {
  const f = 10 ** places;
  // Never "-0", which would read as a different place.
  return Math.round(value * f) / f || 0;
}

/**
 * Fills a feed URL template: `{lat}`, `{lon}` and `{radius}` (nautical
 * miles), as written or URL-encoded, so a template can sit inside another
 * URL's query string.
 */
export function fillPlaneUrl(template: string, area: PlaneArea): string {
  const values: Record<string, string> = {
    lat: String(area.lat),
    lon: String(area.lon),
    radius: String(area.radiusNm),
  };
  return template.replace(/\{(lat|lon|radius)\}|%7B(lat|lon|radius)%7D/gi, (_m, plain?: string, encoded?: string) => {
    const key = (plain ?? encoded ?? '').toLowerCase();
    return values[key] ?? '';
  });
}

/**
 * Positions older than this are not worth drawing: the feed has stopped
 * hearing the aircraft, and where it was a minute ago is a guess.
 */
export const MAX_POSITION_AGE_SECONDS = 60;

const KNOT_MS = 0.514444;
const EARTH_RADIUS_M = 6_371_000;

/**
 * Where something moving at `knots` along `trackDeg` will be after
 * `seconds`. Flat-earth, which over the half-mile of a few seconds' flight
 * is exact to well under a pixel.
 */
export function deadReckon(
  lat: number,
  lon: number,
  trackDeg: number,
  knots: number,
  seconds: number,
): { lat: number; lon: number } {
  const metres = knots * KNOT_MS * seconds;
  const theta = (trackDeg * Math.PI) / 180;
  const dLat = (metres * Math.cos(theta)) / EARTH_RADIUS_M;
  const dLon = (metres * Math.sin(theta)) / (EARTH_RADIUS_M * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + (dLat * 180) / Math.PI, lon: lon + (dLon * 180) / Math.PI };
}

const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const text = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

/**
 * Reads any of the shapes an aircraft feed arrives in into one list.
 *
 * - readsb "v2" from adsb.lol: `{ ac: [...], now: <ms> }`
 * - the same from adsb.fi: `{ aircraft: [...], now: <s> }`
 *
 * Anything that is not an aircraft with a recent position is left out:
 * surface vehicles and obstacles (ADS-B category C — airport service trucks,
 * radio masts), and targets the feed has not placed in the last minute.
 */
export function readPlanes(payload: unknown, receivedAt = Date.now() / 1000): PlanesResponse {
  if (!payload || typeof payload !== 'object') return { planes: [], now: receivedAt };
  const body = payload as Record<string, unknown>;

  // `now` is milliseconds from one exchange and seconds from the other.
  const rawNow = num(body.now);
  const now = rawNow === undefined ? receivedAt : rawNow > 1e11 ? rawNow / 1000 : rawNow;

  const list = Array.isArray(body.ac) ? body.ac : Array.isArray(body.aircraft) ? body.aircraft : [];
  const planes: Plane[] = [];
  for (const entry of list) {
    const plane = readAircraft(entry, now);
    if (plane) planes.push(plane);
  }
  // A relay passing the feed through says which one it was, for the credit.
  return { planes, now, source: text(body.source), radiusNm: num(body.radiusNm) };
}

function readAircraft(entry: unknown, now: number): Plane | null {
  if (!entry || typeof entry !== 'object') return null;
  const a = entry as Record<string, unknown>;
  const id = text(a.hex)?.toLowerCase();
  const lat = num(a.lat);
  const lon = num(a.lon);
  if (!id || lat === undefined || lon === undefined) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;

  const category = text(a.category)?.toUpperCase();
  if (category?.startsWith('C')) return null;

  const age = num(a.seen_pos) ?? num(a.seen) ?? 0;
  if (age > MAX_POSITION_AGE_SECONDS) return null;

  const onGround = a.alt_baro === 'ground';
  const altitude = onGround ? 0 : (num(a.alt_baro) ?? num(a.alt_geom));
  const emergency = text(a.emergency);

  return {
    id,
    callsign: text(a.flight),
    registration: text(a.r),
    typeCode: text(a.t),
    typeName: text(a.desc),
    owner: text(a.ownOp),
    category,
    lat,
    lon,
    altitude,
    onGround,
    groundSpeed: num(a.gs),
    // Track is the direction of travel; heading is where the nose points,
    // which in a crosswind is not the same thing.
    track: num(a.track) ?? num(a.true_heading) ?? num(a.mag_heading),
    verticalRate: num(a.baro_rate) ?? num(a.geom_rate),
    heading: num(a.true_heading) ?? num(a.mag_heading),
    selectedAltitude: num(a.nav_altitude_mcp) ?? num(a.nav_altitude_fms),
    qnh: num(a.nav_qnh),
    ias: num(a.ias),
    tas: num(a.tas),
    mach: num(a.mach),
    windFrom: num(a.wd),
    windSpeed: num(a.ws),
    outsideTemp: num(a.oat),
    year: num(a.year) ?? (text(a.year) ? num(Number(a.year)) : undefined),
    military: ((num(a.dbFlags) ?? 0) & 1) === 1 || undefined,
    squawk: text(a.squawk),
    emergency: emergency && emergency !== 'none' ? emergency : undefined,
    positionAt: now - age,
  };
}
