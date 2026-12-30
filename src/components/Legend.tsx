import { ALTITUDE_BANDS } from '../lib/planeInfo.ts';
import type { Units } from '../lib/units.ts';

/** What the colours mean, and a way to hide the bands someone is not interested in. */
export function Legend({ units, hidden, onToggle }: { units: Units; hidden: ReadonlySet<number>; onToggle: (band: number) => void }) {
  const metric = units.system === 'metric';
  const short = (feet: number) => (metric ? (feet * 0.0003048).toFixed(1) : `${feet / 1000}k`);
  const labels = ALTITUDE_BANDS.map((from, i) => {
    const to = ALTITUDE_BANDS[i + 1];
    if (to === undefined) return `${short(from)}+`;
    return from === 0 ? `<${short(to)}` : `${short(from).replace('k', '')}–${short(to)}`;
  });
  return (
    <div className="legend" role="group" aria-label={`Altitude colours, ${metric ? 'kilometres' : 'thousands of feet'}: tap one to hide or show it`}>
      {['Ground', ...labels].map((label, i) => {
        const band = i === 0 ? 4 : i - 1;
        return (
          <button key={label} type="button" className="legend__band" aria-pressed={!hidden.has(band)} onClick={() => onToggle(band)}>
            <span className={`legend__swatch band-${band}`} />
            {label}
          </button>
        );
      })}
      <span className="legend__unit">{metric ? 'km' : 'ft'}</span>
    </div>
  );
}
