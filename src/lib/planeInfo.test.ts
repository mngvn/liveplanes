import { describe, expect, it } from 'vitest';
import { compassWord } from './geo.ts';
import { altitudeBand, flightName, flyingTime, isAlarming, planeEmergency, planeHeight, planeKind, planeLabel, planeShape, planeTrend } from './planeInfo.ts';
import { routeFits, type RouteAirport } from './planeLookup.ts';
import { UNITS } from './units.ts';

describe('flightName', () => {
  it('names an airline flight the way the airline does', () => {
    expect(flightName({ id: 'a', callsign: 'DAL1554' })).toEqual({ title: 'Delta 1554', airline: 'Delta' });
  });
  it('names a regional by its brand too', () => {
    expect(flightName({ id: 'a', callsign: 'EDV5350' })).toMatchObject({ title: 'Endeavor Air 5350', brand: 'Delta Connection' });
  });
  it('leaves a private aircraft under its registration', () => {
    expect(flightName({ id: 'a', callsign: 'N1588J', registration: 'N1588J' }).title).toBe('N1588J');
  });
  it('leaves an unknown operator as transmitted', () => {
    expect(flightName({ id: 'a', callsign: 'ZZZ123' }).title).toBe('ZZZ123');
  });
  it('falls back to the tail number, then the transponder', () => {
    expect(planeLabel({ id: 'a1b2c3', registration: 'N12345' })).toBe('N12345');
    expect(planeLabel({ id: '~699144' })).toBe('699144');
  });
});

describe('planeShape', () => {
  it('draws helicopters, light aircraft and everything else', () => {
    expect(planeShape({ category: 'A7' })).toBe('heli');
    expect(planeShape({ category: 'A1', typeCode: 'P28A' })).toBe('light');
    expect(planeShape({ category: 'B1' })).toBe('light');
    expect(planeShape({ category: 'A3', typeCode: 'A321' })).toBe('jet');
  });
  it('guesses from the type when the category is missing', () => {
    expect(planeShape({ typeCode: 'C172' })).toBe('light');
    expect(planeShape({ typeCode: 'EC35' })).toBe('heli');
    expect(planeShape({ typeCode: 'B738' })).toBe('jet');
    expect(planeShape({})).toBe('jet');
  });
  it('does not take a Hawker or an MD-11 for a helicopter', () => {
    expect(planeShape({ category: 'A2', typeCode: 'H25B' })).toBe('jet');
    expect(planeShape({ category: 'A5', typeCode: 'MD11' })).toBe('jet');
  });
});

describe('describing a flight', () => {
  it('says height in the units asked for', () => {
    expect(planeHeight({ altitude: 35012, onGround: false }, UNITS.aviation)).toBe('35,000 ft');
    expect(planeHeight({ altitude: 1830, onGround: false }, UNITS.us)).toBe('1,825 ft');
    expect(planeHeight({ altitude: 10000, onGround: false }, UNITS.metric)).toBe('3,050 m');
    expect(planeHeight({ altitude: 0, onGround: true }, UNITS.aviation)).toBe('On the ground');
    expect(planeHeight({ onGround: false }, UNITS.aviation)).toBe('');
  });
  it('converts speed and distance', () => {
    expect([UNITS.aviation.speed(180), UNITS.us.speed(180), UNITS.metric.speed(180)]).toEqual(['180 kt', '207 mph', '333 km/h']);
    expect([UNITS.aviation.distance(4), UNITS.us.distance(4), UNITS.metric.distance(40)]).toEqual(['4.0 nm', '4.6 mi', '74 km']);
  });
  it('treats a few hundred feet a minute as level', () => {
    expect(planeTrend({ verticalRate: -1200, onGround: false })).toBe('descending');
    expect(planeTrend({ verticalRate: 64, onGround: false })).toBe('level');
    expect(planeTrend({ verticalRate: 1500, onGround: false })).toBe('climbing');
    expect(planeTrend({ onGround: true, verticalRate: 0 })).toBeNull();
  });
  it('gives direction in words', () => {
    expect(compassWord(301)).toBe('northwest');
    expect(compassWord(359)).toBe('north');
    expect(compassWord(-90)).toBe('west');
  });
});

describe('what an aircraft is for', () => {
  const kind = (over: object) => planeKind({ id: 'a', lat: 0, lon: 0, onGround: false, positionAt: 0, ...over });
  it('tells airlines, freight, private, helicopters and military apart', () => {
    expect(kind({ callsign: 'DAL1554', category: 'A3' })).toBe('airline');
    expect(kind({ callsign: 'FDX1407', category: 'A4' })).toBe('cargo');
    expect(kind({ callsign: 'EJA405', category: 'A2' })).toBe('private');
    expect(kind({ callsign: 'N1588J', category: 'A1' })).toBe('private');
    expect(kind({ callsign: 'LIFE2', category: 'A7' })).toBe('helicopter');
    expect(kind({ callsign: 'RCH482', category: 'A5', military: true })).toBe('military');
    // An airline it has never heard of.
    expect(kind({ callsign: 'ZZZ123', category: 'A3' })).toBe('airline');
  });
});

describe('emergencies', () => {
  it('explains the three codes and the feed\'s own flags', () => {
    expect(planeEmergency({ squawk: '7700' })?.meaning).toMatch(/General emergency/);
    expect(planeEmergency({ squawk: '1200' })).toBeNull();
    expect(planeEmergency({ squawk: '1200', emergency: 'minfuel' })?.title).toBe('Minimum fuel');
  });
  it('does not raise the alarm over a medical flight', () => {
    expect(isAlarming({ emergency: 'lifeguard' })).toBe(false);
    expect(isAlarming({ squawk: '7600' })).toBe(true);
    expect(isAlarming({})).toBe(false);
  });
});

describe('altitudeBand', () => {
  it('sorts heights low to high', () => {
    expect([undefined, 0, 4999, 5000, 27999, 28000, 41000].map(altitudeBand)).toEqual([0, 0, 0, 1, 2, 3, 3]);
  });
});

describe('flyingTime', () => {
  it('rounds short times to the minute and long ones to five', () => {
    expect([6.4, 0.2, 157, 120].map(flyingTime)).toEqual(['about 6 min', 'about 1 min', 'about 2 hr 35 min', 'about 2 hr']);
  });
});

describe('routeFits', () => {
  const at = (iata: string, lat: number, lon: number): RouteAirport => ({ iata, icao: `K${iata}`, name: iata, city: iata, lat, lon });
  const MSP = at('MSP', 44.882, -93.2218);
  const ATL = at('ATL', 33.6367, -84.4281);
  const LGA = at('LGA', 40.7772, -73.8726);
  const ORD = at('ORD', 41.9786, -87.9048);
  const SEA = at('SEA', 47.449, -122.309);
  const overMinneapolis = { lat: 44.95, lon: -93.25 };

  it('accepts a flight arriving at, or leaving, the airport below it', () => {
    expect(routeFits({ origin: ATL, destination: MSP }, overMinneapolis)).toBe(true);
    expect(routeFits({ origin: MSP, destination: SEA }, overMinneapolis)).toBe(true);
  });
  it('accepts a flight passing over on its way between two other cities', () => {
    // Chicago to Seattle runs close by.
    expect(routeFits({ origin: ORD, destination: SEA }, { lat: 45.3, lon: -94.0 })).toBe(true);
  });
  it("rejects a route listed for a flight number that is plainly flying something else", () => {
    // Seen for real: a Delta 447 over Minneapolis listed as New York to Atlanta.
    expect(routeFits({ origin: LGA, destination: ATL }, overMinneapolis)).toBe(false);
  });
});
