import type * as maplibregl from 'maplibre-gl';
import type { Palette } from '../lib/palette.ts';
import { VECTOR_SOURCE_ID } from './basemaps.ts';

/** The sources and layers this app draws over the basemap. */

export const SOURCES = ['coverage', 'airfields', 'runways', 'airports', 'plane-trail', 'plane-ahead', 'plane-ahead-end', 'observer', 'planes'] as const;
export type SourceId = (typeof SOURCES)[number];

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Parked and taxiing aircraft are drawn once the airfield itself is big enough to see. */
export const GROUND_FROM_ZOOM = 10.5;
/** Runways are a few pixels long from here. */
export const RUNWAYS_FROM_ZOOM = 7.5;
/** The basemap's own airfields, worldwide and in full, start here. */
const AIRFIELDS_FROM_ZOOM = 10;

type Expression = maplibregl.ExpressionSpecification;

/** Colours by the feature's `band`: 0–3 by altitude, 4 on the ground, 5 in trouble. */
const bandColour = (p: Palette): Expression => [
  'match',
  ['get', 'band'],
  0, p.bands[0],
  1, p.bands[1],
  2, p.bands[2],
  3, p.bands[3],
  5, p.danger,
  p.parked,
];

const FONT = ['Noto Sans Regular'];
const BOLD = ['Noto Sans Bold'];

