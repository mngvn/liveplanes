import { bandOf, flightName, planeKind, type PlaneKind } from './planeInfo.ts';
import type { Plane } from './planes.ts';

/** Which aircraft to show, on the map and in the list alike. */
export interface Filters {
  query: string;
  /** Kinds switched off. */
  hiddenKinds: ReadonlySet<PlaneKind>;
  /** Altitude bands switched off: 0–3, and 4 for the ground. */
  hiddenBands: ReadonlySet<number>;
}

export const NO_FILTERS: Filters = { query: '', hiddenKinds: new Set(), hiddenBands: new Set() };

export const isFiltering = (f: Filters): boolean => f.query.trim() !== '' || f.hiddenKinds.size > 0 || f.hiddenBands.size > 0;

const squash = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Everything an aircraft might be looked for by. */
function matches(plane: Plane, q: string): boolean {
  return [plane.callsign, plane.registration, plane.typeCode, plane.typeName, plane.owner, plane.squawk, plane.id, flightName(plane).title].some(
    (text) => text !== undefined && squash(text).includes(q),
  );
}

export function planeFilter({ query, hiddenKinds, hiddenBands }: Filters): (plane: Plane) => boolean {
  const q = squash(query);
  return (plane) =>
    !hiddenBands.has(bandOf(plane, false)) && (hiddenKinds.size === 0 || !hiddenKinds.has(planeKind(plane))) && (q === '' || matches(plane, q));
}

export type SortBy = 'near' | 'high' | 'low' | 'fast' | 'name';

export const SORTS: Record<SortBy, string> = { near: 'Nearest', high: 'Highest', low: 'Lowest', fast: 'Fastest', name: 'Name' };
