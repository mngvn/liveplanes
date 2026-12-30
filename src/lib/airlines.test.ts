import { describe, expect, it } from 'vitest';
import { AIRLINES, airlineOf, readQuery } from './airlines.ts';

const values = (q: string) => readQuery(q).map((l) => `${l.kind}:${l.value}`);

describe('the airline table', () => {
  it('has a proper code for each, once', () => {
    expect(AIRLINES.every((a) => /^[A-Z]{3}$/.test(a.icao) && a.name)).toBe(true);
    expect(new Set(AIRLINES.map((a) => a.icao)).size).toBe(AIRLINES.length);
  });
  it('names a callsign', () => {
    expect(airlineOf('BAW117')?.name).toBe('British Airways');
    expect(airlineOf('N117BA')).toBeUndefined();
  });
});

describe('reading what someone typed', () => {
  it('takes a flight however it is written', () => {
    expect(values('DAL1554')[0]).toBe('callsign:DAL1554');
    expect(values('dl 1554')[0]).toBe('callsign:DAL1554');
    expect(values('Delta 1554')[0]).toBe('callsign:DAL1554');
    expect(values('British Airways 117')[0]).toBe('callsign:BAW117');
    expect(values('6E123')).toContain('callsign:IGO123');
    expect(values('ACA855')[0]).toBe('callsign:ACA855');
    expect(values('RCH482')).toContain('callsign:RCH482');
  });
  it('takes tail numbers and transponder addresses', () => {
    expect(values('n137ev')[0]).toBe('reg:N137EV');
    expect(values('G-XLEB')).toEqual(['reg:G-XLEB']);
    expect(values('a095aa')).toContain('hex:a095aa');
  });
  it('leaves words alone', () => {
    expect(readQuery('minneapolis')).toEqual([]);
    expect(readQuery('MSP')).toEqual([]);
    expect(readQuery('')).toEqual([]);
  });
});
