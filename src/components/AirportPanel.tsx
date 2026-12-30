import type { ReactNode } from 'react';
import { airportName, surfaceName, type Airport, type AirportField } from '../lib/airports.ts';
import { flyingTime, relativeAge } from '../lib/planeInfo.ts';
import type { Plane } from '../lib/planes.ts';
import type { AirportTraffic } from '../lib/traffic.ts';
import type { Units } from '../lib/units.ts';
import type { WeatherState } from '../lib/weather.ts';
import { AirportWeather } from './AirportWeather.tsx';
import { PlaneRow } from './PlaneRow.tsx';

/** An airport: who is coming and going, which runways are in use, and its facts. */
export function AirportPanel({
  airport,
  field,
  traffic,
  weather,
  units,
  lastUpdate,
  onSelect,
}: {
  airport: Airport;
  /** Runways and frequencies, where they are known. */
  field: { field: AirportField; cycle: string } | null | 'loading';
  traffic: AirportTraffic;
  weather: WeatherState;
  units: Units;
  lastUpdate: number | null;
  onSelect: (plane: Plane) => void;
}) {
  const known = field !== 'loading' ? field : null;
  const { arrivals, departures, ground, landing, departing } = traffic;
  const codes = [airport.code !== airport.short ? airport.code : null, [airport.city, airport.country].filter(Boolean).join(', '), `${units.length(airport.elevation)} above sea level`];
  return (
    <article className="detail">
      <header className="detail__head">
        <h2>
          <span className="detail__code">{airport.short}</span> {airportName(airport)}
        </h2>
        <p>{codes.filter(Boolean).join(' · ')}</p>
      </header>

      {(landing.length > 0 || departing.length > 0) && (
        <dl className="gauges">
          {landing.length > 0 && (
            <div>
              <dt>Landing on</dt>
              <dd>{landing.join(', ')}</dd>
            </div>
          )}
          {departing.length > 0 && (
            <div>
              <dt>Departing from</dt>
              <dd>{departing.join(', ')}</dd>
            </div>
          )}
        </dl>
      )}

      <AirportWeather result={weather} field={known?.field ?? null} landing={landing} units={units} />

      <Movements title="Arriving" empty="Nobody looks to be arriving just now." count={arrivals.length}>
        {arrivals.map(({ plane, nm, minutes, runway }) => (
          <PlaneRow
            key={plane.id}
            plane={plane}
            units={units}
            onSelect={onSelect}
            note={[plane.typeCode, runway && `runway ${runway}`].filter(Boolean).join(' · ')}
            aside={<Aside top={units.distance(nm)} under={minutes === null ? '' : flyingTime(minutes)} />}
          />
        ))}
      </Movements>
      <Movements title="Just left" empty="Nobody has just left." count={departures.length}>
        {departures.map(({ plane, nm, runway }) => (
          <PlaneRow
            key={plane.id}
            plane={plane}
            units={units}
            onSelect={onSelect}
            note={[plane.typeCode, runway && `runway ${runway}`].filter(Boolean).join(' · ')}
            aside={<Aside top={`${units.distance(nm)} out`} under={plane.altitude === undefined ? '' : units.altitude(plane.altitude)} />}
          />
        ))}
      </Movements>
      <Movements title="On the ground" empty="Nobody on the ground is being heard." count={ground.length}>
        {ground.map((plane) => (
          <PlaneRow key={plane.id} plane={plane} units={units} onSelect={onSelect} aside={<Aside top={(plane.groundSpeed ?? 0) > 3 ? 'Taxiing' : 'Parked'} under="" />} />
        ))}
      </Movements>

      {known && known.field.runways.length > 0 && (
        <section>
          <h3>Runways</h3>
          <table className="table">
            <tbody>
              {[...known.field.runways]
                .sort((a, b) => b.lengthFt - a.lengthFt)
                .map((runway) => (
                  <tr key={runway.ends.map((e) => e.id).join('/')}>
                    <th scope="row">{runway.ends.map((e) => e.id).join(' / ')}</th>
                    <td>
                      {units.length(runway.lengthFt)} × {units.length(runway.widthFt)}
                      <small>{surfaceName(runway.surface)}</small>
                    </td>
                    <td>
                      {runway.ends
                        .filter((e) => e.ils !== null)
                        .map((e) => (
                          <small key={e.id}>
                            ILS {e.id} {e.ils!.toFixed(2)}
                          </small>
                        ))}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      )}
      {known && known.field.frequencies.length > 0 && (
        <section>
          <h3>Radio frequencies</h3>
          <dl className="facts">
            {known.field.frequencies.map(({ label, mhz }) => (
              <div key={label} className="facts__pair">
                <dt>{label}</dt>
                <dd>{mhz.map((f) => f.toFixed(3).replace(/0{1,2}$/, '')).join(', ')}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {field === null && airport.country !== 'US' && <p className="quiet">Runways and radio frequencies are only included for airports in the United States.</p>}

      <p className="credit">
        Arrivals and departures are worked out from what each aircraft is doing{lastUpdate ? `, as of ${relativeAge(lastUpdate)}` : ''}, not from a timetable, so a flight still far out is not listed.
        {known && ` Airport data: FAA, cycle ${known.cycle}. Not for navigation.`}
      </p>
    </article>
  );
}

const Aside = ({ top, under }: { top: string; under: string }) => (
  <>
    <span>{top}</span>
    <span className="row__note">{under}</span>
  </>
);

function Movements({ title, empty, count, children }: { title: string; empty: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h3>
        {title} {count > 0 && <span className="count">{count}</span>}
      </h3>
      {count === 0 ? <p className="quiet">{empty}</p> : <ul className="rows">{children}</ul>}
    </section>
  );
}
