import {
  Map as MapLibreMap,
  AttributionControl,
  setWorkerUrl,
  type Map as MLMap,
  type StyleSpecification,
  type LayerSpecification,
  type ExpressionSpecification,
  type GeoJSONSource,
} from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { JAPAN_BOUNDS, type GeoData } from './geo';
import { installImageFactory, pinImageId } from './mapImages';
import { pinIcon } from './tags';
import type { Place } from './db';
// MapLibre runs its map work in a web worker; let Vite bundle that worker file.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
setWorkerUrl(workerUrl);

/** Free vector basemap, no API key (OpenStreetMap data). */
export const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Below this zoom, pins are grouped into one bubble per prefecture. */
export const PREF_VIEW_MAX_ZOOM = 8;
/** From this zoom, city names and city borders appear (prefecture names fade out). */
export const CITY_LABEL_ZOOM = 9;

export const SEA = '#a8d0e6';
export const LAND = '#f2efe9';
export const MASK = '#d9d7d2';

/** Line width in px that equals `meters` on the ground (around latitude 35°). */
function metersWidth(meters: number, maxZoom: number): ExpressionSpecification {
  const px = (z: number) => (meters * 2 ** z) / 64110;
  return ['interpolate', ['exponential', 2], ['zoom'], 3, px(3), maxZoom, px(maxZoom)];
}

const ENGLISH_NAME: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name_int'],
  ['get', 'name'],
];

async function loadBaseStyle(): Promise<StyleSpecification | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(BASEMAP_STYLE_URL, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    return (await res.json()) as StyleSpecification;
  } catch {
    return null;
  }
}

/**
 * Builds the map style:
 *   sea background -> Japan land (our own data, works offline) -> basemap layers (roads, names…)
 *   -> mask over other countries -> overview colors -> pins
 */
