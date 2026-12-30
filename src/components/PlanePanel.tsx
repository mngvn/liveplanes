import { useState, type ReactNode } from 'react';
import { bearingGap, compassWord, distanceKm, distanceNm, type Point } from '../lib/geo.ts';
import type { Bound } from '../lib/planeBound.ts';
import {
  flightName,
  flyingTime,
  isAlarming,
  planeEmergency,
  planeHeight,
  planeTrend,
  PLANE_PATH,
  relativeAge,
  titleCase,
} from '../lib/planeInfo.ts';
import type { PlaneDetails, RouteAirport } from '../lib/planeLookup.ts';
import type { Plane } from '../lib/planes.ts';
import type { TrackPoint } from '../lib/planeTracker.ts';
import { safeWebUrl } from '../lib/safeUrl.ts';
import type { Units } from '../lib/units.ts';
import { AltitudeProfile } from './AltitudeProfile.tsx';

/**
 * The chosen aircraft: who it is, where it is going, what its instruments
 * say, and where every fact came from, because a crowd-sourced route can be
 * wrong.
 */
export function PlanePanel({
  plane,
  lost,
  source,
  details,
  route,
  bound,
  history,
  units,
  following,
  watched,
  onFollow,
  onWatch,
  onShowBound,
  onAirport,
}: {
  plane: Plane;
  /** It has dropped off the feed: what is shown is the last that was heard. */
  lost: boolean;
  source: string | null;
  /** What adsbdb knows about it, once looked up. */
  details: PlaneDetails | null | 'loading';
  /** Its published route, only when it is actually flying it. */
  route: PlaneDetails['route'];
  bound: Bound | null;
  history: TrackPoint[];
  units: Units;
  following: boolean;
  watched: boolean;
  onFollow: () => void;
  onWatch: () => void;
  onShowBound: () => void;
  onAirport: (code: string) => void;
}) {
  const loaded = details !== 'loading' ? details : null;
  const name = flightName(plane);
  const aircraft = loaded?.aircraft ?? null;
  // A crowd-sourced address, loaded without a tap: web images only, over https.
  const photo = safeWebUrl(aircraft?.photo, { upgrade: true });
  const type = aircraftType(plane, aircraft);
  const emergency = planeEmergency(plane);
  const subtitle = [
    plane.callsign && plane.callsign !== name.title ? plane.callsign : null,
    route?.airline && route.airline !== name.airline ? route.airline : name.brand,
    type,
  ].filter(Boolean);
  const registration = plane.registration ?? aircraft?.registration;
  const owner = plane.owner ?? aircraft?.owner;

  return (
    <article className="detail">
      <header className="detail__head">
        <h2>{name.title}</h2>
        <p>{subtitle.join(' · ') || 'Aircraft'}</p>
      </header>

      {emergency && (
        <p className={isAlarming(plane) ? 'alarm' : 'alarm alarm--note'} role={isAlarming(plane) ? 'alert' : undefined}>
          <b>{emergency.title}</b> {emergency.meaning}
        </p>
      )}
      {lost && <p className="alarm alarm--note"><b>Out of range.</b> No receiver has heard it for a while; this is the last that was known.</p>}

      {route && <RouteLine origin={route.origin} destination={route.destination} plane={plane} onAirport={onAirport} />}

      <section className="where">
        <p className="where__now">{whereNow(plane, route, units)}</p>
        {bound && <p className="where__bound">{boundText(bound, plane, units, Boolean(loaded?.route && !route))}</p>}
      </section>

      <div className="chips">
        <button type="button" className="chip" aria-pressed={following} onClick={onFollow} disabled={lost}>
          {following ? 'Following' : 'Follow'}
        </button>
        <button type="button" className="chip" aria-pressed={watched} onClick={onWatch}>
          {watched ? '★ Watching' : '☆ Watch'}
        </button>
        {bound && bound.kind !== 'toward' && (
          <button type="button" className="chip" onClick={onShowBound}>
            Show route
          </button>
        )}
        <ShareButton plane={plane} title={name.title} />
      </div>

      <Instruments plane={plane} units={units} />

      <section>
        <h3>Altitude</h3>
        <AltitudeProfile history={history} units={units} />
      </section>

      <section>
        <h3>Aircraft</h3>
        {photo && (
          <img
            className="photo"
            src={photo}
            alt={type ? `A ${type}` : 'The aircraft'}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
          />
        )}
        <dl className="facts">
          <Fact label="Type" value={type && plane.typeCode && type !== plane.typeCode ? `${type} (${plane.typeCode})` : type} />
          <Fact label="Registration" value={registration} />
          <Fact label="Operator" value={owner && titleCase(owner)} />
          <Fact label="Built" value={plane.year && `${plane.year}`} />
          <Fact label="Flight number" value={route?.flight} />
          <Fact label="Squawk" value={plane.squawk && `${plane.squawk}${squawkMeaning(plane.squawk)}`} />
          <Fact label="Mode S address" value={plane.id.startsWith('~') ? 'None: tracked by ground radar' : plane.id.toUpperCase()} />
        </dl>
        {details === 'loading' && <p className="quiet">Looking it up…</p>}
      </section>

      {!plane.id.startsWith('~') && source !== 'demo' && (
        <p className="detail__link">
          <a className="chip" href={`https://globe.adsb.lol/?icao=${encodeURIComponent(plane.id)}`} target="_blank" rel="noopener noreferrer">
            Full track on adsb.lol <span aria-hidden="true">↗</span>
          </a>
        </p>
      )}

      <p className="credit">
        Position {relativeAge(plane.positionAt)}, from {sourceName(source)}.
        {source !== 'demo' && loaded && (loaded.aircraft || loaded.route) && ' Aircraft and route from adsbdb.com: a route is what the flight number usually flies.'}
        {loaded?.route && !route && ' The route listed for it does not pass anywhere near here, so it is left out.'}
      </p>
    </article>
  );
}

