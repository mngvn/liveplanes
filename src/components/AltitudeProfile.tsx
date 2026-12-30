import { useState, type PointerEvent } from 'react';
import type { TrackPoint } from '../lib/planeTracker.ts';
import type { Units } from '../lib/units.ts';

/**
 * How high it has been, for as long as it has been watched.
 *
 * One series on one axis: a line with a light fill down to the ground, the
 * last value labelled where the line ends, and the rest on a crosshair.
 */

const WIDTH = 340;
const HEIGHT = 132;
const PAD = { top: 14, right: 12, bottom: 20, left: 46 };

/** Too little to be worth a chart. */
const MIN_SECONDS = 45;

/** Round gridlines: three or four of them up to the highest point. */
function ticks(max: number): number[] {
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(Math.max(1, rough)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? power * 10;
  const out = [];
  for (let v = 0; v < max + step * 0.999; v += step) out.push(v);
  return out;
}

const clock = (t: number): string => new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function AltitudeProfile({ history, units }: { history: TrackPoint[]; units: Units }) {
  const [at, setAt] = useState<number | null>(null);
  const points = history.filter((p): p is TrackPoint & { altitude: number } => p.altitude !== undefined);
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || last.t - first.t < MIN_SECONDS) {
    return <p className="quiet">The altitude chart fills in as this aircraft is watched.</p>;
  }

  const highest = Math.max(...points.map((p) => units.altitudeValue(p.altitude)), units.altitudeValue(1000));
  const grid = ticks(highest);
  const top = grid[grid.length - 1];
  const x = (t: number) => PAD.left + ((t - first.t) / (last.t - first.t)) * (WIDTH - PAD.left - PAD.right);
  const y = (feet: number) => HEIGHT - PAD.bottom - (units.altitudeValue(feet) / top) * (HEIGHT - PAD.top - PAD.bottom);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.altitude).toFixed(1)}`).join('');
  const base = HEIGHT - PAD.bottom;
  const shown = at === null ? null : points[at];

  const track = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * WIDTH;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(points[i].t) - px) < Math.abs(x(points[best].t) - px)) best = i;
    setAt(best);
  };

  // Under the line's end when there is room, above it when it is near the ground.
  const endY = y(last.altitude);
  const labelY = endY < PAD.top + 22 ? endY + 18 : endY - 9;
  const rows = everyMinute(points);
  return (
    <figure className="profile">
      <div className="profile__plot">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Altitude from ${clock(first.t)} to ${clock(last.t)}: ${units.altitude(first.altitude)} to ${units.altitude(last.altitude)}`}
          onPointerMove={track}
          onPointerDown={track}
          onPointerLeave={() => setAt(null)}
        >
          {grid.map((v) => {
            const gy = base - (v / top) * (HEIGHT - PAD.top - PAD.bottom);
            return (
              <g key={v}>
                <line className="profile__grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={gy} y2={gy} />
                <text className="profile__tick" x={PAD.left - 6} y={gy + 3.5} textAnchor="end">
                  {v.toLocaleString('en-US')}
                </text>
              </g>
            );
          })}
          <text className="profile__tick" x={PAD.left} y={HEIGHT - 5}>
            {clock(first.t)}
          </text>
          <text className="profile__tick" x={WIDTH - PAD.right} y={HEIGHT - 5} textAnchor="end">
            {clock(last.t)}
          </text>
          <path className="profile__area" d={`${path}L${x(last.t)} ${base}L${x(first.t)} ${base}Z`} />
          <path className="profile__line" d={path} />
          {shown ? (
            <>
              <line className="profile__cross" x1={x(shown.t)} x2={x(shown.t)} y1={PAD.top} y2={base} />
              <circle className="profile__dot" cx={x(shown.t)} cy={y(shown.altitude)} r={4.5} />
            </>
          ) : (
            <>
              <circle className="profile__dot" cx={x(last.t)} cy={endY} r={4.5} />
              <text className="profile__end" x={WIDTH - PAD.right} y={labelY} textAnchor="end">
                {units.altitude(last.altitude)}
              </text>
            </>
          )}
        </svg>
        {shown && (
          <div
            className="profile__tip"
            style={x(shown.t) > WIDTH / 2 ? { right: `${100 - (x(shown.t) / WIDTH) * 100 + 3}%` } : { left: `${(x(shown.t) / WIDTH) * 100 + 3}%` }}
          >
            <b>{units.altitude(shown.altitude)}</b>
            <span>{shown.groundSpeed === undefined ? '' : units.speed(shown.groundSpeed)}</span>
            <span>{clock(shown.t)}</span>
          </div>
        )}
      </div>
      <details className="profile__table">
        <summary>As a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Altitude</th>
              <th scope="col">Ground speed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.t}>
                <td>{clock(p.t)}</td>
                <td>{units.altitude(p.altitude)}</td>
                <td>{p.groundSpeed === undefined ? '—' : units.speed(p.groundSpeed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** One point a minute, newest first. */
function everyMinute<T extends { t: number }>(points: T[]): T[] {
  const out: T[] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    if (out.length === 0 || out[out.length - 1].t - points[i].t >= 59) out.push(points[i]);
  }
  return out;
}
