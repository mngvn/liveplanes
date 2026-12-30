import { describe, expect, it } from 'vitest';
import { airportName, surfaceName } from './airports.ts';
import { testAirports as airports, testField } from './testAirports.ts';

const first = (query: string) => airports.search(query)[0]?.short;

describe('finding an airport', () => {
  it('by either code, city or name, accents or not', () => {
    expect(first('msp')).toBe('MSP');
    expect(first('KMSP')).toBe('MSP');
    expect(first('lhr')).toBe('LHR');
    expect(first('minneapolis')).toBe('MSP');
    expect(first('heathrow')).toBe('LHR');
    expect(first('flying cloud')).toBe('FCM');
    expect(first('sao paulo')).toMatch(/GRU|CGH/);
  });
  it('is nothing for nothing', () => {
    expect(airports.search('')).toEqual([]);
    expect(airports.search('zzzzqq')).toEqual([]);
  });
});

describe('airports near a point', () => {
  const MSP = airports.get('MSP')!;
  it('are nearest first, and only as small as asked for', () => {
    const near = airports.near(MSP, 20);
    expect(near[0].airport.short).toBe('MSP');
    expect(near.map((n) => n.airport.short)).toEqual(expect.arrayContaining(['STP', 'FCM', 'SGS']));
    expect(near.every((n, i) => i === 0 || n.nm >= near[i - 1].nm)).toBe(true);
    expect(airports.near(MSP, 20, 2).map((n) => n.airport.short)).toEqual(['MSP']);
  });
  it('works across the date line', () => {
    expect(airports.near({ lat: -17.7, lon: -179.9 }, 200).some((n) => n.airport.short === 'NAN')).toBe(true);
  });
});

describe('an airport', () => {
  it('has its runways and frequencies', () => {
    const field = testField('KMSP');
    expect(field.runways.flatMap((r) => r.ends.map((e) => e.id))).toEqual(expect.arrayContaining(['30L', '30R', '12L', '4', '17'].map((id) => (id === '4' ? '04' : id))));
    expect(field.frequencies[0].label).toBe('ATIS');
    expect(field.frequencies.filter((f) => f.label === 'Tower')).toHaveLength(1);
  });
  it('is named without the word airport', () => {
    expect(airportName({ name: 'Honiara International Airport' })).toBe('Honiara');
    expect(airportName({ name: 'Flying Cloud' })).toBe('Flying Cloud');
    expect(surfaceName('ASPH-CONC')).toBe('asphalt and concrete');
  });
});
