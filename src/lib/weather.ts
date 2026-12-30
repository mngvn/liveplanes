import { useEffect, useState } from 'react';
import type { AirportField, RunwayEnd } from './airports.ts';
import { DEMO, relayBases } from './planeFeed.ts';
import type { UnitSystem } from './units.ts';

/** US flight rules categories, from clear to barely flyable. */
export type FlightCategory = 'VFR' | 'MVFR' | 'IFR' | 'LIFR';

export const CATEGORY_LABELS: Record<FlightCategory, string> = {
  VFR: 'Good flying weather',
  MVFR: 'Marginal for flying by sight',
  IFR: 'Low cloud or poor visibility',
  LIFR: 'Very low cloud or very poor visibility',
};

export interface Weather {
  /** Unix seconds. */
  observedAt: number | null;
  category: FlightCategory | null;
  /** `from` is degrees true, or null when it is variable. */
  wind: { from: number | null; speed: number; gust: number | null } | null;
  /** Statute miles; `more` when it is at least this. */
  visibility: { miles: number; more: boolean } | null;
  /** Feet above the airport: the lowest layer covering more than half the sky. */
  ceiling: number | null;
  /** The sky in words. */
  sky: string | null;
  /** Rain, snow, fog and so on, in words. */
  conditions: string | null;
  /** Celsius. */
  temperature: number | null;
  dewpoint: number | null;
  /** Hectopascals. */
  altimeter: number | null;
  /** The report and forecast as pilots read them. */
  metar: string;
  taf: string | null;
  /** Made up, for the demo. */
  simulated?: true;
}

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

const COVER: Record<string, string> = { FEW: 'A few clouds', SCT: 'Scattered clouds', BKN: 'Mostly cloudy', OVC: 'Overcast', OVX: 'Sky obscured' };

/** A relay's `/weather` answer, or null where the airport makes no reports. */
export function readWeather(body: unknown): Weather | null {
  const r = (body as { report?: Record<string, unknown> | null } | null)?.report;
  const metar = text(r?.rawOb);
  if (!r || !metar) return null;
  const speed = num(r.wspd);
  const vis = /^(\d+(?:\.\d+)?)(\+?)$/.exec(String(r.visib ?? ''));
  const clouds = Array.isArray(r.clouds) ? (r.clouds as { cover?: unknown; base?: unknown }[]) : [];
  const layer = clouds.find((c) => /^(BKN|OVC|OVX)$/.test(String(c?.cover)) && num(c.base) !== null);
  const rank = ['FEW', 'SCT', 'BKN', 'OVC', 'OVX'];
  const thickest = clouds.map((c) => rank.indexOf(String(c?.cover))).reduce((a, b) => Math.max(a, b), -1);
  // "Vertical visibility" is given, in hundreds of feet, when fog or snow hides the sky.
  const vertical = num(r.vertVis);
  return {
    observedAt: num(r.obsTime),
    category: typeof r.fltCat === 'string' && /^(VFR|MVFR|IFR|LIFR)$/.test(r.fltCat) ? (r.fltCat as FlightCategory) : null,
    wind: speed === null ? null : { from: num(r.wdir), speed, gust: num(r.wgst) },
    visibility: vis ? { miles: Number(vis[1]), more: vis[2] === '+' } : null,
    ceiling: layer ? num(layer.base) : vertical === null ? null : vertical * 100,
    sky: thickest >= 0 ? COVER[rank[thickest]] : /\b(CLR|SKC|CAVOK|NSC|NCD)\b/.test(metar) ? 'Clear' : vertical === null ? null : COVER.OVX,
    conditions: describeConditions(text(r.wxString)),
    temperature: num(r.temp),
    dewpoint: num(r.dewp),
    altimeter: num(r.altim),
    metar,
    taf: text(r.rawTaf),
  };
}

const PHENOMENA: Record<string, string> = {
  DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', PL: 'ice pellets', GR: 'hail', GS: 'small hail', IC: 'ice crystals', UP: 'precipitation',
  BR: 'mist', FG: 'fog', FU: 'smoke', HZ: 'haze', DU: 'dust', SA: 'sand', VA: 'volcanic ash', PY: 'spray',
  SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'dust storm', PO: 'dust whirls',
};

/** "-SHRA BR" as "Light rain showers, mist". A group it does not know is left as it was written. */
export function describeConditions(wx: string | null): string | null {
  if (!wx) return null;
  const words = wx.split(/\s+/).map((group) => {
    const m = /^([-+]?)(VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:[A-Z]{2})*)$/.exec(group);
    const kinds = m ? (m[4].match(/../g) ?? []) : [];
    if (!m || kinds.some((k) => !PHENOMENA[k]) || (!m[3] && kinds.length === 0)) return group;
    const what = kinds.map((k) => PHENOMENA[k]).join(' and ');
    const described = {
      MI: `shallow ${what}`, PR: `partial ${what}`, BC: `patches of ${what}`, DR: `low drifting ${what}`, BL: `blowing ${what}`, FZ: `freezing ${what}`,
      SH: what ? `${what} showers` : 'showers', TS: what ? `thunderstorm with ${what}` : 'thunderstorm',
    }[m[3] ?? ''] ?? what;
    return [m[1] === '-' ? 'light' : m[1] === '+' ? 'heavy' : '', described, m[2] ? 'nearby' : ''].filter(Boolean).join(' ');
  });
  const all = words.join(', ');
  return all.charAt(0).toUpperCase() + all.slice(1);
}

