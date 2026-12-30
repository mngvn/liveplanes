import { describe, expect, it } from 'vitest';
import { deadReckon, fillPlaneUrl, areaCovers, nextArea, readPlanes, viewArea, type Bounds } from './planes.ts';
import { mockPlanes } from './demoSky.ts';

/** Trimmed from a real adsb.lol response over the Twin Cities. */
const ADSB_LOL = {
  ac: [
    {
      hex: 'a095aa', type: 'adsb_icao', flight: 'EDV5350 ', r: 'N137EV', t: 'CRJ9', alt_baro: 1050, alt_geom: 1250,
      gs: 132.9, track: 301.78, baro_rate: -768, squawk: '7325', emergency: 'none', category: 'A3',
      lat: 44.869002, lon: -93.165804, seen_pos: 0.192, seen: 0.1,
    },
    {
      hex: '~699144', type: 'adsb_other', alt_baro: 1400, gs: 77.9, track: 282.61, baro_rate: -64,
      emergency: 'none', lat: 44.610764, lon: -93.074537, seen_pos: 1.949, seen: 1.9,
    },
    // On the ground at the airport, with no track.
    { hex: 'a091d5', flight: 'DAL2007 ', alt_baro: 'ground', gs: 0, lat: 44.883, lon: -93.2145, seen_pos: 3 },
    // An airport service truck: ADS-B category C, not an aircraft.
    { hex: 'ade001', flight: 'OPS12', category: 'C2', alt_baro: 'ground', lat: 44.88, lon: -93.21, seen_pos: 1 },
    // Heard, but not placed for over a minute.
    { hex: 'a8befa', flight: 'N6627F  ', alt_baro: 2700, lat: 45.35, lon: -92.87, seen_pos: 75 },
    // No position at all.
    { hex: 'a12345', flight: 'SKW3811', alt_baro: 9000, seen: 0.5 },
  ],
  now: 1791140619001,
  total: 6,
};

describe('readPlanes', () => {
  it('reads adsb.lol, whose clock is in milliseconds', () => {
    const { planes, now } = readPlanes(ADSB_LOL);
    expect(now).toBeCloseTo(1791140619.001, 3);
    expect(planes.map((p) => p.id)).toEqual(['a095aa', '~699144', 'a091d5']);

    const edv = planes[0];
    expect(edv).toMatchObject({
      callsign: 'EDV5350',
      registration: 'N137EV',
      typeCode: 'CRJ9',
      altitude: 1050,
      onGround: false,
      groundSpeed: 132.9,
      track: 301.78,
      verticalRate: -768,
      category: 'A3',
    });
    // "none" is not an emergency.
    expect(edv.emergency).toBeUndefined();
    expect(edv.positionAt).toBeCloseTo(now - 0.192, 3);
  });

  it('reads the ground as altitude zero', () => {
    const ground = readPlanes(ADSB_LOL).planes.find((p) => p.id === 'a091d5');
    expect(ground).toMatchObject({ onGround: true, altitude: 0, groundSpeed: 0 });
    expect(ground?.track).toBeUndefined();
  });

  it('reads adsb.fi, whose list is "aircraft" and clock is in seconds', () => {
    const { planes, now } = readPlanes({
      aircraft: [{ ...ADSB_LOL.ac[0], desc: 'BOMBARDIER Regional Jet CRJ-900', ownOp: 'DELTA AIR LINES INC' }],
      now: 1791140620.001,
      resultCount: 1,
    });
    expect(now).toBeCloseTo(1791140620.001, 3);
    expect(planes[0]).toMatchObject({ typeName: 'BOMBARDIER Regional Jet CRJ-900', owner: 'DELTA AIR LINES INC' });
  });

  it('reads what the cockpit reports, and who is military', () => {
    const { planes, source, radiusNm } = readPlanes({
      ac: [{ ...ADSB_LOL.ac[0], nav_altitude_mcp: 4000, nav_qnh: 1013.6, wd: 280, ws: 22, year: '2008', dbFlags: 1, true_heading: 305 }],
      now: 1791140620001,
      source: 'adsb.lol',
      radiusNm: 100,
    });
    expect(planes[0]).toMatchObject({ selectedAltitude: 4000, qnh: 1013.6, windFrom: 280, windSpeed: 22, year: 2008, military: true, heading: 305 });
    expect([source, radiusNm]).toEqual(['adsb.lol', 100]);
  });

  it('survives nonsense', () => {
    expect(readPlanes(null).planes).toEqual([]);
    expect(readPlanes('<html>').planes).toEqual([]);
    expect(readPlanes({ ac: [null, 3, { hex: 'x', lat: 'north' }] }).planes).toEqual([]);
  });
});