function Fact({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (!value) return null;
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

/** What the cockpit is reporting: only the readings this aircraft sends. */
function Instruments({ plane, units }: { plane: Plane; units: Units }) {
  const cells: [string, ReactNode][] = [];
  const add = (label: string, value: number | undefined, show: (v: number) => ReactNode) => {
    if (value !== undefined) cells.push([label, show(value)]);
  };
  const degrees = (v: number) => `${String(Math.round(v) % 360).padStart(3, '0')}°`;
  if (!plane.onGround) add('Altitude', plane.altitude, units.altitude);
  add('Ground speed', plane.groundSpeed, units.speed);
  if (!plane.onGround) {
    add('Vertical speed', plane.verticalRate, (v) => (Math.abs(v) < 50 ? 'Level' : `${v > 0 ? '+' : '−'}${units.climb(Math.abs(v))}`));
    add('Track', plane.track, (v) => `${degrees(v)} ${compassWord(v)}`);
    // The nose points off the track when the wind is across it.
    if (plane.track !== undefined && plane.heading !== undefined && bearingGap(plane.track, plane.heading) >= 2) add('Heading', plane.heading, degrees);
    add('Autopilot altitude', plane.selectedAltitude, units.altitude);
    add('Indicated airspeed', plane.ias, units.speed);
    add('True airspeed', plane.tas, units.speed);
    add('Mach', plane.mach, (v) => v.toFixed(2));
    if (plane.windSpeed !== undefined) add('Wind', plane.windFrom, (v) => `${degrees(v)} at ${units.speed(plane.windSpeed!)}`);
    add('Outside air', plane.outsideTemp, (v) => (units.system === 'us' ? `${Math.round(v * 1.8 + 32)} °F` : `${Math.round(v)} °C`));
    add('Altimeter', plane.qnh, (v) => (units.system === 'metric' ? `${Math.round(v)} hPa` : `${(v * 0.02953).toFixed(2)} inHg`));
  }
  if (cells.length === 0) return null;
  return (
    <section>
      <h3>In the cockpit</h3>
      <dl className="gauges">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ShareButton({ plane, title }: { plane: Plane; title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?aircraft=${encodeURIComponent(plane.id)}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: `${title} on liveplanes`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Changed their mind, or no clipboard: nothing to say.
    }
  };
  return (
    <button type="button" className="chip" onClick={() => void share()}>
      <span aria-live="polite">{copied ? 'Link copied' : 'Share'}</span>
    </button>
  );
}

function RouteLine({ origin, destination, plane, onAirport }: { origin: RouteAirport; destination: RouteAirport; plane: Plane; onAirport: (code: string) => void }) {
  // How far along: the share of the trip already flown, by distance.
  const flown = distanceKm(origin, plane);
  const left = distanceKm(plane, destination);
  const progress = flown + left > 0 ? flown / (flown + left) : 0;
  const end = (airport: RouteAirport, word: string) => (
    <button type="button" className="route__end" onClick={() => onAirport(airport.icao)} aria-label={`${word} ${airport.city || airport.name}`}>
      <b>{airport.iata}</b>
      <span>{airport.city || airport.name}</span>
    </button>
  );
  return (
    <div className="route">
      {end(origin, 'From')}
      <div className="route__track" aria-hidden="true">
        <span className="route__flown" style={{ width: `${progress * 100}%` }} />
        <span className="route__plane" style={{ left: `${progress * 100}%` }}>
          <svg viewBox="0 0 40 40" width="18" height="18">
            <path d={PLANE_PATH} fill="currentColor" transform="rotate(90 20 20)" />
          </svg>
        </span>
      </div>
      {end(destination, 'To')}
    </div>
  );
}

/** Where it is going, how far, how long, and how sure. */
function boundText(bound: Bound, plane: Plane, units: Units, routeRejected: boolean): string {
  const { name, code } = bound.place;
  const far = units.distance(bound.nm);
  const time = bound.minutes === null ? '' : `, ${flyingTime(bound.minutes)} at this speed`;
  switch (bound.kind) {
    case 'destination':
      return `${far} to ${name}${time}.`;
    case 'landing':
      return `Looks like it is landing at ${name} (${code}), ${far} ahead: a guess from its height and heading.`;
    case 'toward':
      return `Heading ${compassWord(plane.track ?? 0)}, towards ${name}. ${
        routeRejected ? 'The route listed for this flight does not match where it is' : 'No route is published for it'
      }, so this is just the way it is pointing.`;
  }
}

/** "Descending into Minneapolis, 3,400 ft", "Climbing through 12,000 ft", "Cruising at 35,000 ft". */
function whereNow(plane: Plane, route: PlaneDetails['route'], units: Units): string {
  const height = planeHeight(plane, units);
  if (plane.onGround) return 'On the ground';
  if (!height) return 'Altitude not reported';
  const trend = planeTrend(plane);
  const near = (a: Point) => distanceNm(a, plane) < 50;
  if (route && trend === 'descending' && near(route.destination)) return `Descending into ${route.destination.city || route.destination.name}, ${height}`;
  if (route && trend === 'climbing' && near(route.origin)) return `Climbing out of ${route.origin.city || route.origin.name}, ${height}`;
  if (trend === 'climbing') return `Climbing through ${height}`;
  if (trend === 'descending') return `Descending through ${height}`;
  if ((plane.altitude ?? 0) >= 18000) return `Cruising at ${height}`;
  return `Flying at ${height}`;
}

/** The codes that mean the same everywhere they are used. */
function squawkMeaning(code: string): string {
  if (code === '1200') return ', flying by sight (US)';
  if (code === '7000') return ', flying by sight (Europe)';
  if (code === '7700') return ', emergency';
  if (code === '7600') return ', lost radio';
  if (code === '7500') return ', unlawful interference';
  return '';
}

function sourceName(source: string | null): string {
  if (source === 'demo') return 'the demo sky: this aircraft is simulated';
  if (source === 'adsb.lol') return 'adsb.lol, a community ADS-B network (ODbL)';
  if (source === 'flyitalyadsb') return 'FlyItalyADSB, a community ADS-B network';
  return source ? `${source}, a community ADS-B network` : 'a community ADS-B network';
}

/** "Airbus A321", from the lookup where it has one, else the feed's own words. */
function aircraftType(plane: Plane, aircraft: PlaneDetails['aircraft']): string | null {
  if (aircraft?.manufacturer && aircraft.type) {
    return aircraft.type.toLowerCase().startsWith(aircraft.manufacturer.toLowerCase()) ? aircraft.type : `${aircraft.manufacturer} ${aircraft.type}`;
  }
  // The feed shouts the maker and leaves the model alone: "BOEING 737-800".
  if (plane.typeName) return plane.typeName.replace(/\b[A-Z]{4,}\b/g, (word) => titleCase(word));
  return plane.typeCode ?? null;
}
