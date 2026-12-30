/**
 * Builds the airport data the app ships, from two public-domain sources:
 *
 * - OurAirports (via the `airports-json` package): every medium and large
 *   airport in the world.
 * - The FAA's NASR subscription (via `@squawk/airport-data`): every open,
 *   public-use US airport, down to the grass strips, with its runways, radio
 *   frequencies and instrument landing systems.
 *
 * Run with `npm run airports` after updating either package, and commit what
 * it writes. The app itself never needs the packages:
 *
 *   public/data/airports.json   one short row per airport, for the map and search
 *   public/data/runways.json    US runways and frequencies, loaded with the
 *                               first airport opened
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const world = require('airports-json').airports;
const faa = JSON.parse(gunzipSync(readFileSync(new URL('../data/airports.json.gz', import.meta.resolve('@squawk/airport-data')))));

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
const title = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/(^|[\s/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\bIntl\b/g, 'International')
    .replace(/\bRgnl\b/g, 'Regional')
    .replace(/\bMuni\b/g, 'Municipal')
    .replace(/\bFld\b/g, 'Field')
    .trim();

/** The frequencies a listener would want, by the use the FAA files them under. */
const FREQUENCY_USES = [
  [/ATIS/, 'ATIS'],
  [/^LCL/, 'Tower'],
  [/^GND/, 'Ground'],
  [/^CD\b|CLNC DEL/, 'Clearance'],
  [/^APCH/, 'Approach'],
  [/^DEP/, 'Departure'],
  [/CTAF/, 'CTAF'],
  [/UNICOM/, 'UNICOM'],
];

function frequencies(record) {
  const out = [];
  const seen = new Set();
  for (const f of record.frequencies ?? []) {
    const mhz = Number(f.frequencyMhz);
    // Civil VHF only: the rest is military UHF nobody's scanner is tuned to.
    if (!(mhz >= 118 && mhz < 137)) continue;
    const use = String(f.use ?? '').toUpperCase();
    const label = FREQUENCY_USES.find(([pattern]) => pattern.test(use))?.[1];
    if (!label) continue;
    const key = `${label}|${mhz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([label, mhz]);
  }
  const order = FREQUENCY_USES.map(([, label]) => label);
  return out.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]) || a[1] - b[1]).slice(0, 16);
}

function runways(record) {
  return (record.runways ?? [])
    .filter((r) => r.lengthFt && r.ends?.length === 2)
    .map((r) => [
      r.lengthFt,
      r.widthFt ?? 0,
      r.surfaceType ?? '',
      ...r.ends.map((e) => [
        e.id,
        e.lat === undefined ? null : round(e.lat, 5),
        e.lon === undefined ? null : round(e.lon, 5),
        e.trueHeadingDeg ?? null,
        e.ils?.localizerFrequencyMhz ?? null,
      ]),
    ]);
}

const usByCode = new Map();
for (const r of faa.records) {
  if (r.status !== 'OPEN' || r.useType !== 'PUBLIC') continue;
  if (r.facilityType !== 'AIRPORT' && r.facilityType !== 'SEAPLANE_BASE') continue;
  usByCode.set(r.faaId, r);
}

const rows = [];
const detail = {};
const matched = new Set();
for (const a of world) {
  const lat = Number(a.latitude_deg);
  const lon = Number(a.longitude_deg);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const icao = /^[A-Z]{4}$/.test(a.gps_code) ? a.gps_code : a.ident;
  const record = a.iso_country === 'US' ? usByCode.get(a.local_code) : undefined;
  // The FAA's identifier can be reused as a local code elsewhere; the place has to agree too.
  const same = record && Math.hypot(record.lat - lat, record.lon - lon) < 0.1;
  if (same) {
    matched.add(a.local_code);
    detail[icao] = { r: runways(record), f: frequencies(record) };
  }
  rows.push([
    icao,
    a.iata_code || (same ? a.local_code : ''),
    a.name,
    a.municipality,
    a.iso_country,
    round(lat, 4),
    round(lon, 4),
    Number(a.elevation_ft) || 0,
    a.type === 'large_airport' ? 2 : 1,
    a.scheduled_service === 'yes' ? 1 : 0,
  ]);
}
for (const [code, r] of usByCode) {
  if (matched.has(code) || r.facilityType !== 'AIRPORT') continue;
  const icao = r.icao ?? code;
  rows.push([icao, code, title(r.name), title(r.city), r.country ?? 'US', round(r.lat, 4), round(r.lon, 4), Math.round(r.elevationFt ?? 0), 0, 0]);
  detail[icao] = { r: runways(r), f: frequencies(r) };
}

mkdirSync('public/data', { recursive: true });
rows.sort((a, b) => b[8] - a[8] || a[0].localeCompare(b[0]));
writeFileSync(
  'public/data/airports.json',
  `{"columns":["code","local","name","city","country","lat","lon","elevation","size","scheduled"],"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`,
);
writeFileSync(
  'public/data/runways.json',
  `{"cycle":${JSON.stringify(faa.meta.nasrCycleDate)},"airports":{\n${Object.entries(detail)
    .map(([code, d]) => `${JSON.stringify(code)}:${JSON.stringify(d)}`)
    .join(',\n')}\n}}\n`,
);
console.log(`${rows.length} airports, ${Object.keys(detail).length} with runways (FAA cycle ${faa.meta.nasrCycleDate})`);
