import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { readQuery } from '../lib/airlines.ts';
import { isFiltering, NO_FILTERS, SORTS, type Filters, type SortBy } from '../lib/filters.ts';
import { distanceNm, type Point } from '../lib/geo.ts';
import { canFind, findPlane } from '../lib/planeFeed.ts';
import { flightName, isAlarming, KIND_LABELS, planeKind, type PlaneKind } from '../lib/planeInfo.ts';
import type { Plane } from '../lib/planes.ts';
import type { Units } from '../lib/units.ts';
import { PlaneRow } from './PlaneRow.tsx';

/** Rows drawn before "Show more": a busy sky has hundreds. */
const PAGE = 60;

const KINDS = Object.keys(KIND_LABELS) as PlaneKind[];

type Search = { state: 'idle' } | { state: 'looking' } | { state: 'done'; message: string };

/** Everything in view, searchable, and a way to find a flight anywhere else. */
export function FlightsTab({
  planes,
  shown,
  filters,
  onFilters,
  center,
  units,
  template,
  onSelect,
}: {
  /** Every aircraft in view, before filtering. */
  planes: Plane[];
  /** Those the filters let through. */
  shown: Plane[];
  filters: Filters;
  onFilters: (filters: Filters) => void;
  center: Point;
  units: Units;
  template: string | null;
  onSelect: (plane: Plane) => void;
}) {
  const [sort, setSort] = useState<SortBy>('near');
  const [limit, setLimit] = useState(PAGE);
  const [search, setSearch] = useState<Search>({ state: 'idle' });
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lookups = useMemo(() => readQuery(filters.query), [filters.query]);
  const searchable = template !== null && canFind(template) && lookups.length > 0;

  useEffect(() => {
    // "/" is where every map and mail client puts search.
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== '/' || event.ctrlKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      request.current?.abort();
    };
  }, []);

  const sorted = useMemo(() => sortPlanes(shown, sort, center), [shown, sort, center]);
  const alarming = planes.filter(isAlarming);
  const counts = useMemo(() => {
    const out = new Map<PlaneKind, number>();
    for (const plane of planes) out.set(planeKind(plane), (out.get(planeKind(plane)) ?? 0) + 1);
    return out;
  }, [planes]);

  const change = (query: string) => {
    request.current?.abort();
    setSearch({ state: 'idle' });
    setLimit(PAGE);
    onFilters({ ...filters, query });
  };

  const lookWorldwide = async () => {
    if (!template) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearch({ state: 'looking' });
    try {
      const plane = await findPlane(template, lookups, controller.signal);
      if (controller.signal.aborted) return;
      if (plane) {
        setSearch({ state: 'idle' });
        // It is about to be on the map; the search that found it would hide everything else there.
        onFilters({ ...filters, query: '' });
        onSelect(plane);
      } else {
        setSearch({ state: 'done', message: `Nobody is hearing ${filters.query.trim()} right now. It may be parked, over an ocean, or flying under another number.` });
      }
    } catch (err) {
      if (!controller.signal.aborted) setSearch({ state: 'done', message: err instanceof Error ? err.message : 'The search did not work.' });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (filters.query.trim() && sorted.length === 1) onSelect(sorted[0]);
    else if (searchable) void lookWorldwide();
  };

  const toggleKind = (kind: PlaneKind) => {
    const hidden = new Set(filters.hiddenKinds);
    if (!hidden.delete(kind)) hidden.add(kind);
    onFilters({ ...filters, hiddenKinds: hidden });
  };

  return (
    <>
      <form className="search" role="search" onSubmit={submit}>
        <input
          ref={input}
          type="search"
          value={filters.query}
          onChange={(event) => change(event.target.value)}
          placeholder="Flight, tail number, type or airline"
          aria-label="Search flights"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="search"
        />
      </form>
      {searchable && (
        <button type="button" className="chip chip--wide" onClick={() => void lookWorldwide()} disabled={search.state === 'looking'}>
          {search.state === 'looking' ? 'Searching…' : `Search worldwide for ${lookups[0].value.toUpperCase()}`}
        </button>
      )}
      {search.state === 'done' && <p className="quiet" role="status">{search.message}</p>}

      <div className="chips" role="group" aria-label="Kinds of aircraft">
        {KINDS.map((kind) => (
          <button key={kind} type="button" className="chip" aria-pressed={!filters.hiddenKinds.has(kind)} onClick={() => toggleKind(kind)}>
            {KIND_LABELS[kind]} <span className="chip__count">{counts.get(kind) ?? 0}</span>
          </button>
        ))}
      </div>

      {alarming.length > 0 && (
        <ul className="rows rows--alarm" aria-label="Emergencies in view">
          {alarming.map((plane) => (
            <PlaneRow key={plane.id} plane={plane} units={units} onSelect={onSelect} />
          ))}
        </ul>
      )}

      <div className="list-head">
        <h2>{sorted.length === planes.length ? `${planes.length.toLocaleString('en-US')} in view` : `${sorted.length.toLocaleString('en-US')} of ${planes.length.toLocaleString('en-US')} in view`}</h2>
        {isFiltering(filters) && (
          <button type="button" className="link" onClick={() => onFilters(NO_FILTERS)}>
            Clear
          </button>
        )}
        <label className="select">
          <span className="visually-hidden">Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortBy)}>
            {Object.entries(SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="rows">
        {sorted.slice(0, limit).map((plane) => (
          <PlaneRow key={plane.id} plane={plane} units={units} onSelect={onSelect} />
        ))}
      </ul>
      {sorted.length > limit && (
        <button type="button" className="chip chip--wide" onClick={() => setLimit(limit + PAGE)}>
          Show more
        </button>
      )}
      {planes.length > 0 && sorted.length === 0 && <p className="quiet">Nothing in view matches.</p>}
    </>
  );
}

function sortPlanes(planes: Plane[], by: SortBy, center: Point): Plane[] {
  const keyed = (key: (plane: Plane) => number) =>
    planes
      .map((plane) => ({ plane, k: key(plane) }))
      .sort((a, b) => a.k - b.k)
      .map((entry) => entry.plane);
  switch (by) {
    case 'near':
      return keyed((p) => distanceNm(center, p));
    case 'high':
      return keyed((p) => -(p.altitude ?? -1));
    case 'low':
      return keyed((p) => (p.onGround ? Infinity : (p.altitude ?? Infinity)));
    case 'fast':
      return keyed((p) => -(p.groundSpeed ?? -1));
    case 'name':
      return [...planes].sort((a, b) => flightName(a).title.localeCompare(flightName(b).title, 'en', { numeric: true }));
  }
}