function composeStyle(base: StyleSpecification | null, geo: GeoData): StyleSpecification {
  const baseLayers: LayerSpecification[] = (base?.layers ?? []).filter((l) => {
    if (l.type === 'background') return false;
    const src = (l as { 'source-layer'?: string })['source-layer'];
    if (src === 'boundary') return false; // our own prefecture/city borders replace these
    if (src === 'place' && /city|town|village|state|country|capital|continent/.test(l.id)) return false; // our own names replace these
    return true;
  });
  for (const l of baseLayers) {
    if (l.type === 'symbol' && l.layout && 'text-field' in l.layout) {
      const tf = JSON.stringify(l.layout['text-field']);
      if (tf.includes('name')) (l.layout as Record<string, unknown>)['text-field'] = ENGLISH_NAME;
    }
  }
  return {
    version: 8,
    name: 'Japan Travel Map',
    ...(base?.glyphs ? { glyphs: base.glyphs } : {}),
    ...(base?.sprite ? { sprite: base.sprite } : {}),
    sources: {
      ...(base?.sources ?? {}),
      'jp-land': { type: 'geojson', data: geo.prefectures as unknown as FeatureCollection },
      mask: { type: 'geojson', data: geo.mask },
      'ov-pref': { type: 'geojson', data: geo.prefectures as unknown as FeatureCollection },
      'ov-muni': { type: 'geojson', data: geo.municipalities as unknown as FeatureCollection },
      'pref-pts': { type: 'geojson', data: labelsFC(geo.prefLabels, 'lp') },
      'muni-pts': { type: 'geojson', data: labelsFC(geo.muniLabels, 'lm') },
      'pref-counts': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterRadius: 36,
        clusterMaxZoom: PREF_VIEW_MAX_ZOOM - 1,
        clusterProperties: { count: ['+', ['get', 'count']], v: ['max', ['get', 'v']] },
      },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      graph: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      droutes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'droute-photos': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'sel-pts': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      places: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterRadius: 38,
        clusterMaxZoom: 13,
      },
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': SEA } },
      { id: 'jp-land-fill', type: 'fill', source: 'jp-land', paint: { 'fill-color': LAND } },
      {
        id: 'jp-land-edge',
        type: 'line',
        source: 'jp-land',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': LAND, 'line-width': metersWidth(350, 16) },
      },
      ...baseLayers,
      { id: 'mask-fill', type: 'fill', source: 'mask', paint: { 'fill-color': MASK } },
      {
        id: 'mask-edge',
        type: 'line',
        source: 'mask',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': MASK, 'line-width': metersWidth(1500, 13) },
      },
      {
        id: 'tint',
        type: 'fill',
        source: 'ov-pref',
        paint: { 'fill-color': '#ef4444', 'fill-opacity': 0 },
      },
      {
        id: 'muni-border',
        type: 'line',
        source: 'ov-muni',
        minzoom: CITY_LABEL_ZOOM - 0.5,
        paint: {
          'line-color': '#a8a29e',
          'line-width': 0.7,
          'line-dasharray': [3, 2],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], CITY_LABEL_ZOOM - 0.5, 0, CITY_LABEL_ZOOM, 0.7],
        },
      },
      {
        id: 'pref-border',
        type: 'line',
        source: 'ov-pref',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': '#9c938b',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.5, 8, 1.2, 12, 2],
          'line-opacity': 0.8,
        },
      },
      {
        id: 'ov-pref-fill',
        type: 'fill',
        source: 'ov-pref',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#e5e7eb', 'fill-opacity': 0.85 },
      },
      {
        id: 'ov-pref-line',
        type: 'line',
        source: 'ov-pref',
        layout: { visibility: 'none' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 9, 2] },
      },
      {
        id: 'ov-muni-fill',
        type: 'fill',
        source: 'ov-muni',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#e5e7eb', 'fill-opacity': 0.85 },
      },
      {
        id: 'ov-muni-line',
        type: 'line',
        source: 'ov-muni',
        layout: { visibility: 'none' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.15, 9, 1] },
      },
      {
        id: 'ov-pref-outline',
        type: 'line',
        source: 'ov-pref',
        layout: { visibility: 'none' },
        paint: { 'line-color': '#6b7280', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.5, 9, 1.5] },
      },
      {
        id: 'ov-selected',
        type: 'line',
        source: 'ov-muni',
        filter: ['==', ['get', 'c'], ''],
        paint: { 'line-color': '#111827', 'line-width': 2.5 },
      },
      {
        id: 'ov-selected-pref',
        type: 'line',
        source: 'ov-pref',
        filter: ['==', ['get', 'p'], ''],
        paint: { 'line-color': '#111827', 'line-width': 2.5 },
      },
      {
        id: 'muni-names',
        type: 'symbol',
        source: 'muni-pts',
        minzoom: CITY_LABEL_ZOOM - 0.3,
        layout: { 'icon-image': ['get', 'img'], 'icon-padding': 10 },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], CITY_LABEL_ZOOM - 0.3, 0, CITY_LABEL_ZOOM + 0.2, 1] },
      },
      {
        id: 'pref-names',
        type: 'symbol',
        source: 'pref-pts',
        minzoom: 3.5,
        maxzoom: CITY_LABEL_ZOOM + 0.5,
        filter: ['!=', ['get', 'has'], true],
        layout: {
          'icon-image': ['get', 'img'],
          'icon-padding': 2,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4.5, 0.85, 8, 1.15],
        },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], CITY_LABEL_ZOOM, 1, CITY_LABEL_ZOOM + 0.5, 0] },
      },
      {
        // prefectures with places: name just under the count bubble (placed before other names, so it wins)
        id: 'pref-names-has',
        type: 'symbol',
        source: 'pref-pts',
        minzoom: 3.5,
        maxzoom: CITY_LABEL_ZOOM + 0.5,
        filter: ['==', ['get', 'has'], true],
        layout: {
          'icon-image': ['get', 'img'],
          'icon-padding': 1,
          'icon-anchor': ['step', ['zoom'], 'top', PREF_VIEW_MAX_ZOOM, 'center'],
          'icon-offset': ['step', ['zoom'], ['literal', [0, 21]], PREF_VIEW_MAX_ZOOM, ['literal', [0, 0]]],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4.5, 0.85, 8, 1.15],
        },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], CITY_LABEL_ZOOM, 1, CITY_LABEL_ZOOM + 0.5, 0] },
      },
      {
        id: 'pref-bubbles',
        type: 'symbol',
        source: 'pref-counts',
        maxzoom: PREF_VIEW_MAX_ZOOM,
        layout: {
          'icon-image': ['concat', 'pb|', ['to-string', ['get', 'count']], '|', ['to-string', ['get', 'v']]],
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
        },
      },
      {
        id: 'route-line',
        type: 'line',
        source: 'route',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2.5, 12, 5],
          'line-opacity': 0.85,
          'line-dasharray': ['case', ['get', 'dashed'], ['literal', [1.5, 1.2]], ['literal', [1, 0]]],
        },
      },
      // ---- Trip Graph: straight lines in the trip's colour
      {
        id: 'graph-lines',
        type: 'line',
        source: 'graph',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 12, 4.5], 'line-opacity': 0.9 },
      },
      // ---- Daily routes: train = white casing + line colour, walk = dotted, indoor = thin dashed
      {
        id: 'droute-casing',
        type: 'line',
        source: 'droutes',
        filter: ['==', ['get', 'mode'], 'train'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 11] },
      },
      {
        id: 'droute-train',
        type: 'line',
        source: 'droutes',
        filter: ['==', ['get', 'mode'], 'train'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 16, 7] },
      },
      {
        id: 'droute-walk',
        type: 'line',
        source: 'droutes',
        filter: ['==', ['get', 'mode'], 'walk'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 16, 6], 'line-dasharray': [0.1, 1.8] },
      },
      {
        id: 'droute-indoor',
        type: 'line',
        source: 'droutes',
        filter: ['==', ['get', 'mode'], 'indoor'],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 16, 3], 'line-dasharray': [3, 2] },
      },
      {
        id: 'clusters',
        type: 'symbol',
        source: 'places',
        minzoom: PREF_VIEW_MAX_ZOOM,
        filter: ['has', 'point_count'],
        layout: {
          'icon-image': ['concat', 'cluster-', ['get', 'point_count_abbreviated']],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
      {
        id: 'pins',
        type: 'symbol',
        source: 'places',
        minzoom: PREF_VIEW_MAX_ZOOM,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'sort'],
        },
        paint: { 'icon-opacity': ['case', ['boolean', ['get', 'dim'], false], 0.35, 1] },
      },
      {
        // "Add from map": a thick ring around the head of every selected pin
        id: 'sel-ring',
        type: 'circle',
        source: 'sel-pts',
        paint: {
          'circle-radius': 19,
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-width': 4,
          'circle-stroke-color': ['get', 'color'],
          'circle-translate': [0, -31],
        },
      },
      {
        id: 'sel-badge',
        type: 'symbol',
        source: 'sel-pts',
        layout: {
          'icon-image': ['concat', 'stop|', ['to-string', ['get', 'n']], '|', ['get', 'color']],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-offset': [16, -46],
        },
      },
      {
        id: 'route-stops',
        type: 'symbol',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'icon-image': ['concat', 'stop|', ['to-string', ['get', 'n']], '|', ['get', 'color']],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-offset': [14, -14],
        },
      },
      // ---- Trip Graph nodes (pie slices per trip) and their names
      {
        id: 'graph-nodes',
        type: 'symbol',
        source: 'graph',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'icon-image': ['get', 'img'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'sort'],
        },
      },
      {
        id: 'graph-labels',
        type: 'symbol',
        source: 'graph',
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'label']],
        layout: {
          'icon-image': ['concat', 'lm|', ['get', 'label']],
          'icon-anchor': 'top',
          'icon-offset': ['literal', [0, 12]],
          'icon-padding': 2,
          'symbol-sort-key': ['get', 'sort'],
        },
      },
      // ---- Daily routes: station dots and names, then the photo pins
      {
        id: 'droute-stations',
        type: 'circle',
        source: 'droutes',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['case', ['get', 'end'], 6, 4.5],
          'circle-color': '#ffffff',
          'circle-stroke-width': 3,
          'circle-stroke-color': ['get', 'color'],
        },
      },
      {
        id: 'droute-labels',
        type: 'symbol',
        source: 'droutes',
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'label']],
        layout: {
          'icon-image': ['concat', 'lm|', ['get', 'label']],
          'icon-anchor': 'left',
          'icon-offset': ['literal', [10, 0]],
          'icon-padding': 2,
        },
      },
      {
        id: 'droute-photos',
        type: 'symbol',
        source: 'droute-photos',
        layout: {
          'icon-image': ['get', 'img'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
    ],
  };
}

