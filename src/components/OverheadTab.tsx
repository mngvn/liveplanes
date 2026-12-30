import { useMemo } from 'react';
import { compassWord, type Point } from '../lib/geo.ts';
import { sight, VISIBLE_ELEVATION, whereToLook } from '../lib/overhead.ts';
import { bandOf, flightName, isAlarming } from '../lib/planeInfo.ts';
import type { Plane } from '../lib/planes.ts';
import type { Units } from '../lib/units.ts';
import { PlaneIcon } from './PlaneIcon.tsx';
import { PlaneRow } from './PlaneRow.tsx';

const DOME = 300;
const RADIUS = 128;

/** What is in the sky above someone: which way to look, and how far up. */
export function OverheadTab({
  planes,
  observer,
  located,
  locating,
  problem,
  units,
  onLocate,
  onSelect,
}: {
  planes: Plane[];
  observer: Point;
  /** The observer is where this device is, rather than the middle of the map. */
  located: boolean;
  locating: boolean;
  problem: string | null;
  units: Units;
  onLocate: () => void;
  onSelect: (plane: Plane) => void;
}) {
  const visible = useMemo(
    () =>
      planes
        .filter((plane) => !plane.onGround && plane.altitude !== undefined)
        .map((plane) => ({ plane, ...sight(observer, plane) }))
        .filter((s) => s.elevation >= VISIBLE_ELEVATION)
        .sort((a, b) => b.elevation - a.elevation),
    [planes, observer],
  );
  /** Straight up is the middle, the horizon is the rim. */
  const place = (bearing: number, elevation: number) => {
    const r = (1 - elevation / 90) * RADIUS;
    const angle = (bearing * Math.PI) / 180;
    return { x: DOME / 2 + r * Math.sin(angle), y: DOME / 2 - r * Math.cos(angle) };
  };

  return (
    <>
      <div className="list-head">
        <h2>{located ? 'Above you' : 'Above the middle of the map'}</h2>
        <button type="button" className="chip" onClick={onLocate} disabled={locating}>
          {locating ? 'Finding you…' : located ? 'Update my location' : 'Use my location'}
        </button>
      </div>
      {problem && <p className="quiet" role="status">{problem}</p>}

      <svg className="dome" viewBox={`0 0 ${DOME} ${DOME}`} role="img" aria-label={`Sky chart: ${visible.length} aircraft at least ${VISIBLE_ELEVATION}° above the horizon`}>
        {[0, 30, 60].map((elevation) => (
          <circle key={elevation} className="dome__ring" cx={DOME / 2} cy={DOME / 2} r={(1 - elevation / 90) * RADIUS} />
        ))}
        <path className="dome__ring" d={`M${DOME / 2} ${DOME / 2 - RADIUS}V${DOME / 2 + RADIUS}M${DOME / 2 - RADIUS} ${DOME / 2}H${DOME / 2 + RADIUS}`} />
        {[30, 60].map((elevation) => (
          <text key={elevation} className="dome__degree" x={DOME / 2 + 4} y={DOME / 2 - (1 - elevation / 90) * RADIUS + 11}>
            {elevation}°
          </text>
        ))}
        {(['N', 'E', 'S', 'W'] as const).map((letter, i) => {
          const { x, y } = place(i * 90, -8.5);
          return (
            <text key={letter} className="dome__compass" x={x} y={y + 4.5} textAnchor="middle">
              {letter}
            </text>
          );
        })}
        {visible.map(({ plane, bearing, elevation }) => {
          const { x, y } = place(bearing, elevation);
          return (
            <g key={plane.id} className={`dome__plane band-${bandOf(plane, isAlarming(plane))}`} transform={`translate(${x - 11} ${y - 11})`} onClick={() => onSelect(plane)}>
              <title>{`${flightName(plane).title}: ${whereToLook(elevation, compassWord(bearing))}`}</title>
              <rect width="22" height="22" fill="transparent" />
              <PlaneIcon plane={plane} size={22} />
            </g>
          );
        })}
      </svg>
      <p className="quiet">The middle is straight up, the rim is the horizon, and north is at the top, like the map: hold it flat and turn it to face north.</p>

      <ul className="rows">
        {visible.map(({ plane, bearing, elevation, nm, closest }) => (
          <PlaneRow
            key={plane.id}
            plane={plane}
            units={units}
            onSelect={onSelect}
            note={`${capital(whereToLook(elevation, compassWord(bearing)))}${closest && closest.seconds > 20 && closest.nm < nm * 0.8 ? `, closest in ${soon(closest.seconds)}` : ''}`}
            aside={
              <>
                <span>{Math.round(elevation)}° up</span>
                <span className="row__note">{units.distance(nm)}</span>
              </>
            }
          />
        ))}
      </ul>
      {visible.length === 0 && <p className="quiet">Nothing is high enough to see just now.</p>}
    </>
  );
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const soon = (seconds: number): string => (seconds < 90 ? `${Math.round(seconds / 5) * 5} s` : `${Math.round(seconds / 60)} min`);
