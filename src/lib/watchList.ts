import { useCallback, useState } from 'react';
import { flightName } from './planeInfo.ts';
import type { Plane } from './planes.ts';

/**
 * Aircraft someone wants to keep an eye on, remembered in this browser.
 *
 * An airframe, not a flight: the transponder address stays with the aircraft
 * for as long as it is registered, whatever number it flies under today.
 */
export interface Watched {
  id: string;
  /** What it was called when it was starred: "Delta 1554". */
  title: string;
  registration?: string;
  type?: string;
}

const KEY = 'liveplanes.watched';
/** Each is looked up one at a time, so a list of hundreds would never finish. */
const MAX_WATCHED = 40;

export function readWatched(stored: string | null): Watched[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((w): w is Watched => typeof w?.id === 'string' && typeof w?.title === 'string').slice(0, MAX_WATCHED);
  } catch {
    return [];
  }
}

export function useWatchList(): { watched: Watched[]; isWatched: (id: string) => boolean; toggle: (plane: Pick<Plane, 'id' | 'callsign' | 'registration' | 'typeCode' | 'typeName'>) => void } {
  const [watched, setWatched] = useState<Watched[]>(() => {
    try {
      return readWatched(window.localStorage.getItem(KEY));
    } catch {
      return [];
    }
  });
  const toggle = useCallback((plane: Pick<Plane, 'id' | 'callsign' | 'registration' | 'typeCode' | 'typeName'>) => {
    setWatched((list) => {
      const next = list.some((w) => w.id === plane.id)
        ? list.filter((w) => w.id !== plane.id)
        : [{ id: plane.id, title: flightName(plane).title, registration: plane.registration, type: plane.typeCode }, ...list].slice(0, MAX_WATCHED);
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Kept for this visit only.
      }
      return next;
    });
  }, []);
  return { watched, toggle, isWatched: (id) => watched.some((w) => w.id === id) };
}
