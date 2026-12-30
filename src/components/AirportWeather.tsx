import type { AirportField } from '../lib/airports.ts';
import { relativeAge } from '../lib/planeInfo.ts';
import type { Units } from '../lib/units.ts';
import { CATEGORY_LABELS, favouredRunway, pressure, runwayWind, tafLines, temperature, visibility, type WeatherState } from '../lib/weather.ts';

/** The weather at an airport, in words first and then as pilots read it. */
export function AirportWeather({ result, field, landing, units }: { result: WeatherState; field: AirportField | null; landing: string[]; units: Units }) {
  if (result.state === 'none') return null;
  if (result.state !== 'ready') {
    return (
      <section>
        <h3>Weather</h3>
        <p className="quiet">{result.state === 'loading' ? 'Loading the weather…' : 'The weather service did not answer.'}</p>
      </section>
    );
  }
  const w = result.weather;
  const ends = field?.runways.flatMap((r) => r.ends) ?? [];
  const inUse = landing.map((id) => ends.find((e) => e.id === id)).filter((e) => e !== undefined);
  const favoured = inUse.length === 0 ? favouredRunway(w.wind, field) : null;
  const wind = w.wind;
  const facts: [string, string | null][] = [
    ['Wind', wind && (wind.speed === 0 ? 'Calm' : `${wind.from === null ? 'Variable' : `${String(wind.from).padStart(3, '0')}°`} at ${units.speed(wind.speed)}${wind.gust ? `, gusting ${units.speed(wind.gust)}` : ''}`)],
    ['Visibility', w.visibility && visibility(w.visibility, units.system)],
    ['Cloud ceiling', w.ceiling === null ? (w.sky ? 'None' : null) : units.altitude(w.ceiling)],
    ['Temperature', w.temperature === null ? null : temperature(w.temperature, units.system)],
    ['Dew point', w.dewpoint === null ? null : temperature(w.dewpoint, units.system)],
    ['Altimeter', w.altimeter === null ? null : pressure(w.altimeter, units.system)],
  ];
  return (
    <section>
      <h3>Weather</h3>
      <p className="weather__now">
        {w.category && <b className={`weather__category is-${w.category.toLowerCase()}`} title={CATEGORY_LABELS[w.category]}>{w.category}</b>}
        {[w.conditions, w.sky].filter(Boolean).join('. ') || (w.category && CATEGORY_LABELS[w.category])}
      </p>
      <dl className="gauges">
        {facts
          .filter((fact): fact is [string, string] => Boolean(fact[1]))
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {wind && wind.speed > 0 && [...inUse, ...(favoured ? [favoured] : [])].map((end) => {
        const on = runwayWind(wind, end.heading);
        if (!on) return null;
        return (
          <p key={end.id} className="weather__runway">
            {favoured ? `The wind favours runway ${end.id}` : `Runway ${end.id}`}: {units.speed(Math.abs(on.head))} {on.head < -0.5 ? 'tailwind' : 'headwind'}, {units.speed(on.cross)} crosswind
          </p>
        );
      })}
      <details className="weather__raw">
        <summary>METAR{w.taf ? ' and TAF' : ''}</summary>
        <p>{w.metar}</p>
        {w.taf && <p>{tafLines(w.taf)}</p>}
      </details>
      <p className="quiet">{w.simulated ? 'Simulated' : `${w.observedAt ? `Observed ${relativeAge(w.observedAt)}, ` : ''}US National Weather Service`}</p>
    </section>
  );
}
