import type { ReactNode } from 'react';
import { bandOf, flightName, isAlarming, planeEmergency, planeHeight, planeTrend, TREND_MARKS } from '../lib/planeInfo.ts';
import type { Plane } from '../lib/planes.ts';
import type { Units } from '../lib/units.ts';
import { PlaneIcon } from './PlaneIcon.tsx';

/** One aircraft in a list: what it is, and how high and fast; or whatever `aside` says instead. */
export function PlaneRow({
  plane,
  units,
  onSelect,
  note,
  aside,
}: {
  plane: Plane;
  units: Units;
  onSelect: (plane: Plane) => void;
  note?: ReactNode;
  aside?: ReactNode;
}) {
  const alarming = isAlarming(plane);
  const trend = planeTrend(plane);
  const name = flightName(plane).title;
  const about = [plane.registration !== name ? plane.registration : null, plane.typeCode].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className="row" onClick={() => onSelect(plane)}>
        <span className={`row__icon band-${bandOf(plane, alarming)}`}>
          <PlaneIcon plane={plane} size={22} />
        </span>
        <span className="row__main">
          <span className="row__title">{name}</span>
          <span className="row__note">{alarming ? <b className="danger">{planeEmergency(plane)!.title}</b> : (note ?? (about || 'Aircraft'))}</span>
        </span>
        <span className="row__aside">
          {aside ?? (
            <>
              <span>
                {plane.onGround ? 'Ground' : planeHeight(plane, units) || '—'}
                {trend && trend !== 'level' && <span aria-label={trend}> {TREND_MARKS[trend]}</span>}
              </span>
              <span className="row__note">{plane.groundSpeed === undefined ? '' : units.speed(plane.groundSpeed)}</span>
            </>
          )}
        </span>
      </button>
    </li>
  );
}
