import { useCallback, useState } from 'react';

/**
 * The units things are shown in.
 *
 * Aviation runs on feet, knots and nautical miles almost everywhere in the
 * world, so that is the default; the other two are for people who would
 * rather not convert in their head.
 */
export type UnitSystem = 'aviation' | 'us' | 'metric';

const thousands = (value: number): string => Math.round(value).toLocaleString('en-US');

export interface Units {
  system: UnitSystem;
  /** "34,000 ft". */
  altitude: (feet: number) => string;
  /** "452 kt". */
  speed: (knots: number) => string;
  /** "12.4 nm". */
  distance: (nm: number) => string;
  /** "1,800 ft/min". */
  climb: (feetPerMinute: number) => string;
  /** "11,006 ft", a runway: unrounded. */
  length: (feet: number) => string;
  /** An altitude as a bare number in these units, for chart axes. */
  altitudeValue: (feet: number) => number;
  altitudeUnit: string;
}

const near = (value: number, step: number): number => Math.round(value / step) * step;
/** One decimal while it is small enough to matter. */
const distance = (value: number, unit: string): string => `${value < 10 ? value.toFixed(1) : thousands(value)} ${unit}`;

function imperial(system: UnitSystem, speed: Units['speed'], dist: Units['distance']): Units {
  return {
    system,
    // To the nearest 25 ft down low, where it matters, and 100 ft above.
    altitude: (ft) => `${thousands(near(ft, ft < 5000 ? 25 : 100))} ft`,
    speed,
    distance: dist,
    climb: (fpm) => `${thousands(near(fpm, 50))} ft/min`,
    length: (ft) => `${thousands(ft)} ft`,
    altitudeValue: (ft) => ft,
    altitudeUnit: 'ft',
  };
}

export const UNITS: Record<UnitSystem, Units> = {
  aviation: imperial('aviation', (kt) => `${thousands(kt)} kt`, (nm) => distance(nm, 'nm')),
  us: imperial('us', (kt) => `${thousands(kt * 1.15078)} mph`, (nm) => distance(nm * 1.15078, 'mi')),
  metric: {
    system: 'metric',
    altitude: (ft) => `${thousands(near(ft * 0.3048, 10))} m`,
    speed: (kt) => `${thousands(kt * 1.852)} km/h`,
    distance: (nm) => distance(nm * 1.852, 'km'),
    climb: (fpm) => `${(fpm * 0.00508).toFixed(1)} m/s`,
    length: (ft) => `${thousands(ft * 0.3048)} m`,
    altitudeValue: (ft) => ft * 0.3048,
    altitudeUnit: 'm',
  },
};

const KEY = 'liveplanes.units';

export function useUnits(): [Units, (system: UnitSystem) => void] {
  const [system, setSystem] = useState<UnitSystem>(() => {
    try {
      const stored = window.localStorage.getItem(KEY);
      if (stored === 'us' || stored === 'metric') return stored;
    } catch {
      // Storage unavailable: the default.
    }
    return 'aviation';
  });
  const choose = useCallback((next: UnitSystem) => {
    setSystem(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // It still applies for this visit.
    }
  }, []);
  return [UNITS[system], choose];
}
