import { useCallback, useEffect, useRef, useState } from 'react';
import { canFind, findEmergencies, findPlane } from '../lib/planeFeed.ts';
import type { Plane } from '../lib/planes.ts';
import type { Units } from '../lib/units.ts';
import type { Watched } from '../lib/watchList.ts';
import { PlaneRow } from './PlaneRow.tsx';

/** How often the list and the emergencies are looked at again while this tab is open. */
const REFRESH_MS = 90_000;

/** Starred aircraft, wherever they are, and anyone in the world declaring an emergency. */
export function WatchTab({
  watched,
  planes,
  template,
  units,
  onSelect,
  onForget,
}: {
  watched: Watched[];
  /** Every aircraft the map already has, which need no looking up. */
  planes: Plane[];
  template: string | null;
  units: Units;
  onSelect: (plane: Plane) => void;
  onForget: (watched: Watched) => void;
}) {
  /** By address: where it is, or null when nobody hears it. */
  const [elsewhere, setElsewhere] = useState<Map<string, Plane | null>>(new Map());
  const [emergencies, setEmergencies] = useState<{ planes: Plane[] } | { problem: string } | null>(null);
  const latest = useRef({ watched, planes });
  latest.current = { watched, planes };
  const able = template !== null && canFind(template);

  const refresh = useCallback(
    async (signal: AbortSignal) => {
      if (!template) return;
      try {
        setEmergencies({ planes: await findEmergencies(template, signal) });
      } catch (err) {
        if (signal.aborted) return;
        setEmergencies({ problem: err instanceof Error ? err.message : 'The feeds did not answer.' });
      }
      // One at a time: the feeds behind the relay turn away a rush.
      for (const { id } of latest.current.watched) {
        if (signal.aborted) return;
        if (id.startsWith('~') || latest.current.planes.some((p) => p.id === id)) continue;
        try {
          const plane = await findPlane(template, [{ kind: 'hex', value: id }], signal);
          setElsewhere((map) => new Map(map).set(id, plane));
        } catch {
          if (signal.aborted) return;
          // Whatever was known of it stands until next time.
        }
      }
    },
    [template],
  );

  useEffect(() => {
    if (!able) return;
    const controller = new AbortController();
    const run = () => {
      if (document.visibilityState === 'visible') void refresh(controller.signal);
    };
    run();
    const timer = window.setInterval(run, REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [able, refresh]);

  return (
    <>
      <div className="list-head">
        <h2>Watching</h2>
      </div>
      {watched.length === 0 && <p className="quiet">Open an aircraft and choose ☆ Watch to keep it here. It stays findable wherever it flies, under whatever flight number.</p>}
      <ul className="rows">
        {watched.map((w) => {
          const here = planes.find((p) => p.id === w.id);
          const plane = here ?? elsewhere.get(w.id);
          if (plane) return <PlaneRow key={w.id} plane={plane} units={units} onSelect={onSelect} />;
          return (
            <li key={w.id} className="row row--still">
              <span className="row__main">
                <span className="row__title">{w.registration ?? w.title}</span>
                <span className="row__note">{[w.type, elsewhere.has(w.id) ? 'not in the air just now' : able ? 'looking…' : 'not in view'].filter(Boolean).join(' · ')}</span>
              </span>
              <button type="button" className="link" onClick={() => onForget(w)} aria-label={`Stop watching ${w.registration ?? w.title}`}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>

      <div className="list-head">
        <h2>Emergencies worldwide</h2>
      </div>
      {!able && <p className="quiet">This needs one of this project’s relays.</p>}
      {able && emergencies === null && <p className="quiet">Asking…</p>}
      {emergencies && 'problem' in emergencies && <p className="quiet">{emergencies.problem}</p>}
      {emergencies && 'planes' in emergencies && (
        <>
          {emergencies.planes.length === 0 && <p className="quiet">Nobody is squawking 7500, 7600 or 7700.</p>}
          <ul className="rows">
            {emergencies.planes.map((plane) => (
              <PlaneRow key={plane.id} plane={plane} units={units} onSelect={onSelect} />
            ))}
          </ul>
          {emergencies.planes.length > 0 && <p className="quiet">Many are brief, or a code dialled by mistake: a squawk alone does not say anything is badly wrong.</p>}
        </>
      )}
    </>
  );
}