export function addSkyLayers(map: maplibregl.Map, p: Palette, labels: boolean): void {
  for (const id of SOURCES) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
  const add = (layer: maplibregl.LayerSpecification, before?: string) => {
    if (!map.getLayer(layer.id)) map.addLayer(layer, before);
  };

  // Every airfield, under the basemap's labels: its grounds outlined and its
  // runways lit, whether or not anyone has chosen it.
  const underLabels = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
  const grounds = {
    source: VECTOR_SOURCE_ID,
    'source-layer': 'aeroway',
    minzoom: AIRFIELDS_FROM_ZOOM,
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'class'], 'aerodrome']] as maplibregl.FilterSpecification,
  };
  add({ id: 'airfield-grounds', type: 'fill', ...grounds, paint: { 'fill-color': p.airport, 'fill-opacity': 0.13 } }, underLabels);
  add(
    {
      id: 'airfield-outline',
      type: 'line',
      ...grounds,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.airport, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 14, 2.4], 'line-opacity': 0.85 },
    },
    underLabels,
  );
  const runwayWidth: Expression = ['interpolate', ['exponential', 1.6], ['zoom'], 8, 1.6, 12, 3.6, 16, 14];
  add(
    {
      id: 'airfield-runway',
      type: 'line',
      source: VECTOR_SOURCE_ID,
      'source-layer': 'aeroway',
      minzoom: AIRFIELDS_FROM_ZOOM,
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'class'], 'runway']],
      paint: { 'line-color': p.airport, 'line-width': runwayWidth, 'line-opacity': 0.6 },
    },
    underLabels,
  );
  add(
    {
      id: 'airfield-runway-far',
      type: 'line',
      source: 'airfields',
      minzoom: RUNWAYS_FROM_ZOOM,
      maxzoom: AIRFIELDS_FROM_ZOOM,
      filter: ['>=', ['zoom'], ['match', ['get', 'size'], [1, 2], RUNWAYS_FROM_ZOOM, 9]] as unknown as maplibregl.FilterSpecification,
      paint: { 'line-color': p.airport, 'line-width': runwayWidth, 'line-opacity': 0.8 },
    },
    underLabels,
  );

  // How far the feed can see, when the map shows further.
  add({
    id: 'coverage',
    type: 'line',
    source: 'coverage',
    paint: { 'line-color': p.muted, 'line-opacity': 0.55, 'line-width': 1.2, 'line-dasharray': [2, 3] },
  });

  // The chosen airport's runways, with a centreline running out from each
  // end in use: what traffic is lining up on.
  add({
    id: 'runway-line',
    type: 'line',
    source: 'runways',
    filter: ['==', ['get', 'kind'], 'runway'],
    layout: { 'line-cap': 'butt' },
    paint: {
      'line-color': p.airport,
      'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 8, 1.5, 12, 4, 16, 16],
      'line-opacity': 0.75,
    },
  });
  add({
    id: 'runway-final',
    type: 'line',
    source: 'runways',
    filter: ['==', ['get', 'kind'], 'final'],
    paint: { 'line-color': p.airport, 'line-width': 1.2, 'line-opacity': 0.7, 'line-dasharray': [4, 3] },
  });
  add({
    id: 'runway-id',
    type: 'symbol',
    source: 'runways',
    minzoom: 11,
    filter: ['==', ['get', 'kind'], 'end'],
    layout: { 'text-field': ['get', 'id'], 'text-font': BOLD, 'text-size': 12, 'text-allow-overlap': true },
    paint: { 'text-color': p.airportLabel, 'text-halo-color': p.halo, 'text-halo-width': 1.6 },
  });

  // Airports: the big ones from far out, the small fields once close.
  const airportFilter: maplibregl.FilterSpecification = [
    '>=',
    ['zoom'],
    ['match', ['get', 'size'], 2, 4, 1, 7, 9],
  ] as unknown as maplibregl.FilterSpecification;
  const radius = (big: number, middling: number, small: number): Expression => ['match', ['get', 'size'], 2, big, 1, middling, small];
  // A soft light around it, which is what finds the eye from far out.
  add({
    id: 'airports-glow',
    type: 'circle',
    source: 'airports',
    minzoom: 4,
    maxzoom: 13,
    filter: airportFilter,
    paint: {
      'circle-color': p.airport,
      'circle-blur': 0.9,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.25, 8, 0.45, 11, 0.35, 13, 0],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, radius(6, 0, 0), 9, radius(20, 12, 8), 13, radius(34, 20, 12)],
    },
  });
  // Solid from far out; a ring once the runways under it can be seen.
  add({
    id: 'airports-dot',
    type: 'circle',
    source: 'airports',
    minzoom: 4,
    filter: airportFilter,
    paint: {
      'circle-color': ['case', ['get', 'chosen'], p.halo, p.airport],
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 9, 1, 11, 0],
      'circle-stroke-color': ['case', ['get', 'chosen'], p.airportLabel, p.airport],
      'circle-stroke-width': ['case', ['get', 'chosen'], 3.5, 1.8],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, radius(2.4, 1, 1), 9, radius(4, 3.2, 2.4), 13, 6],
    },
  });
  add({
    id: 'airports-label',
    type: 'symbol',
    source: 'airports',
    minzoom: 5,
    filter: airportFilter,
    layout: {
      'text-field': ['get', 'code'],
      'text-font': BOLD,
      'text-size': ['match', ['get', 'size'], 2, 14, 1, 12, 11],
      'text-anchor': 'top',
      'text-offset': [0, 0.6],
      'text-letter-spacing': 0.06,
      'symbol-sort-key': ['-', 3, ['get', 'size']],
    },
    paint: { 'text-color': p.airportLabel, 'text-halo-color': p.halo, 'text-halo-width': 1.8 },
  });

  // Where the chosen plane has been, coloured by how high it was…
  add({
    id: 'plane-trail',
    type: 'line',
    source: 'plane-trail',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': bandColour(p), 'line-width': 2.6, 'line-opacity': 0.9 },
  });
  // …and where it is going.
  add({
    id: 'plane-ahead',
    type: 'line',
    source: 'plane-ahead',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': p.text, 'line-width': 1.4, 'line-opacity': 0.55, 'line-dasharray': [1, 2.4] },
  });
  add({
    id: 'plane-ahead-end',
    type: 'circle',
    source: 'plane-ahead-end',
    paint: { 'circle-radius': 5, 'circle-color': p.halo, 'circle-stroke-color': p.text, 'circle-stroke-width': 2 },
  });
  add({
    id: 'plane-ahead-label',
    type: 'symbol',
    source: 'plane-ahead-end',
    layout: { 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': 12, 'text-anchor': 'bottom', 'text-offset': [0, -0.7] },
    paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.6 },
  });

  add({
    id: 'observer',
    type: 'circle',
    source: 'observer',
    paint: { 'circle-radius': 6, 'circle-color': p.observer, 'circle-stroke-color': p.halo, 'circle-stroke-width': 2.5 },
  });

  // The aircraft.
  add({
    id: 'planes-ring',
    type: 'circle',
    source: 'planes',
    filter: ['any', ['get', 'chosen'], ['==', ['get', 'band'], 5]],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 12, 12, 21],
      'circle-color': ['case', ['==', ['get', 'band'], 5], p.danger, p.text],
      'circle-opacity': 0.14,
      'circle-stroke-color': ['case', ['==', ['get', 'band'], 5], p.danger, p.text],
      'circle-stroke-width': 1.5,
      'circle-stroke-opacity': 0.9,
    },
  });
  const size: Expression = ['get', 'size'];
  add({
    id: 'planes',
    type: 'symbol',
    source: 'planes',
    layout: {
      'icon-image': ['get', 'shape'],
      'icon-rotate': ['get', 'track'],
      'icon-rotation-alignment': 'map',
      'icon-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4, ['*', 0.32, size],
        8, ['*', 0.62, size],
        12, ['*', 0.86, size],
        16, ['*', 1.15, size],
      ],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'altitude'],
    },
    paint: {
      'icon-color': bandColour(p),
      'icon-halo-color': p.casing,
      'icon-halo-width': 1.2,
      'icon-opacity': ['case', ['get', 'stale'], 0.4, 1],
    },
  });
  const label = {
    'text-font': BOLD,
    'text-size': 11,
    'text-anchor': 'left',
    'text-offset': [1.4, 0] as [number, number],
    'text-justify': 'left',
    'text-max-width': 30,
  } satisfies maplibregl.SymbolLayerSpecification['layout'];
  const twoLines: Expression = ['format', ['get', 'label'], {}, '\n', {}, ['get', 'detail'], { 'font-scale': 0.92, 'text-font': ['literal', FONT] }];
  add({
    id: 'planes-label',
    type: 'symbol',
    source: 'planes',
    minzoom: 8,
    filter: ['!', ['any', ['get', 'chosen'], ['==', ['get', 'band'], 5]]],
    layout: {
      ...label,
      'text-field': ['step', ['zoom'], ['get', 'label'], 9.5, twoLines],
      'text-optional': true,
      'symbol-sort-key': ['-', 0, ['get', 'altitude']],
      visibility: labels ? 'visible' : 'none',
    },
    paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.4, 'text-opacity': ['case', ['get', 'stale'], 0.45, 0.92] },
  });
  add({
    id: 'planes-label-chosen',
    type: 'symbol',
    source: 'planes',
    filter: ['any', ['get', 'chosen'], ['==', ['get', 'band'], 5]],
    layout: { ...label, 'text-size': 13, 'text-offset': [1.9, 0], 'text-field': twoLines, 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.8 },
  });
}
