import { describe, expect, it } from 'vitest';
import { bearingTo, distanceKm, greatCircle } from './geo.ts';
import { whereBound } from './planeBound.ts';
import type { RouteAirport } from './planeLookup.ts';
import type { Plane } from './planes.ts';
import { testAirports as airports } from './testAirports.ts';

function plane(overrides: Partial<Plane> = {}): Plane {
  return { id: 'a', lat: 44.95, lon: -93.25, onGround: false, altitude: 12000, groundSpeed: 300, track: 90, positionAt: 0, ...overrides };
}

const ATL: RouteAirport = { iata: 'ATL', icao: 'KATL', name: 'Hartsfield Jackson', city: 'Atlanta', lat: 33.6367, lon: -84.4281 };
const CESSNA = { category: 'A1', typeCode: 'C172', groundSpeed: 80, altitude: 1800, verticalRate: -500 };

describe('whereBound', () => {
  it('trusts a published route, with distance and time at its speed', () => {
    const b = whereBound(plane(), { destination: ATL }, airports)!;
    expect(b.kind).toBe('destination');
    expect(b.place).toMatchObject({ code: 'ATL', name: 'Atlanta' });
    expect(b.nm).toBeGreaterThan(780);
    expect(b.nm).toBeLessThan(810);
    // 300 knots: a little over two and a half hours.
    expect(b.minutes).toBeGreaterThan(155);
    expect(b.minutes).toBeLessThan(162);
  });

  it('spots a small plane on approach to a small airport', () => {
    // A few miles east of Flying Cloud, heading west and coming down.
    const b = whereBound(plane({ ...CESSNA, lat: 44.83, lon: -93.37, track: 268 }), null, airports)!;
    expect(b).toMatchObject({ kind: 'landing', place: { code: 'FCM' } });
    expect(b.nm).toBeLessThan(5);
  });

  it('does not call a plane flying away from an airport a landing there', () => {
    const b = whereBound(plane({ ...CESSNA, lat: 44.83, lon: -93.37, track: 90, altitude: 4500 }), null, airports);
    expect(b?.place.code).not.toBe('FCM');
  });

  it('otherwise names the nearest major airport along its heading', () => {
    const msp = airports.get('MSP')!;
    const den = airports.get('DEN')!;
    expect(whereBound(plane({ lat: msp.lat, lon: msp.lon, altitude: 34000, track: bearingTo(msp, den), verticalRate: 0 }), null, airports)).toMatchObject({
      kind: 'toward',
      place: { code: 'DEN', name: 'Denver' },
    });
  });

  it('keeps a light aircraft closer to home', () => {
    const b = whereBound(plane({ ...CESSNA, altitude: 4500, verticalRate: 0, track: 290 }), null, airports);
    expect(b === null || b.nm < 250).toBe(true);
  });

  it('says nothing for a plane on the ground, without a heading, or before the airports load', () => {
    expect(whereBound(plane({ onGround: true }), null, airports)).toBeNull();
    expect(whereBound(plane({ track: undefined }), null, airports)).toBeNull();
    expect(whereBound(plane(), null, null)).toBeNull();
  });
});

describe('greatCircle', () => {
  it('runs end to end and bows north of the straight line', () => {
    const path = greatCircle({ lat: 44.88, lon: -93.22 }, { lat: 51.47, lon: -0.45 }, 32);
    expect(path[0][0]).toBeCloseTo(-93.22, 6);
    expect(path[32][1]).toBeCloseTo(51.47, 6);
    expect(Math.max(...path.map((p) => p[1]))).toBeGreaterThan(55);
  });
  it('crosses the date line without doubling back round the world', () => {
    const path = greatCircle({ lat: 44.88, lon: -93.22 }, { lat: 35.55, lon: 139.78 });
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i][0] - path[i - 1][0])).toBeLessThan(20);
  });
  it('measures distance', () => {
    expect(distanceKm({ lat: 44.88, lon: -93.22 }, ATL)).toBeCloseTo(1460, -1);
  });
});