export async function createMap(container: HTMLElement, geo: GeoData): Promise<MLMap> {
  const base = await loadBaseStyle();
  const [w, s, e, n] = JAPAN_BOUNDS;
  const map = new MapLibreMap({
    container,
    style: composeStyle(base, geo),
    bounds: [
      [123, 24],
      [146, 45.6],
    ],
    fitBoundsOptions: { padding: { top: 120, bottom: 90, left: 10, right: 60 } },
    maxBounds: [
      [w - 6, s - 3],
      [e + 6, n + 3],
    ],
    minZoom: 3,
    maxZoom: 19,
    attributionControl: false,
    dragRotate: true,
    pitchWithRotate: false,
    localIdeographFontFamily: '"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif',
  });
  map.addControl(
    new AttributionControl({
      compact: true,
      customAttribution: [
        '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a>',
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
        'Boundaries: 「国土数値情報（行政区域データ）」(MLIT), processed',
      ],
    }),
    'bottom-left',
  );
  // start with the attribution collapsed to the small (i) button
  map.once('idle', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.touchZoomRotate.disableRotation();
  installImageFactory(map);
  await new Promise<void>((resolve) => map.once('load', () => resolve()));
  return map;
}

/** Show all of Japan. `bottom` = space covered by a panel at the bottom of the screen (phone). */
export function fitJapan(map: MLMap, bottom = 90) {
  const desktop = window.innerWidth >= 900;
  map.fitBounds(
    [
      [122.5, 24],
      [146, 45.6],
    ],
    {
      padding: desktop ? { top: 80, bottom: 40, left: 40, right: 480 } : { top: 120, bottom, left: 10, right: 60 },
      bearing: 0,
      duration: 900,
    },
  );
}

export function placesToGeoJSON(places: Place[], visible: (p: Place) => boolean): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: places.map((p) => ({
      type: 'Feature',
      id: undefined,
      properties: {
        id: p.id,
        icon: pinImageId(p.status, pinIcon(p.tags)),
        sort: p.status === 'visited' ? 2 : 1,
        dim: !visible(p),
      },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    })),
  };
}

