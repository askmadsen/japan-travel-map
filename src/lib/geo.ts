import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import pointToPolygonDistance from '@turf/point-to-polygon-distance';
import type { LatLng } from './coords';

export interface MuniProps {
  c: string; // municipality code
  p: string; // prefecture code
  ja: string;
  en: string;
}
export interface PrefProps {
  p: string;
  ja: string;
  en: string;
}
export type MuniFeature = Feature<Polygon | MultiPolygon, MuniProps>;
export type PrefFeature = Feature<Polygon | MultiPolygon, PrefProps>;

/** View is limited to this box: Japan incl. Okinawa, Ogasawara and remote islands. [w, s, e, n] */
export const JAPAN_BOUNDS: [number, number, number, number] = [121.5, 19.5, 155, 46.5];
/** Pins may be this far off the coast (harbors, piers, GPS drift). */
export const COAST_MARGIN_KM = 1;

export interface Area {
  muniCode: string;
  prefCode: string;
  muniName: string;
  muniNameJa: string;
  prefName: string;
}

export type LocationCheck =
  | { ok: true; area: Area; offshore: boolean }
  | { ok: false; reason: 'outside-bounds' | 'not-japan'; swapped?: LatLng };

export class GeoIndex {
  private items: { f: MuniFeature; bbox: [number, number, number, number] }[];
  readonly municipalities: FeatureCollection<Polygon | MultiPolygon, MuniProps>;
  readonly prefNames = new Map<string, string>();
  readonly muniByCode = new Map<string, MuniProps>();

  constructor(munis: FeatureCollection<Polygon | MultiPolygon, MuniProps>, prefs: FeatureCollection<Polygon | MultiPolygon, PrefProps>) {
    this.municipalities = munis;
    this.items = munis.features.map((f) => ({ f, bbox: bboxOf(f) }));
    for (const p of prefs.features) this.prefNames.set(p.properties.p, p.properties.en);
    for (const m of munis.features) this.muniByCode.set(m.properties.c, m.properties);
  }

  private area(m: MuniProps): Area {
    return { muniCode: m.c, prefCode: m.p, muniName: m.en, muniNameJa: m.ja, prefName: this.prefNames.get(m.p) ?? m.p };
  }

  /** Which municipality is this point in? Allows COAST_MARGIN_KM off the coast. */
  lookup(pt: LatLng): { area: Area; offshore: boolean } | null {
    const { lat, lng } = pt;
    const xy: [number, number] = [lng, lat];
    for (const { f, bbox } of this.items) {
      if (lng < bbox[0] || lng > bbox[2] || lat < bbox[1] || lat > bbox[3]) continue;
      if (booleanPointInPolygon(xy, f)) return { area: this.area(f.properties), offshore: false };
    }
    const dLat = COAST_MARGIN_KM / 111;
    const dLng = COAST_MARGIN_KM / (111 * Math.cos((lat * Math.PI) / 180));
    let best: { f: MuniFeature; d: number } | null = null;
    for (const { f, bbox } of this.items) {
      if (lng < bbox[0] - dLng || lng > bbox[2] + dLng || lat < bbox[1] - dLat || lat > bbox[3] + dLat) continue;
      const d = Math.abs(pointToPolygonDistance(xy, f, { units: 'kilometers' }));
      if (d <= COAST_MARGIN_KM && (!best || d < best.d)) best = { f, d };
    }
    return best ? { area: this.area(best.f.properties), offshore: true } : null;
  }

  /** Does this box [w, s, e, n] overlap the bounding box of any Japanese municipality? */
  touchesLand(b: [number, number, number, number]) {
    for (const { bbox } of this.items) {
      if (b[0] <= bbox[2] && b[2] >= bbox[0] && b[1] <= bbox[3] && b[3] >= bbox[1]) return true;
    }
    return false;
  }

  /** Full check used before creating or moving a pin. */
  check(pt: LatLng): LocationCheck {
    const hit = inBounds(pt) ? this.lookup(pt) : null;
    if (hit) return { ok: true, ...hit };
    const swapped = { lat: pt.lng, lng: pt.lat };
    const swappedOk = inBounds(swapped) && this.lookup(swapped) !== null;
    return {
      ok: false,
      reason: inBounds(pt) ? 'not-japan' : 'outside-bounds',
      swapped: swappedOk ? swapped : undefined,
    };
  }
}

export function inBounds(p: LatLng) {
  const [w, s, e, n] = JAPAN_BOUNDS;
  return p.lng >= w && p.lng <= e && p.lat >= s && p.lat <= n;
}

function bboxOf(f: Feature<Polygon | MultiPolygon>): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys)
    for (const [x, y] of poly[0]) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  return [w, s, e, n];
}

export interface LabelPoint {
  code: string;
  en: string;
  lng: number;
  lat: number;
}
export interface Labels {
  p: [string, string, number, number][];
  m: [string, string, number, number][];
}

export interface GeoData {
  index: GeoIndex;
  municipalities: FeatureCollection<Polygon | MultiPolygon, MuniProps>;
  prefectures: FeatureCollection<Polygon | MultiPolygon, PrefProps>;
  mask: FeatureCollection;
  /** where to put the name of each prefecture / municipality */
  prefLabels: LabelPoint[];
  muniLabels: LabelPoint[];
}

export function buildGeoData(muniTopo: Topology, prefTopo: Topology, mask: FeatureCollection, labels?: Labels): GeoData {
  const municipalities = feature(muniTopo, muniTopo.objects.m) as unknown as FeatureCollection<Polygon | MultiPolygon, MuniProps>;
  const prefectures = feature(prefTopo, prefTopo.objects.p) as unknown as FeatureCollection<Polygon | MultiPolygon, PrefProps>;
  const toPts = (rows: [string, string, number, number][] = []) => rows.map(([code, en, lng, lat]) => ({ code, en, lng, lat }));
  return {
    index: new GeoIndex(municipalities, prefectures),
    municipalities,
    prefectures,
    mask,
    prefLabels: toPts(labels?.p),
    muniLabels: toPts(labels?.m),
  };
}

let loading: Promise<GeoData> | null = null;
export function loadGeoData(): Promise<GeoData> {
  if (!loading) {
    const base = import.meta.env.BASE_URL;
    const get = (f: string) => fetch(`${base}data/${f}`).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${f}`);
      return r.json();
    });
    loading = Promise.all([get('municipalities.json'), get('prefectures.json'), get('mask.json'), get('labels.json')]).then(
      ([m, p, k, l]) => buildGeoData(m, p, k, l),
    );
  }
  return loading;
}
