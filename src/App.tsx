import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AirportPanel } from './components/AirportPanel.tsx';
import { AirportsTab } from './components/AirportsTab.tsx';
import type { BasemapId } from './components/basemaps.ts';
import { FlightsTab } from './components/FlightsTab.tsx';
import { Legend } from './components/Legend.tsx';
import { OverheadTab } from './components/OverheadTab.tsx';
import { PlanePanel } from './components/PlanePanel.tsx';
import { Settings } from './components/Settings.tsx';
import { GROUND_FROM_ZOOM, RUNWAYS_FROM_ZOOM } from './components/skyLayers.ts';
import { SkyMap, type SkyMapHandle, type View } from './components/SkyMap.tsx';
import { WatchTab } from './components/WatchTab.tsx';
import { useAirportField, useAirports, useRunwayLines, type Airport } from './lib/airports.ts';
import { demoDetails } from './lib/demoSky.ts';
import { NO_FILTERS, planeFilter, type Filters } from './lib/filters.ts';
import type { Point } from './lib/geo.ts';
import { PHONE_QUERY, useMediaQuery } from './lib/mediaQuery.ts';
import { usePersistedFlag } from './lib/persistedFlag.ts';
import { whereBound } from './lib/planeBound.ts';
import { DEMO, findPlane, hasPlaneFeedOverride, planeFeed, planeFeedTemplate, setPlaneFeedOverride } from './lib/planeFeed.ts';
import { flightName } from './lib/planeInfo.ts';
import { routeFits, usePlaneDetails } from './lib/planeLookup.ts';
import { areaCovers, nextArea, type Bounds, type Plane, type PlaneArea } from './lib/planes.ts';
import { PlaneTracker, type PlaneFeedStatus } from './lib/planeTracker.ts';
import { useTheme } from './lib/theme.ts';
import { airportTraffic } from './lib/traffic.ts';
import { useUnits } from './lib/units.ts';
import { useWeather } from './lib/weather.ts';
import { useWatchList } from './lib/watchList.ts';

const TABS = { flights: 'Flights', airports: 'Airports', overhead: 'Overhead', watch: 'Watch' } as const;
type Tab = keyof typeof TABS;

/** What is open in the panel, over whichever tab it was opened from. */
type Selection = { kind: 'plane'; id: string } | { kind: 'airport'; code: string } | null;

/** How long the map must sit still before the feed is asked about a new place. */
const SETTLE_MS = 500;
/** How often the lists and panels catch up with the map. */
const SNAPSHOT_MS = 1000;

/** Keep in step with --panel-width and the phone layout in styles.css. */
const PANEL_WIDTH = 384;
const PHONE_SHEET = 0.52;
const PHONE_PEEK = 104;

const params = new URLSearchParams(window.location.search);

function inBounds(p: Point, [west, south, east, north]: Bounds): boolean {
  return p.lat >= south && p.lat <= north && (((p.lon - west) % 360) + 360) % 360 <= east - west;
}