type RouteLine = { points: { lat: number; lng: number }[]; color: string; dashed: boolean };

/**
 * Draws (or clears) routes: a line through the stops plus a numbered marker at each stop. Several routes
 * at once (one per highlighted trip, plus an open day plan).
 *
 * @returns true when something is drawn (count bubbles and pin groups then step aside).
 */
export function setRoutes(map: MLMap, routes: RouteLine[]): boolean {
  const features: GeoJSON.Feature[] = [];
  for (const route of routes) {
    if (!route.points.length) continue;
    const coords = route.points.map((p) => [p.lng, p.lat]);
    if (coords.length > 1) {
      features.push({ type: 'Feature', properties: { color: route.color, dashed: route.dashed }, geometry: { type: 'LineString', coordinates: coords } });
    }
    route.points.forEach((p, i) =>
      features.push({ type: 'Feature', properties: { n: i + 1, color: route.color }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }),
    );
  }
  (map.getSource('route') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  return features.length > 0;
}

/**
 * Pins, pin groups and count bubbles are only shown in Pins mode (and in Visited Japan when the setting
 * says so). While numbered routes are shown, bubbles and groups step aside so the numbers are easy to read.
 */
export function setPinLayers(map: MLMap, pins: boolean, groups: boolean) {
  const vis = (on: boolean) => (on ? 'visible' : 'none');
  for (const id of ['pins', 'sel-ring', 'sel-badge']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis(pins));
  for (const id of ['pref-bubbles', 'clusters']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis(pins && groups));
}

/** Selected pins in "Add from map", numbered in tap order. */
export function setSelection(map: MLMap, points: { lat: number; lng: number }[], color: string) {
  (map.getSource('sel-pts') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: points.map((p, i) => ({ type: 'Feature', properties: { n: i + 1, color }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })),
  });
}

/** One drawn graph: nodes as pie images, lines in trip colours. */
export interface GraphDraw {
  nodes: { lat: number; lng: number; colors: string[]; size: number; ring: boolean; label?: string; key: string }[];
  lines: { a: { lat: number; lng: number }; b: { lat: number; lng: number }; color: string }[];
}