describe('the area to ask about', () => {
  const TWIN_CITIES: Bounds = [-93.6, 44.72, -92.85, 45.18];

  it('covers the view with a margin, in one of a few sizes', () => {
    const area = viewArea(TWIN_CITIES);
    expect(area.radiusNm).toBe(50);
    expect(areaCovers(area, TWIN_CITIES)).toBe(true);
  });

  it('is the same for people looking at the same place', () => {
    const nudged = TWIN_CITIES.map((v) => v + 0.004) as Bounds;
    expect(viewArea(nudged)).toEqual(viewArea(TWIN_CITIES));
  });

  it('covers views of every size up to what the feeds can see', () => {
    for (const lat of [-62, -20, 0, 35, 51, 70]) {
      for (const half of [0.05, 0.2, 0.7, 1.5, 2]) {
        const bounds: Bounds = [10.3 - half, lat - half, 10.3 + half, lat + half];
        expect(areaCovers(viewArea(bounds), bounds)).toBe(true);
      }
    }
  });

  it('stops at what the feeds can see, and wraps at the date line', () => {
    expect(viewArea([-180, -60, 180, 60]).radiusNm).toBe(250);
    const fiji: Bounds = [178, -19, 182, -16];
    const area = viewArea(fiji);
    expect(Math.abs(area.lon)).toBeLessThanOrEqual(180);
    expect(areaCovers(area, fiji)).toBe(true);
  });

  it('stays put for a small pan, moves for a large one, shrinks when zoomed right in', () => {
    const area = viewArea(TWIN_CITIES);
    expect(nextArea(null, TWIN_CITIES)).toEqual(area);
    expect(nextArea(area, TWIN_CITIES.map((v) => v + 0.05) as Bounds)).toBeNull();
    expect(nextArea(area, [-88.2, 41.6, -87.4, 42.1])).not.toBeNull();
    expect(nextArea({ ...area, radiusNm: 250 }, TWIN_CITIES)?.radiusNm).toBe(50);
  });

  it('does not chase every nudge of a map zoomed out past the feeds', () => {
    const wide: Bounds = [-110, 32, -76, 55];
    const area = viewArea(wide);
    expect(nextArea(area, [-109.5, 32, -75.5, 55])).toBeNull();
    expect(nextArea(area, [-100, 32, -66, 55])).not.toBeNull();
  });
});

describe('fillPlaneUrl', () => {
  const area = { lat: 44.95, lon: -93.225, radiusNm: 37 };
  it('fills a plain template', () => {
    expect(fillPlaneUrl('https://api.adsb.lol/v2/point/{lat}/{lon}/{radius}', area)).toBe(
      'https://api.adsb.lol/v2/point/44.95/-93.225/37',
    );
  });
  it('fills one nested inside another URL', () => {
    expect(fillPlaneUrl('https://relay.example/?url=https%3A%2F%2Fx%2F%7Blat%7D%2F%7Blon%7D%2F%7Bradius%7D', area)).toBe(
      'https://relay.example/?url=https%3A%2F%2Fx%2F44.95%2F-93.225%2F37',
    );
  });
  it('leaves a URL without placeholders alone', () => {
    expect(fillPlaneUrl('https://api.example.com/api/planes', area)).toBe('https://api.example.com/api/planes');
  });
});

describe('deadReckon', () => {
  it('carries a plane north by a minute of latitude per nautical mile', () => {
    // 360 knots for 10 seconds is one nautical mile.
    const { lat, lon } = deadReckon(44.9, -93.2, 0, 360, 10);
    expect(lat - 44.9).toBeCloseTo(1 / 60, 4);
    expect(lon).toBeCloseTo(-93.2, 9);
  });
  it('carries a plane east by more degrees of longitude than of latitude', () => {
    const { lat, lon } = deadReckon(44.9, -93.2, 90, 360, 10);
    expect(lat).toBeCloseTo(44.9, 9);
    expect(lon + 93.2).toBeCloseTo(1 / 60 / Math.cos((44.9 * Math.PI) / 180), 4);
  });
});

describe('mockPlanes', () => {
  it('fills the demo sky with plausible aircraft near the airport', () => {
    const { planes, source } = mockPlanes(1_791_140_000);
    expect(source).toBe('demo');
    expect(planes.length).toBeGreaterThanOrEqual(3);
    for (const plane of planes) {
      expect(plane.lat).toBeGreaterThan(44);
      expect(plane.lat).toBeLessThan(46);
      expect(plane.lon).toBeGreaterThan(-95);
      expect(plane.lon).toBeLessThan(-92);
      expect(plane.altitude).toBeGreaterThanOrEqual(0);
      expect(plane.altitude).toBeLessThanOrEqual(36000);
    }
  });

  it('moves each aircraft the way it says it is going', () => {
    const t = 1_791_140_000;
    const before = new Map(mockPlanes(t).planes.map((p) => [p.id, p]));
    for (const after of mockPlanes(t + 5).planes) {
      const was = before.get(after.id);
      if (!was || was.track === undefined || was.groundSpeed === undefined || was.track !== after.track) continue;
      const predicted = deadReckon(was.lat, was.lon, was.track, was.groundSpeed, 5);
      // Within about 30m of where its own speed and track put it.
      expect(Math.abs(predicted.lat - after.lat)).toBeLessThan(0.0003);
      expect(Math.abs(predicted.lon - after.lon)).toBeLessThan(0.0004);
    }
  });
});