/** A forecast with each change on a line of its own; "PROB30 TEMPO" is one change, not two. */
export const tafLines = (taf: string): string =>
  taf.replace(/\s+(?=(?:FM\d{6}|TEMPO|BECMG|PROB\d\d)\b)/g, '\n').replace(/(PROB\d\d)\n(?=TEMPO)/g, '$1 ');

/** The wind along and across a runway, in knots; a negative headwind is a tailwind. */
export function runwayWind(wind: Weather['wind'], heading: number): { head: number; cross: number } | null {
  if (!wind || wind.from === null) return null;
  const angle = ((wind.from - heading) * Math.PI) / 180;
  return { head: wind.speed * Math.cos(angle), cross: Math.abs(wind.speed * Math.sin(angle)) };
}

/** The runway end most nearly into the wind, the longer one when it is close. */
export function favouredRunway(wind: Weather['wind'], field: AirportField | null): RunwayEnd | null {
  // In a light wind any runway will do, and airports choose for other reasons.
  if (!field || !wind || wind.from === null || wind.speed < 5) return null;
  let best: { end: RunwayEnd; head: number; lengthFt: number } | null = null;
  for (const { ends, lengthFt } of field.runways) {
    for (const end of ends) {
      const head = runwayWind(wind, end.heading)!.head;
      if (!best || head > best.head + 0.5 || (head > best.head - 0.5 && lengthFt > best.lengthFt)) best = { end, head, lengthFt };
    }
  }
  return best?.end ?? null;
}

export const temperature = (celsius: number, system: UnitSystem): string =>
  (system === 'us' ? `${Math.round(celsius * 1.8 + 32)} °F` : `${Math.round(celsius)} °C`).replace('-', '−');
export const pressure = (hpa: number, system: UnitSystem): string => (system === 'metric' ? `${Math.round(hpa)} hPa` : `${(hpa / 33.8639).toFixed(2)} inHg`);
export function visibility({ miles, more }: NonNullable<Weather['visibility']>, system: UnitSystem): string {
  const value = system === 'metric' ? miles * 1.609344 : miles;
  const shown = value < 3 ? Number(value.toFixed(2)) : Math.round(value);
  return `${shown}${more ? '+' : ''} ${system === 'metric' ? 'km' : 'mi'}`;
}

const DEMO_REPORT = {
  report: {
    wdir: 310, wspd: 12, wgst: 20, visib: '10+', altim: 1016, temp: -4, dewp: -11, wxString: null, vertVis: null, fltCat: 'VFR', obsTime: null,
    clouds: [{ cover: 'FEW', base: 4500 }, { cover: 'BKN', base: 9000 }],
    rawOb: 'SIMULATED 31012G20KT 10SM FEW045 BKN090 M04/M11 A3000', rawTaf: null,
  },
};

/** Airports report hourly, or when something changes. */
const REFRESH_MS = 5 * 60_000;

export type WeatherState = { state: 'none' } | { state: 'loading' } | { state: 'error' } | { state: 'ready'; weather: Weather };

/** The weather at an airport, kept up to date while it is open; `none` where there is none to be had. */
export function useWeather(code: string | null, template: string | null): WeatherState {
  const [held, setHeld] = useState<{ code: string; result: WeatherState } | null>(null);
  // Only four-letter ICAO codes report; small US fields go by codes of their own.
  const wanted = code && /^[A-Z]{4}$|^[A-Z][A-Z0-9]{3}$/.test(code) && template ? code : null;
  useEffect(() => {
    if (!wanted || !template) return;
    const bases = relayBases(template);
    const controller = new AbortController();
    const done = (result: WeatherState) => !controller.signal.aborted && setHeld({ code: wanted, result });
    const load = async () => {
      if (template === DEMO) return done(wanted === 'KMSP' ? { state: 'ready', weather: { ...readWeather(DEMO_REPORT)!, simulated: true } } : { state: 'none' });
      if (bases.length === 0) return done({ state: 'none' });
      for (const base of bases) {
        try {
          const response = await fetch(`${base}/weather/${wanted}`, { signal: controller.signal });
          // A relay from before it knew about weather.
          if (response.status === 404) continue;
          if (!response.ok) throw new Error(`${response.status}`);
          const weather = readWeather(await response.json());
          return done(weather ? { state: 'ready', weather } : { state: 'none' });
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      // A report already shown stands until there is a newer one.
      setHeld((current) => (controller.signal.aborted || (current?.code === wanted && current.result.state === 'ready') ? current : { code: wanted, result: { state: 'error' } }));
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [wanted, template]);
  if (!wanted) return { state: 'none' };
  return held?.code === wanted ? held.result : { state: 'loading' };
}