export function App() {
  const [template] = useState(planeFeedTemplate);
  const demo = template === DEMO;
  const [tracker] = useState(() => new PlaneTracker());
  const [status, setStatus] = useState<PlaneFeedStatus | null>(null);
  const [sky, setSky] = useState<Plane[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [area, setArea] = useState<PlaneArea | null>(null);

  const [tab, setTab] = useState<Tab>('flights');
  const [open, setOpen] = useState(true);
  const [selection, setSelection] = useState<Selection>(() => {
    const id = params.get('aircraft');
    const code = params.get('airport');
    if (id && /^~?[0-9a-f]{6}$/i.test(id)) return { kind: 'plane', id: id.toLowerCase() };
    return code && /^[A-Z0-9]{3,4}$/i.test(code) ? { kind: 'airport', code: code.toUpperCase() } : null;
  });
  /** The chosen aircraft as it was last heard, for when it drops off the feed or is not on it yet. */
  const [heard, setHeard] = useState<Plane | null>(null);
  const [following, setFollowing] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [observer, setObserver] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateProblem, setLocateProblem] = useState<string | null>(null);

  const [basemap, setBasemap] = useState<BasemapId>('streets');
  const [labels, toggleLabels] = usePersistedFlag('liveplanes.labels', true);
  const [units, setUnits] = useUnits();
  const { watched, isWatched, toggle: toggleWatched } = useWatchList();
  const center = view?.center ?? null;
  const theme = useTheme(center);
  const phone = useMediaQuery(PHONE_QUERY);
  const airports = useAirports();
  const runwayLines = useRunwayLines(airports, (view?.zoom ?? 0) >= RUNWAYS_FROM_ZOOM);
  const map = useRef<SkyMapHandle>(null);
  const body = useRef<HTMLDivElement>(null);

  // --- The feed follows the map ----------------------------------------------
  useEffect(() => {
    if (!view) return;
    const timer = window.setTimeout(() => setArea((current) => nextArea(current, view.bounds) ?? current), area ? SETTLE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [view, area]);
  useEffect(() => {
    if (template && area) tracker.retarget(planeFeed(template, area));
  }, [tracker, template, area]);
  useEffect(() => () => tracker.stop(), [tracker]);
  useEffect(() => tracker.onStatus(setStatus), [tracker]);
  useEffect(() => {
    const look = () => setSky(tracker.frame().map((p) => ({ ...p, lat: p.displayLat, lon: p.displayLon })));
    look();
    const timer = window.setInterval(look, SNAPSHOT_MS);
    return () => window.clearInterval(timer);
    // A new answer from the feed shows at once rather than on the next tick.
  }, [tracker, status?.lastUpdate]);

  // --- What is chosen --------------------------------------------------------
  const selectedId = selection?.kind === 'plane' ? selection.id : null;
  const live = selectedId ? sky.find((p) => p.id === selectedId) : undefined;
  useEffect(() => {
    if (live) setHeard(live);
  }, [live]);
  const plane = live ?? (heard?.id === selectedId ? heard : null);
  const lost = plane !== null && !live && Date.now() / 1000 - plane.positionAt > 90;

  const lookup = usePlaneDetails(plane, !demo);
  const details = demo && plane ? demoDetails(plane.callsign) : lookup;
  const published = details !== 'loading' && details ? details.route : null;
  const route = published && plane && routeFits(published, plane) ? published : null;
  const bound = useMemo(() => (plane ? whereBound(plane, route, airports) : null), [plane, route, airports]);

  const airport = (selection?.kind === 'airport' ? airports?.get(selection.code) : null) ?? null;
  const field = useAirportField(airport?.code ?? null);
  const fieldData = field && field !== 'loading' ? field.field : null;
  const traffic = useMemo(
    () => (airport && airports ? airportTraffic(airport, sky, airports, fieldData) : null),
    [airport, airports, sky, fieldData],
  );

  const weather = useWeather(airport?.code ?? null, template);

  const choosePlane = useCallback((next: Plane, fly: boolean) => {
    setSelection({ kind: 'plane', id: next.id });
    setHeard(next);
    setFollowing(false);
    setOpen(true);
    if (fly) map.current?.show(next);
  }, []);
  const chooseAirport = useCallback((next: Airport) => {
    setSelection({ kind: 'airport', code: next.code });
    setFollowing(false);
    setOpen(true);
    map.current?.show(next, next.size === 0 ? 11 : 10);
  }, []);
  const clear = useCallback(() => {
    setSelection(null);
    setFollowing(false);
  }, []);

  // A link to an aircraft finds it wherever it has got to since.
  const linked = useRef(selection);
  useEffect(() => {
    const target = linked.current;
    if (target?.kind !== 'plane' || !template) return;
    linked.current = null;
    findPlane(template, [{ kind: 'hex', value: target.id }])
      .then((found) => found && choosePlane(found, true))
      .catch(() => undefined);
  }, [template, choosePlane]);
  useEffect(() => {
    if (!airport || linked.current?.kind !== 'airport') return;
    linked.current = null;
    chooseAirport(airport);
  }, [airport, chooseAirport]);

  // The address says what is open, for sharing and for reloading.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('aircraft');
    url.searchParams.delete('airport');
    if (selection?.kind === 'plane') url.searchParams.set('aircraft', selection.id);
    if (selection?.kind === 'airport') url.searchParams.set('airport', selection.code);
    window.history.replaceState(window.history.state, '', url);
    body.current?.scrollTo(0, 0);
  }, [selection]);
  const title = plane ? flightName(plane).title : airport ? airport.name : null;
  useEffect(() => {
    document.title = title ? `${title} · liveplanes` : 'liveplanes: live aircraft tracker';
  }, [title]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clear]);

  const locate = () => {
    if (!navigator.geolocation) {
      setLocateProblem('This browser cannot say where you are.');
      return;
    }
    setLocating(true);
    setLocateProblem(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lon: coords.longitude };
        setLocating(false);
        setObserver(here);
        map.current?.show(here);
      },
      () => {
        setLocating(false);
        setLocateProblem('Your location is not available. Check that this site is allowed to use it; until then this is the sky above the middle of the map.');
      },
      { timeout: 15_000, maximumAge: 60_000 },
    );
  };

  // --- What is shown ---------------------------------------------------------
  const shows = useMemo(() => planeFilter(filters), [filters]);
  // What the map is showing, which leaves parked aircraft out until it is close.
  const inView = useMemo(
    () => (view ? sky.filter((p) => inBounds(p, view.bounds) && (!p.onGround || view.zoom >= GROUND_FROM_ZOOM)) : []),
    [sky, view],
  );
  const shown = useMemo(() => inView.filter(shows), [inView, shows]);
  const seen = area && status?.state === 'live' ? { ...area, radiusNm: Math.min(area.radiusNm, status.radiusNm ?? 100) } : null;
  const beyond = seen !== null && view !== null && !areaCovers(seen, view.bounds);
  const coverage = useMemo(
    () => (beyond && seen ? { lat: seen.lat, lon: seen.lon, radiusNm: seen.radiusNm } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beyond, seen?.lat, seen?.lon, seen?.radiusNm],
  );
  const height = typeof window === 'undefined' ? 0 : window.innerHeight;
  const covered = useMemo(
    () => (phone ? { left: 0, bottom: open ? Math.round(height * PHONE_SHEET) : PHONE_PEEK } : { left: open ? PANEL_WIDTH : 0, bottom: 0 }),
    [phone, open, height],
  );
  const toggleBand = (band: number) => {
    const hidden = new Set(filters.hiddenBands);
    if (!hidden.delete(band)) hidden.add(band);
    setFilters({ ...filters, hiddenBands: hidden });
  };

  return (
    <div className={`app${open ? '' : ' is-folded'}`}>
      <SkyMap
        ref={map}
        tracker={tracker}
        basemap={basemap}
        dark={theme.resolved === 'dark'}
        units={units}
        labels={labels}
        shows={shows}
        selectedId={selectedId}
        found={plane}
        bound={bound}
        following={following}
        airports={airports}
        runwayLines={runwayLines}
        airport={airport}
        field={fieldData}
        inUse={traffic?.landing ?? []}
        observer={observer}
        coverage={coverage}
        credit={credit(status?.source ?? null)}
        covered={covered}
        onView={setView}
        onSelectPlane={(id) => {
          const next = tracker.get(id) ?? (heard?.id === id ? heard : undefined);
          if (next) choosePlane(next, false);
        }}
        onSelectAirport={(code) => {
          const next = airports?.get(code);
          if (next) chooseAirport(next);
        }}
        onClear={clear}
        onDrag={() => setFollowing(false)}
      />

      <aside className="panel" aria-label="Aircraft and airports">
        <button type="button" className="panel__fold" aria-expanded={open} aria-label={open ? 'Hide the panel' : 'Show the panel'} onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="m14 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <header className="panel__head">
          <h1>liveplanes</h1>
          <StatusLine status={status} demo={demo} configured={template !== null} />
        </header>
        <nav className="tabs" aria-label="Sections">
          {(Object.keys(TABS) as Tab[]).map((key) => (
            <button
              key={key}
              type="button"
              className="tab"
              aria-current={tab === key && !selection ? 'page' : undefined}
              onClick={() => {
                clear();
                setTab(key);
                setOpen(true);
              }}
            >
              {TABS[key]}
            </button>
          ))}
        </nav>
        <div className="panel__body" ref={body}>
          {template === null && <NoFeed />}
          {selection && (
            <button type="button" className="link back" onClick={clear}>
              ‹ {TABS[tab]}
            </button>
          )}
          {plane && selectedId ? (
            <PlanePanel
              key={plane.id}
              plane={plane}
              lost={lost}
              source={demo ? DEMO : (status?.source ?? null)}
              details={details}
              route={route}
              bound={bound}
              history={tracker.history(plane.id)}
              units={units}
              following={following}
              watched={isWatched(plane.id)}
              onFollow={() => setFollowing(!following)}
              onWatch={() => toggleWatched(plane)}
              onShowBound={() => bound && map.current?.fit(plane, bound.place)}
              onAirport={(code) => {
                const next = airports?.get(code);
                if (next) chooseAirport(next);
              }}
            />
          ) : airport && traffic ? (
            <AirportPanel
              key={airport.code}
              airport={airport}
              field={field}
              traffic={traffic}
              weather={weather}
              units={units}
              lastUpdate={status?.lastUpdate ?? null}
              onSelect={(next) => choosePlane(next, false)}
            />
          ) : selection ? (
            <p className="quiet">{selection.kind === 'plane' ? 'Looking for that aircraft. If nobody is hearing it, it will not appear.' : airports ? 'There is no airport by that code here.' : 'Loading airports…'}</p>
          ) : !view ? null : tab === 'flights' ? (
            <FlightsTab
              planes={inView}
              shown={shown}
              filters={filters}
              onFilters={setFilters}
              center={view.center}
              units={units}
              template={template}
              onSelect={(next) => choosePlane(next, !inBounds(next, view.bounds))}
            />
          ) : tab === 'airports' ? (
            <AirportsTab airports={airports} center={view.center} units={units} onSelect={chooseAirport} />
          ) : tab === 'overhead' ? (
            <OverheadTab
              planes={sky}
              observer={observer ?? view.center}
              located={observer !== null}
              locating={locating}
              problem={locateProblem}
              units={units}
              onLocate={locate}
              onSelect={(next) => choosePlane(next, false)}
            />
          ) : (
            <WatchTab
              watched={watched}
              planes={sky}
              template={template}
              units={units}
              onSelect={(next) => choosePlane(next, true)}
              onForget={(w) => toggleWatched(w)}
            />
          )}
        </div>
      </aside>

      <Settings
        units={units.system}
        onUnits={setUnits}
        theme={theme.choice}
        onTheme={theme.setChoice}
        basemap={basemap}
        onBasemap={setBasemap}
        labels={labels}
        onLabels={toggleLabels}
      />
      <Legend units={units} hidden={filters.hiddenBands} onToggle={toggleBand} />
      {coverage && <p className="hint">Zoom in to see past the dotted ring: the feeds reach {units.distance(coverage.radiusNm)} from the middle.</p>}
    </div>
  );
}

