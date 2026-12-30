import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Airport, AirportField, AirportIndex, RunwayLine } from '../lib/airports.ts';
import { greatCircle, type Point } from '../lib/geo.ts';
import { PALETTES } from '../lib/palette.ts';
import type { Bound } from '../lib/planeBound.ts';
import { altitudeBand, bandOf, isAlarming, planeHeight, planeLabel, planeTrend, TREND_MARKS } from '../lib/planeInfo.ts';
import { deadReckon, type Bounds, type Plane, type PlaneArea } from '../lib/planes.ts';
import type { PlaneTracker, TrackedPlane } from '../lib/planeTracker.ts';
import { planeSilhouette, SILHOUETTES } from '../lib/silhouettes.ts';
import type { Units } from '../lib/units.ts';
import { quietAttribution, ATTRIBUTION_SHOW_MS, type AttributionState, type QuietAttribution } from './attribution.ts';
import { isDarkMap, styleFor, type BasemapId } from './basemaps.ts';
import { addSkyIcons } from './skyIcons.ts';
import { addSkyLayers, GROUND_FROM_ZOOM, SOURCES, type SourceId } from './skyLayers.ts';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export interface View {
  bounds: Bounds;
  center: Point;
  zoom: number;
}

export interface SkyMapHandle {
  /** Brings a place into view, zooming in at least as far as `zoom`. */
  show: (point: Point, zoom?: number) => void;
  /** Shows two places at once. */
  fit: (a: Point, b: Point) => void;
}

interface SkyMapProps {
  tracker: PlaneTracker;
  ref: Ref<SkyMapHandle>;
  basemap: BasemapId;
  dark: boolean;
  units: Units;
  labels: boolean;
  /** Which aircraft are drawn; the chosen one always is. */
  shows: (plane: Plane) => boolean;
  selectedId: string | null;
  /** Drawn until the tracker hears it: one found by search, somewhere else. */
  found: Plane | null;
  bound: Bound | null;
  following: boolean;
  airports: AirportIndex | null;
  /** Every runway known, to draw airfields before the basemap has them. */
  runwayLines: RunwayLine[] | null;
  airport: Airport | null;
  field: AirportField | null;
  /** Runway ends in use at the chosen airport, for their centrelines. */
  inUse: string[];
  observer: Point | null;
  /** Drawn as a ring when the map shows past it. */
  coverage: PlaneArea | null;
  credit: string;
  /** Pixels of the map the panel covers. */
  covered: { left: number; bottom: number };
  onView: (view: View) => void;
  onSelectPlane: (id: string) => void;
  onSelectAirport: (code: string) => void;
  onClear: () => void;
  /** The map was dragged by hand, so it should stop chasing the plane. */
  onDrag: () => void;
}

const LAST_VIEW = 'liveplanes.view';

/** Where the map opens the first time: over Minneapolis–St Paul. */
const HOME_VIEW = { center: [-93.22, 44.93] as [number, number], zoom: 8.6 };

function lastView(): { center: [number, number]; zoom: number } {
  try {
    const { lat, lon, zoom } = JSON.parse(window.localStorage.getItem(LAST_VIEW) ?? '') as Record<string, unknown>;
    if (typeof lat === 'number' && typeof lon === 'number' && typeof zoom === 'number' && Math.abs(lat) <= 85) {
      return { center: [lon, lat], zoom };
    }
  } catch {
    // Nothing remembered.
  }
  return HOME_VIEW;
}

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const point = (at: Point, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [at.lon, at.lat] },
  properties,
});
const line = (coordinates: [number, number][], properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties,
});

/**
 * The map, and everything drawn on it.
 *
 * MapLibre is driven directly rather than through React: aircraft move
 * several times a second, and the map keeps its own state. Everything the
 * frame loop needs is read from a ref, so a change of filter or theme never
 * restarts it.
 */
