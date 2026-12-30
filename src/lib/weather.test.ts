import { describe, expect, it } from 'vitest';
import type { AirportField } from './airports.ts';
import { describeConditions, favouredRunway, pressure, readWeather, runwayWind, tafLines, temperature, visibility } from './weather.ts';

// As the service answered on 30 December 2026.
const KLAX = {
  report: {
    icaoId: 'KLAX', obsTime: 1798642860, temp: 12.8, dewp: 11.7, wdir: 110, wspd: 9, wgst: null, visib: 4, altim: 1016.3, wxString: '-RA BR', fltCat: 'MVFR',
    clouds: [{ cover: 'FEW', base: 700 }, { cover: 'BKN', base: 2100 }, { cover: 'OVC', base: 2800 }], vertVis: null,
    rawOb: 'SPECI KLAX 301501Z 11009KT 4SM -RA BR FEW007 BKN021 OVC028 13/12 A3001', rawTaf: 'TAF KLAX 301524Z',
  },
};
const variant = (changes: object) => readWeather({ report: { ...KLAX.report, ...changes } })!;

describe('reading a weather report', () => {
  it('reads the wind, ceiling, sky and conditions', () => {
    const w = readWeather(KLAX)!;
    expect(w).toMatchObject({ category: 'MVFR', ceiling: 2100, sky: 'Overcast', conditions: 'Light rain, mist', visibility: { miles: 4, more: false } });
    expect(w.wind).toEqual({ from: 110, speed: 9, gust: null });
  });

  it('takes "10+", variable wind, clear skies and hidden skies', () => {
    expect(variant({ visib: '10+' }).visibility).toEqual({ miles: 10, more: true });
    expect(variant({ wdir: 'VRB' }).wind).toEqual({ from: null, speed: 9, gust: null });
    expect(variant({ clouds: [], rawOb: 'METAR X CAVOK' })).toMatchObject({ sky: 'Clear', ceiling: null });
    expect(variant({ clouds: [], vertVis: 2, rawOb: 'METAR X VV002' })).toMatchObject({ sky: 'Sky obscured', ceiling: 200 });
  });

  it('is null where there is no report, and survives nonsense', () => {
    for (const body of [{ report: null }, null, {}, { report: { rawOb: 5 } }]) expect(readWeather(body)).toBeNull();
    expect(readWeather({ report: { rawOb: 'METAR X', clouds: 'no', fltCat: 'toString' } })).toMatchObject({ category: null, wind: null, ceiling: null });
  });

  it('puts conditions into words, and leaves alone what it does not know', () => {
    expect(describeConditions('+TSRA')).toBe('Heavy thunderstorm with rain');
    expect(describeConditions('-SHSN BLSN')).toBe('Light snow showers, blowing snow');
    expect(describeConditions('VCSH')).toBe('Showers nearby');
    expect(describeConditions('FZFG')).toBe('Freezing fog');
    expect(describeConditions('RASN')).toBe('Rain and snow');
    expect(describeConditions('XXYY')).toBe('XXYY');
  });
});

describe('wind on a runway', () => {
  const wind = { from: 300, speed: 20, gust: null };
  it('splits into headwind and crosswind', () => {
    expect(runwayWind(wind, 300)!.head).toBeCloseTo(20);
    expect(runwayWind(wind, 120)!.head).toBeCloseTo(-20);
    const across = runwayWind(wind, 330)!;
    expect(across.head).toBeCloseTo(17.3, 1);
    expect(across.cross).toBeCloseTo(10, 1);
    expect(runwayWind({ ...wind, from: null }, 300)).toBeNull();
  });

  it('favours the end into the wind, and the longer of two alike', () => {
    const end = (id: string, heading: number) => ({ id, heading, lat: 0, lon: 0, ils: null });
    const runway = (lengthFt: number, a: [string, number], b: [string, number]) => ({ lengthFt, widthFt: 150, surface: 'CONC', ends: [end(...a), end(...b)] as [ReturnType<typeof end>, ReturnType<typeof end>] });
    const field: AirportField = { frequencies: [], runways: [runway(8200, ['12R', 119], ['30L', 299]), runway(11000, ['12L', 119], ['30R', 299]), runway(8000, ['17', 170], ['35', 350])] };
    expect(favouredRunway(wind, field)!.id).toBe('30R');
    expect(favouredRunway({ ...wind, from: 160 }, field)!.id).toBe('17');
    expect(favouredRunway({ ...wind, speed: 3 }, field)).toBeNull();
  });
});

it('puts each change in a forecast on its own line', () => {
  expect(tafLines('TAF EGLL 23010KT PROB30 TEMPO 3012/3018 4000 BECMG 3101/3103 9999').split('\n')).toEqual([
    'TAF EGLL 23010KT',
    'PROB30 TEMPO 3012/3018 4000',
    'BECMG 3101/3103 9999',
  ]);
});

it('shows units each system expects', () => {
  expect(temperature(-2.2, 'aviation')).toBe('−2 °C');
  expect(temperature(-0.3, 'aviation')).toBe('0 °C');
  expect(temperature(12.8, 'us')).toBe('55 °F');
  expect(pressure(1022.8, 'aviation')).toBe('30.20 inHg');
  expect(visibility({ miles: 0.25, more: false }, 'us')).toBe('0.25 mi');
  expect(visibility({ miles: 10, more: true }, 'metric')).toBe('16+ km');
});
