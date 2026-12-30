import type * as maplibregl from 'maplibre-gl';
import type { Palette } from '../lib/palette.ts';

/** The sources and layers this app draws over the basemap. */

export const SOURCES = ['coverage', 'runways', 'airports', 'plane-trail', 'plane-ahead', 'plane-ahead-end', 'observer', 'planes'] as const;
export type SourceId = (typeof SOURCES)[number];

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Parked and taxiing aircraft are drawn once the airfield itself is big enough to see. */
export const GROUND_FROM_ZOOM = 10.5;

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
  const add = (layer: maplibregl.LayerSpecification) => {
    if (!map.getLayer(layer.id)) map.addLayer(layer);
  };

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
  add({
    id: 'airports-dot',
    type: 'circle',
    source: 'airports',
    minzoom: 4,
    filter: airportFilter,
    paint: {
      'circle-color': p.halo,
      'circle-stroke-color': p.airport,
      'circle-stroke-width': ['case', ['get', 'chosen'], 3, 1.6],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2, 9, ['match', ['get', 'size'], 2, 4.5, 1, 3.6, 2.8], 13, 5.5],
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
      'text-size': ['match', ['get', 'size'], 2, 12, 10.5],
      'text-anchor': 'top',
      'text-offset': [0, 0.5],
      'text-letter-spacing': 0.06,
      'symbol-sort-key': ['-', 3, ['get', 'size']],
    },
    paint: { 'text-color': p.airportLabel, 'text-halo-color': p.halo, 'text-halo-width': 1.4 },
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
        4, ['*', 0.3, size],
        8, ['*', 0.52, size],
        12, ['*', 0.74, size],
        16, size,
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