export function SkyMap(props: SkyMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const latest = useRef(props);
  latest.current = props;
  /** What each source holds, to put back when the style is changed. */
  const data = useRef(new Map<SourceId, GeoJSON.FeatureCollection>());
  const hovered = useRef<string | null>(null);
  const attribution = useRef<{ state: AttributionState; control: maplibregl.AttributionControl | null; quiet: QuietAttribution | null }>({
    state: { open: true, settled: false },
    control: null,
    quiet: null,
  });

  const { tracker, basemap, dark, labels, credit, covered } = props;
  const palette = PALETTES[isDarkMap(basemap, dark) ? 'dark' : 'light'];

  const put = (id: SourceId, features: GeoJSON.Feature[]) => {
    const body = collection(features);
    data.current.set(id, body);
    const source = mapRef.current?.getSource(id) as maplibregl.GeoJSONSource | undefined;
    source?.setData(body);
  };

  useEffect(() => {
    const view = lastView();
    const map = new maplibregl.Map({
      container: container.current!,
      style: styleFor(latest.current.basemap, latest.current.dark),
      ...view,
      minZoom: 2,
      maxZoom: 18,
      // The view travels in the address, so a link opens on the same sky.
      hash: 'map',
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

    const setUp = () => {
      const p = PALETTES[isDarkMap(latest.current.basemap, latest.current.dark) ? 'dark' : 'light'];
      addSkyIcons(map);
      addSkyLayers(map, p, latest.current.labels);
      for (const id of SOURCES) {
        const held = data.current.get(id);
        if (held) (map.getSource(id) as maplibregl.GeoJSONSource).setData(held);
      }
    };
    map.on('style.load', setUp);

    const report = () => {
      const b = map.getBounds();
      const c = map.getCenter().wrap();
      const zoom = map.getZoom();
      latest.current.onView({
        bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        center: { lat: c.lat, lon: c.lng },
        zoom,
      });
      // Redraw as often as a jet moves half a pixel, and no more.
      const metresPerPixel = (78_271 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom;
      tracker.setFrameInterval(Math.max(0, Math.min(1000, ((metresPerPixel * 0.5) / 250) * 1000)));
      try {
        window.localStorage.setItem(LAST_VIEW, JSON.stringify({ lat: c.lat, lon: c.lng, zoom }));
      } catch {
        // It will open at home next time.
      }
    };
    map.on('load', report);
    map.on('moveend', report);
    map.on('dragstart', () => latest.current.onDrag());
    const fold = () => attribution.current.quiet?.fold();
    for (const event of ['dragstart', 'zoomstart', 'click'] as const) map.on(event, fold);
    const foldTimer = window.setTimeout(fold, ATTRIBUTION_SHOW_MS);

    /** The aircraft, or failing that the airport, nearest a tap. */
    const under = (at: maplibregl.Point, reach: number): { plane?: string; airport?: string } => {
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [at.x - reach, at.y - reach],
        [at.x + reach, at.y + reach],
      ];
      const nearest = (layers: string[], key: string): string | undefined => {
        const present = layers.filter((id) => map.getLayer(id));
        let best: { id: string; d: number } | null = null;
        for (const feature of present.length ? map.queryRenderedFeatures(box, { layers: present }) : []) {
          const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates;
          const p = map.project([lon, lat]);
          const d = Math.hypot(p.x - at.x, p.y - at.y);
          if (!best || d < best.d) best = { id: String(feature.properties[key]), d };
        }
        return best?.id;
      };
      const plane = nearest(['planes', 'planes-label', 'planes-label-chosen'], 'id');
      return plane ? { plane } : { airport: nearest(['airports-dot', 'airports-label'], 'icao') };
    };
    map.on('click', (event) => {
      const touch = (event.originalEvent as PointerEvent).pointerType === 'touch';
      const hit = under(event.point, touch ? 18 : 8);
      if (hit.plane) latest.current.onSelectPlane(hit.plane);
      else if (hit.airport) latest.current.onSelectAirport(hit.airport);
      else latest.current.onClear();
    });
    map.on('mousemove', (event) => {
      const hit = under(event.point, 6);
      hovered.current = hit.plane ?? null;
      map.getCanvas().style.cursor = hit.plane || hit.airport ? 'pointer' : '';
    });
    map.on('mouseout', () => void (hovered.current = null));

    let trailAt = 0;
    const drawPlanes = (planes: TrackedPlane[]) => {
      const { shows, selectedId, units, found, following } = latest.current;
      const zoom = map.getZoom();
      const view = map.getBounds();
      const padLat = (view.getNorth() - view.getSouth()) * 0.1;
      const padLon = (view.getEast() - view.getWest()) * 0.1;
      const features: GeoJSON.Feature[] = [];
      let chosen: (Plane & Point) | null = null;
      const draw = (plane: Plane, at: Point, track: number, stale: boolean) => {
        const isChosen = plane.id === selectedId || plane.id === hovered.current;
        const trend = planeTrend(plane);
        const shape = planeSilhouette(plane);
        features.push(
          point(at, {
            id: plane.id,
            shape,
            size: SILHOUETTES[shape].size,
            band: bandOf(plane, isAlarming(plane)),
            track,
            altitude: plane.altitude ?? 0,
            stale,
            chosen: isChosen,
            label: planeLabel(plane),
            detail: plane.onGround ? '' : [planeHeight(plane, units), trend ? TREND_MARKS[trend] : ''].filter(Boolean).join(' '),
          }),
        );
      };
      for (const plane of planes) {
        const at = { lat: plane.displayLat, lon: plane.displayLon };
        if (plane.id === selectedId) chosen = { ...plane, ...at };
        else {
          if (plane.onGround && zoom < GROUND_FROM_ZOOM) continue;
          if (at.lat < view.getSouth() - padLat || at.lat > view.getNorth() + padLat) continue;
          // Longitude repeats: compare it on the turn of the world in view.
          const west = view.getWest() - padLon;
          if (((((at.lon - west) % 360) + 360) % 360) > view.getEast() + padLon - west) continue;
          if (!shows(plane)) continue;
        }
        draw(plane, at, plane.displayTrack, plane.stale);
      }
      if (!chosen && found && found.id === selectedId) {
        chosen = found;
        draw(found, found, found.track ?? 0, false);
      }
      put('planes', features);

      // The trail needs only keep up with the plane's own reports.
      const now = performance.now();
      if (chosen && now - trailAt > 250) {
        trailAt = now;
        const history = tracker.history(chosen.id);
        const segments: GeoJSON.Feature[] = [];
        for (let i = 1; i < history.length; i++) {
          const a = history[i - 1];
          const b = history[i];
          segments.push(line([[a.lon, a.lat], [b.lon, b.lat]], { band: chosen.onGround ? 4 : altitudeBand(b.altitude ?? a.altitude) }));
        }
        put('plane-trail', segments);
      } else if (!chosen && trailAt !== 0) {
        trailAt = 0;
        put('plane-trail', []);
      }
      if (chosen && following && !map.isMoving()) map.jumpTo({ center: [chosen.lon, chosen.lat] });
    };
    const offFrame = tracker.onFrame(drawPlanes);

    // The panel sliding, a phone turning: the map fills whatever it is given.
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(container.current!);

    return () => {
      offFrame();
      resize.disconnect();
      window.clearTimeout(foldTimer);
      attribution.current.quiet?.dispose();
      attribution.current.quiet = null;
      attribution.current.control = null;
      map.remove();
      mapRef.current = null;
    };
    // The map is made once; everything it reads that changes comes through `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracker]);

  // A new style takes the app's layers with it; `style.load` puts them back.
  const styled = useRef({ basemap, dark });
  useEffect(() => {
    const was = styled.current;
    if (styleFor(was.basemap, was.dark) === styleFor(basemap, dark)) return;
    styled.current = { basemap, dark };
    mapRef.current?.setStyle(styleFor(basemap, dark), { diff: false });
  }, [basemap, dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer('planes-label')) map.setLayoutProperty('planes-label', 'visibility', labels ? 'visible' : 'none');
  }, [labels]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const held = attribution.current;
    held.quiet?.dispose();
    if (held.control) map.removeControl(held.control);
    held.control = new maplibregl.AttributionControl({ compact: true, customAttribution: credit });
    map.addControl(held.control, 'bottom-right');
    held.quiet = quietAttribution(map, held.state);
  }, [credit, tracker]);

  // The middle of the map is the middle of what the panel leaves showing.
  const { left, bottom } = covered;
  useEffect(() => {
    mapRef.current?.easeTo({ padding: { left, bottom, top: 0, right: 0 }, duration: 0 });
  }, [left, bottom, tracker]);

  const { airports, airport } = props;
  const chosenCode = airport?.code;
  useEffect(() => {
    put(
      'airports',
      (airports?.all ?? []).map((a) => point(a, { icao: a.code, code: a.short, size: a.size, chosen: a.code === chosenCode })),
    );
  }, [airports, chosenCode]);

  const { runwayLines } = props;
  useEffect(() => {
    if (runwayLines) put('airfields', runwayLines.map(({ size, ends }) => line(ends, { size })));
  }, [runwayLines]);

  const { field, inUse } = props;
  const finals = inUse.join(' ');
  useEffect(() => {
    const features: GeoJSON.Feature[] = [];
    for (const { ends } of field?.runways ?? []) {
      features.push(line(ends.map((e): [number, number] => [e.lon, e.lat]), { kind: 'runway' }));
      for (const end of ends) {
        features.push(point(end, { kind: 'end', id: end.id }));
        if (!finals.split(' ').includes(end.id)) continue;
        // Ten miles of centreline: 3,600 knots is a mile a second.
        const out = deadReckon(end.lat, end.lon, end.heading + 180, 3600, 10);
        features.push(line([[end.lon, end.lat], [out.lon, out.lat]], { kind: 'final' }));
      }
    }
    put('runways', features);
  }, [field, finals]);

  const { bound, selectedId } = props;
  useEffect(() => {
    const at = selectedId ? (tracker.position(selectedId) ?? latest.current.found) : null;
    // A guess at "towards Denver" is a direction, not a place to draw a line to.
    if (!at || !bound || bound.kind === 'toward') {
      put('plane-ahead', []);
      put('plane-ahead-end', []);
      return;
    }
    const path = greatCircle(at, bound.place);
    put('plane-ahead', [line(path, {})]);
    const [lon, lat] = path[path.length - 1];
    put('plane-ahead-end', [point({ lat, lon }, { name: bound.place.code })]);
  }, [bound, selectedId, tracker]);

  const { observer, coverage } = props;
  useEffect(() => put('observer', observer ? [point(observer, {})] : []), [observer]);
  useEffect(() => {
    if (!coverage) return put('coverage', []);
    const ring: [number, number][] = [];
    for (let i = 0; i <= 72; i++) {
      const at = deadReckon(coverage.lat, coverage.lon, i * 5, 3600, coverage.radiusNm);
      ring.push([at.lon, at.lat]);
    }
    put('coverage', [line(ring, {})]);
  }, [coverage]);

  useImperativeHandle(props.ref, () => ({
    show: (at, zoom = 9) => {
      const map = mapRef.current;
      if (!map) return;
      map.flyTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), zoom), duration: 1400 });
    },
    fit: (a, b) => {
      const path = greatCircle(a, b);
      const bounds = new maplibregl.LngLatBounds();
      for (const p of path) bounds.extend(p);
      mapRef.current?.fitBounds(bounds, { padding: 70, maxZoom: 11, duration: 1400 });
    },
  }));

  return <div ref={container} className="map" style={{ background: palette.land }} role="application" aria-label="Map of aircraft" />;
}