export function setGraph(map: MLMap, g: GraphDraw | null) {
  const features: GeoJSON.Feature[] = [];
  for (const l of g?.lines ?? []) {
    features.push({ type: 'Feature', properties: { color: l.color }, geometry: { type: 'LineString', coordinates: [[l.a.lng, l.a.lat], [l.b.lng, l.b.lat]] } });
  }
  for (const n of g?.nodes ?? []) {
    features.push({
      type: 'Feature',
      properties: { img: `gn|${n.colors.join(',')}|${n.size}|${n.ring ? 1 : 0}`, sort: -n.size, key: n.key, ...(n.label ? { label: n.label } : {}) },
      geometry: { type: 'Point', coordinates: [n.lng, n.lat] },
    });
  }
  (map.getSource('graph') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
}

/** One daily route as it is drawn on the map. */
export interface DrawnRoute {
  id: string;
  color: string;
  parts: { mode: 'walk' | 'train' | 'indoor'; points: { lat: number; lng: number }[]; color?: string; label?: string; stations?: { name: string; lat: number; lng: number }[] }[];
}

export function setDailyRoutes(map: MLMap, routes: DrawnRoute[], photos: { id: string; lat: number; lng: number }[]) {
  const features: GeoJSON.Feature[] = [];
  for (const r of routes) {
    for (const part of r.parts) {
      if (part.points.length < 2) continue;
      const color = part.mode === 'train' ? part.color || r.color : r.color;
      features.push({
        type: 'Feature',
        properties: { mode: part.mode, color, route: r.id },
        geometry: { type: 'LineString', coordinates: part.points.map((p) => [p.lng, p.lat]) },
      });
      // train: a dot (and name) at every station; indoor: a label such as "36F" at the end
      for (const s of part.stations ?? []) {
        features.push({ type: 'Feature', properties: { color, end: false, route: r.id, ...(s.name ? { label: s.name } : {}) }, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } });
      }
      if (part.mode !== 'train' && part.label) {
        const end = part.points[part.points.length - 1];
        features.push({ type: 'Feature', properties: { color, end: false, route: r.id, label: part.label }, geometry: { type: 'Point', coordinates: [end.lng, end.lat] } });
      }
    }
    // start and end of the whole route
    const first = r.parts[0]?.points[0];
    const lastPart = r.parts[r.parts.length - 1];
    const last = lastPart?.points[lastPart.points.length - 1];
    for (const p of [first, last]) {
      if (p) features.push({ type: 'Feature', properties: { color: r.color, end: true, route: r.id }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
    }
  }
  (map.getSource('droutes') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  (map.getSource('droute-photos') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: photos.map((p) => ({ type: 'Feature', properties: { id: p.id, img: `rp|${p.id}` }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })),
  });
}

/**
 * Rail lines in the map tiles that are loaded right now (OpenMapTiles `transportation`, class rail/transit),
 * as plain point lists. Only what is on screen (plus a margin) is loaded, so fit the map to the trip first.
 */
export function loadedRailLines(map: MLMap): { lat: number; lng: number }[][] {
  const srcId = Object.entries(map.getStyle().sources).find(([, s]) => s.type === 'vector')?.[0];
  if (!srcId) return [];
  // (a filter passed to querySourceFeatures was ignored here, so roads came along: filter by hand)
  const feats = map.querySourceFeatures(srcId, { sourceLayer: 'transportation' }).filter((f) => f.properties.class === 'rail' || f.properties.class === 'transit');
  const out: { lat: number; lng: number }[][] = [];
  for (const f of feats) {
    const g = f.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of lines) out.push(l.map(([lng, lat]) => ({ lat, lng })));
  }
  return out;
}

/** Zooms the map to show every point (with room for the panel on PC or phone). */
export function fitPoints(map: MLMap, points: { lat: number; lng: number }[]) {
  if (!points.length) return;
  const lngs = points.map((p) => p.lng), lats = points.map((p) => p.lat);
  const desktop = window.innerWidth >= 900;
  map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
    padding: desktop ? { top: 90, bottom: 60, left: 60, right: 500 } : { top: 110, bottom: Math.round(window.innerHeight * 0.5), left: 40, right: 60 },
    maxZoom: 15,
    duration: 800,
  });
}

export function setPlaces(map: MLMap, data: FeatureCollection<Point>) {
  (map.getSource('places') as GeoJSONSource | undefined)?.setData(data);
}

function labelsFC(pts: { code: string; en: string; lng: number; lat: number }[], kind: 'lp' | 'lm', has?: Set<string>): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: pts.map((p) => ({
      type: 'Feature',
      properties: { code: p.code, img: `${kind}|${p.en}`, has: has?.has(p.code) ?? false },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    })),
  };
}

