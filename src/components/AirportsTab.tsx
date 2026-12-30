import { useMemo, useState, type FormEvent } from 'react';
import { airportName, type Airport, type AirportIndex } from '../lib/airports.ts';
import { distanceNm, type Point } from '../lib/geo.ts';
import type { Units } from '../lib/units.ts';

/** Any airport in the world, by code, city or name; the nearest ones until something is typed. */
export function AirportsTab({ airports, center, units, onSelect }: { airports: AirportIndex | null; center: Point; units: Units; onSelect: (airport: Airport) => void }) {
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    if (!airports) return [];
    if (query.trim()) return airports.search(query, 30, center);
    // The ones with airlines first, then the small fields between them.
    const near = airports.near(center, 120);
    return [...near.filter((n) => n.airport.scheduled).slice(0, 6), ...near.filter((n) => !n.airport.scheduled).slice(0, 14)].map((n) => n.airport);
  }, [airports, query, center]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (query.trim() && found[0]) onSelect(found[0]);
  };
  return (
    <>
      <form className="search" role="search" onSubmit={submit}>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Airport code, city or name"
          aria-label="Search airports"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </form>
      <div className="list-head">
        <h2>{query.trim() ? `${found.length === 30 ? 'Top 30' : found.length} found` : 'Near the middle of the map'}</h2>
      </div>
      <ul className="rows">
        {found.map((airport) => (
          <li key={airport.code}>
            <button type="button" className="row" onClick={() => onSelect(airport)}>
              <span className={`row__code size-${airport.size}`}>{airport.short}</span>
              <span className="row__main">
                <span className="row__title">{airportName(airport)}</span>
                <span className="row__note">{[airport.city !== airportName(airport) ? airport.city : null, airport.country].filter(Boolean).join(', ')}</span>
              </span>
              <span className="row__aside row__note">{units.distance(distanceNm(center, airport))}</span>
            </button>
          </li>
        ))}
      </ul>
      {!airports && <p className="quiet">Loading airports…</p>}
      {airports && query.trim() !== '' && found.length === 0 && <p className="quiet">No airport by that name. Small fields are only listed for the United States.</p>}
    </>
  );
}
