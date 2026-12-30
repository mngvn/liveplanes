import { describe, expect, it } from 'vitest';
import { deadReckon, type Plane } from './planes.ts';
import { testAirports as airports, testField } from './testAirports.ts';
import { airportTraffic, arrivingAt, departingFrom, runwayFor } from './traffic.ts';

const MSP = airports.get('MSP')!;
const field = testField('KMSP');
const end = (id: string) => field.runways.flatMap((r) => r.ends).find((e) => e.id === id)!;
const jet = (over: Partial<Plane>): Plane => ({
  id: Math.random().toString(16).slice(2, 8), lat: 0, lon: 0, onGround: false, altitude: 3000, groundSpeed: 170, category: 'A3', positionAt: 0, ...over,
});
/** `nm` miles out on the approach to a runway. */
const onFinal = (id: string, nm: number, over: Partial<Plane> = {}) => {
  const threshold = end(id);
  const point = deadReckon(threshold.lat, threshold.lon, threshold.heading + 180, 3600, nm);
  return jet({ ...point, track: threshold.heading, altitude: MSP.elevation + 50 + nm * 318, verticalRate: -750, ...over });
};
/** `nm` miles past the far end after taking off. */
const climbingOut = (id: string, nm: number) => {
  const threshold = end(id);
  const point = deadReckon(threshold.lat, threshold.lon, threshold.heading, 3600, nm + 1.6);
  return jet({ ...point, track: threshold.heading, altitude: MSP.elevation + 600 + nm * 600, verticalRate: 2200 });
};

describe('arrivals and departures', () => {
  it('knows a jet on a normal approach', () => {
    expect(arrivingAt(onFinal('30L', 8), airports)).toMatchObject({ airport: { short: 'MSP' } });
    expect(arrivingAt(onFinal('30L', 25), airports)).toMatchObject({ airport: { short: 'MSP' } });
  });
  it('is not fooled by one cruising over or climbing out', () => {
    expect(arrivingAt(onFinal('30L', 20, { altitude: 35000, verticalRate: 0 }), airports)).toBeNull();
    expect(arrivingAt(climbingOut('30L', 6), airports)).toBeNull();
    expect(departingFrom(climbingOut('30L', 6), airports)).toMatchObject({ airport: { short: 'MSP' } });
    expect(departingFrom(onFinal('30L', 8), airports)).toBeNull();
  });
  it('gives a light aircraft to the small field it is flying to', () => {
    const fcm = airports.get('FCM')!;
    const plane = jet({ lat: fcm.lat, lon: fcm.lon + 0.06, track: 270, altitude: 1900, verticalRate: -400, groundSpeed: 75, category: 'A1' });
    expect(arrivingAt(plane, airports)).toMatchObject({ airport: { short: 'FCM' } });
  });
});

describe('the runway in use', () => {
  it('tells parallel runways apart, near and far', () => {
    for (const id of ['30L', '30R', '12L', '12R']) {
      for (const nm of [1, 5, 10]) expect(runwayFor(onFinal(id, nm), field, 'landing')).toBe(id);
      expect(runwayFor(climbingOut(id, 1), field, 'departing')).toBe(id);
    }
  });
  it('is not guessed for a plane that is not lined up', () => {
    expect(runwayFor(onFinal('30L', 8, { track: 340 }), field, 'landing')).toBeNull();
  });
  it('is tallied for the airport', () => {
    const parked = jet({ lat: MSP.lat, lon: MSP.lon, onGround: true, altitude: 0, groundSpeed: 0 });
    const planes = [onFinal('30L', 9), onFinal('30L', 4), onFinal('30R', 6), climbingOut('30R', 2), parked];
    const traffic = airportTraffic(MSP, planes, airports, field);
    expect(traffic.arrivals.map((a) => Math.round(a.nm))).toEqual([5, 7, 10]);
    expect(traffic.landing).toEqual(['30L', '30R']);
    expect(traffic.departing).toEqual(['30R']);
    expect(traffic.ground).toEqual([parked]);
  });
});