/** One count bubble per prefecture for the places currently shown (respects the visited/want filter). */
export function setPrefCounts(map: MLMap, geo: GeoData, places: Place[], visible: (p: Place) => boolean) {
  const counts = new Map<string, { n: number; v: number }>();
  for (const p of places) {
    if (!visible(p)) continue;
    const c = counts.get(p.prefCode) ?? { n: 0, v: 0 };
    c.n++;
    if (p.status === 'visited') c.v = 1;
    counts.set(p.prefCode, c);
  }
  const features = geo.prefLabels
    .filter((l) => counts.has(l.code))
    .map((l) => ({
      type: 'Feature' as const,
      properties: { p: l.code, count: counts.get(l.code)!.n, v: counts.get(l.code)!.v },
      geometry: { type: 'Point' as const, coordinates: [l.lng, l.lat] },
    }));
  (map.getSource('pref-counts') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  (map.getSource('pref-pts') as GeoJSONSource | undefined)?.setData(labelsFC(geo.prefLabels, 'lp', new Set(counts.keys())));
}

/** Light wash over prefectures with a visited place (pin view only). */
export function setTint(map: MLMap, on: boolean, visitedPrefs: Iterable<string>) {
  const codes = [...visitedPrefs];
  const m = (a: number) => ['match', ['get', 'p'], codes, a, 0];
  map.setPaintProperty(
    'tint',
    'fill-opacity',
    on && codes.length ? (['interpolate', ['linear'], ['zoom'], 5, m(0.16), 9, m(0.07), 12, m(0.04)] as unknown as ExpressionSpecification) : 0,
  );
}

/** Colors for the overview map. */
export const OV = {
  none: '#e5e7eb',
  want: '#bfdbfe',
  red: ['#fca5a5', '#f87171', '#dc2626', '#991b1b'],
};
export function redFor(count: number) {
  return count >= 10 ? OV.red[3] : count >= 4 ? OV.red[2] : count >= 2 ? OV.red[1] : OV.red[0];
}

function colorExpr(key: string, visited: Map<string, number>, want: Set<string>): ExpressionSpecification | string {
  const pairs: string[] = [];
  for (const [code, n] of visited) pairs.push(code, redFor(n));
  for (const code of want) if (!visited.has(code)) pairs.push(code, OV.want);
  if (!pairs.length) return OV.none;
  return ['match', ['get', key], ...pairs, OV.none] as unknown as ExpressionSpecification;
}

export function setOverview(
  map: MLMap,
  mode: string,
  level: 'pref' | 'muni',
  stats: { prefVisited: Map<string, number>; muniVisited: Map<string, number>; prefWant: Set<string>; muniWant: Set<string> },
) {
  const show = (id: string, on: boolean) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  const ov = mode === 'overview';
  show('ov-pref-fill', ov && level === 'pref');
  show('ov-pref-line', ov && level === 'pref');
  show('ov-muni-fill', ov && level === 'muni');
  show('ov-muni-line', ov && level === 'muni');
  show('ov-pref-outline', ov && level === 'muni');
  map.setPaintProperty('ov-pref-fill', 'fill-color', colorExpr('p', stats.prefVisited, stats.prefWant));
  map.setPaintProperty('ov-muni-fill', 'fill-color', colorExpr('c', stats.muniVisited, stats.muniWant));
}

export function setSelectedArea(map: MLMap, area: { level: 'pref' | 'muni'; code: string } | null) {
  map.setFilter('ov-selected', ['==', ['get', 'c'], area?.level === 'muni' ? area.code : '']);
  map.setFilter('ov-selected-pref', ['==', ['get', 'p'], area?.level === 'pref' ? area.code : '']);
}

/** Zoom the map to a prefecture or municipality (keeping the bottom panel in mind on phones). */
export function fitArea(map: MLMap, geo: GeoData, level: 'pref' | 'muni', code: string, noPanel = false) {
  const feats =
    level === 'pref'
      ? geo.prefectures.features.filter((f) => f.properties.p === code)
      : geo.municipalities.features.filter((f) => f.properties.c === code);
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const f of feats) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys)
      for (const [x, y] of poly[0]) {
        w = Math.min(w, x);
        e = Math.max(e, x);
        s = Math.min(s, y);
        n = Math.max(n, y);
      }
  }
  if (!isFinite(w)) return;
  const desktop = window.innerWidth >= 900;
  const padding = desktop
    ? { top: 80, bottom: 60, left: 60, right: 480 }
    : { top: noPanel ? 130 : 90, bottom: noPanel ? 110 : Math.round(window.innerHeight * 0.48), left: 30, right: noPanel ? 70 : 30 };
  const cam = map.cameraForBounds(
    [
      [w, s],
      [e, n],
    ],
    { padding, maxZoom: 13 },
  );
  if (!cam) return;
  // from the pin view, always land at a zoom where the individual pins are shown
  const zoom = noPanel ? Math.max(cam.zoom ?? 0, PREF_VIEW_MAX_ZOOM + 0.1) : cam.zoom;
  map.flyTo({ ...cam, zoom, bearing: 0, duration: 900 });
}