function StatusLine({ status, demo, configured }: { status: PlaneFeedStatus | null; demo: boolean; configured: boolean }) {
  if (!configured) return <p className="status">No aircraft feed</p>;
  const state = status?.state ?? 'loading';
  const text =
    state === 'live'
      ? `${status!.airborne.toLocaleString('en-US')} airborne`
      : state === 'error'
        ? status!.count > 0
          ? 'Feed interrupted, retrying'
          : 'Feed not answering, retrying'
        : 'Listening…';
  return (
    <p className="status" title={status?.error ?? undefined}>
      <span className={`status__dot is-${state}`} />
      <span role="status">{text}</span>
      {demo && <span className="status__demo">Simulated</span>}
      {demo && hasPlaneFeedOverride() && (
        <button type="button" className="link" onClick={() => switchFeed(null)}>
          Exit demo
        </button>
      )}
    </p>
  );
}

function switchFeed(template: string | null) {
  setPlaneFeedOverride(template);
  window.location.reload();
}

/** What a published site shows before it has been given a relay. */
function NoFeed() {
  return (
    <div className="alarm alarm--note">
      <b>No aircraft relay is set up yet.</b> The aircraft feeds cannot be read from a web page directly, so this site needs the small relay in its repository; the README says how.
      <p>
        <button type="button" className="chip" onClick={() => switchFeed(DEMO)}>
          Try it with a simulated sky
        </button>
      </p>
    </div>
  );
}

/** Who the positions came from, for the map's credit line. */
function credit(source: string | null): string {
  const adsb =
    source === DEMO
      ? 'Aircraft simulated'
      : source === 'adsb.lol'
        ? 'Aircraft &copy; <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a> (ODbL)'
        : source === 'adsb.fi'
          ? 'Aircraft from <a href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>'
          : source === 'flyitalyadsb'
            ? 'Aircraft from <a href="https://flyitalyadsb.com" target="_blank" rel="noopener">FlyItalyADSB</a>'
            : 'Aircraft from community ADS-B networks';
  return `${adsb} | Airports: <a href="https://ourairports.com" target="_blank" rel="noopener">OurAirports</a>, FAA`;
}
