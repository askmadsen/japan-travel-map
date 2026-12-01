import exifr from 'exifr';
import type { LatLng } from './coords';
import type { Photo, Place, Trip, Visit } from './db';

/** Great-circle distance between two points in kilometres. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "850 m" or "12.4 km". */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 100) * 10} m`;
  return km < 100 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Asks the device for its position once. */
export function currentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this device.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Could not get your location. Check that location is allowed for this app.')),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

/** Position stored in a photo (EXIF GPS), if any. */
export async function readPhotoGps(file: File): Promise<LatLng | null> {
  try {
    const g = await exifr.gps(file);
    if (g && Number.isFinite(g.latitude) && Number.isFinite(g.longitude)) return { lat: g.latitude, lng: g.longitude };
  } catch {
    /* no GPS */
  }
  return null;
}

/**
 * Why a photo has no location: `stripped` = the file still has camera data (date, camera model) but no GPS,
 * which is what Android's photo picker and iOS's default picker do to protect privacy; `none` = no camera
 * data at all (a screenshot, a messenger copy, a downloaded or edited picture).
 */
export async function whyNoGps(files: File[]): Promise<'stripped' | 'none'> {
  for (const f of files) {
    try {
      const d = await exifr.parse(f, ['DateTimeOriginal', 'Make', 'Model']);
      if (d && (d.DateTimeOriginal || d.Make || d.Model)) return 'stripped';
    } catch {
      /* unreadable: counts as no data */
    }
  }
  return 'none';
}

/** The saved place closest to ``pt`` within ``maxKm``. */
export function nearestPlace(places: Place[], pt: LatLng, maxKm: number): { place: Place; km: number } | null {
  let best: { place: Place; km: number } | null = null;
  for (const p of places) {
    const km = distanceKm(pt, p);
    if (km <= maxKm && (!best || km < best.km)) best = { place: p, km };
  }
  return best;
}

/**
 * Orders stops into a short route: nearest neighbour from the first stop, then 2-opt improvement.
 * Good enough for a day's sightseeing (a handful of stops); no routing server needed.
 */
export function orderRoute<T extends LatLng>(stops: T[], start?: LatLng): T[] {
  if (stops.length < 3) return [...stops];
  const rest = [...stops];
  let cur: LatLng = start ?? rest[0];
  const out: T[] = [];
  while (rest.length) {
    let bi = 0;
    for (let i = 1; i < rest.length; i++) if (distanceKm(cur, rest[i]) < distanceKm(cur, rest[bi])) bi = i;
    cur = rest.splice(bi, 1)[0];
    out.push(cur as T);
  }
  const len = (r: T[]) => r.reduce((s, p, i) => (i ? s + distanceKm(r[i - 1], p) : s), 0);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < out.length - 1; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const next = [...out.slice(0, i), ...out.slice(i, j + 1).reverse(), ...out.slice(j + 1)];
        if (len(next) + 1e-9 < len(out)) {
          out.splice(0, out.length, ...next);
          improved = true;
        }
      }
    }
  }
  return out;
}

/** Total length of a route through the stops, in kilometres (straight lines). */
export function routeLengthKm(stops: LatLng[]): number {
  return stops.reduce((s, p, i) => (i ? s + distanceKm(stops[i - 1], p) : s), 0);
}

/** Google Maps directions link through the stops (Google allows up to 9 waypoints in a link). */
export function directionsUrl(stops: LatLng[], mode: 'walking' | 'transit' | 'driving' = 'transit'): string {
  const ll = (p: LatLng) => `${p.lat},${p.lng}`;
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('origin', ll(stops[0]));
  u.searchParams.set('destination', ll(stops[stops.length - 1]));
  const mid = stops.slice(1, -1).slice(0, 9);
  if (mid.length) u.searchParams.set('waypoints', mid.map(ll).join('|'));
  u.searchParams.set('travelmode', mode);
  return u.toString();
}

/**
 * Photos in the order the slider shows them: oldest visit first; inside a visit in the order of the visit form
 * (new photos are put there in the order they were taken, and "Sort by time taken" restores that order after
 * moving photos by hand), then by the time taken. The cover photo, if given, goes first.
 */
export function orderPhotos<P extends Pick<Photo, 'id' | 'visitId' | 'takenAt' | 'sortOrder'>>(
  photos: P[],
  visits: Pick<Visit, 'id' | 'date'>[],
  coverId: string | null = null,
): P[] {
  const date = new Map(visits.map((v) => [v.id, v.date]));
  const day = (p: P) => date.get(p.visitId) ?? '';
  const list = [...photos].sort(
    (a, b) =>
      day(a).localeCompare(day(b)) ||
      a.sortOrder - b.sortOrder ||
      (a.takenAt ?? day(a)).localeCompare(b.takenAt ?? day(b)),
  );
  const i = coverId ? list.findIndex((p) => p.id === coverId) : -1;
  if (i > 0) list.unshift(...list.splice(i, 1));
  return list;
}

/** Visits inside a trip's dates, oldest first, with their places. */
export function tripVisits(trip: Trip, visits: Visit[], places: Place[]): { visit: Visit; place: Place }[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return visits
    .filter((v) => v.date >= trip.from && v.date <= trip.to && byId.has(v.placeId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((visit) => ({ visit, place: byId.get(visit.placeId)! }));
}

/** The trip a visit date falls in (first match). */
export function tripFor(date: string, trips: Trip[]): Trip | undefined {
  return trips.find((t) => date >= t.from && date <= t.to);
}

/** Number of days from ``from`` to ``to``, both included. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
}

/** Suggested trips: visits closer than ``gapDays`` days to each other form one group. */
export function suggestTrips(visits: Visit[], trips: Trip[], gapDays = 3): { from: string; to: string; count: number }[] {
  const free = [...new Set(visits.filter((v) => !tripFor(v.date, trips)).map((v) => v.date))].sort();
  const out: { from: string; to: string; count: number }[] = [];
  for (const d of free) {
    const last = out[out.length - 1];
    if (last && (Date.parse(d) - Date.parse(last.to)) / 86400000 <= gapDays) {
      last.to = d;
      last.count++;
    } else out.push({ from: d, to: d, count: 1 });
  }
  return out;
}

/**
 * Eight colourblind-safe trip colours: the Okabe–Ito set, with the yellow darkened and black softened to grey
 * so every colour shows on the light map.
 */
export const TRIP_COLORS = ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#CC79A7', '#56B4E9', '#B59A00', '#555555'];

/** The palette colour used by the fewest trips so far (ties: palette order), for a new trip. */
export function leastUsedColor(trips: Pick<Trip, 'color'>[]): string {
  const used = new Map(TRIP_COLORS.map((c) => [c.toLowerCase(), 0]));
  for (const t of trips) {
    const c = t.color.toLowerCase();
    if (used.has(c)) used.set(c, used.get(c)! + 1);
  }
  let best = TRIP_COLORS[0];
  for (const c of TRIP_COLORS) if (used.get(c.toLowerCase())! < used.get(best.toLowerCase())!) best = c;
  return best;
}

/** New sort orders for a visit's photos by the time they were taken (photos without a time keep their place at the end). */
export function sortByTaken<P extends Pick<Photo, 'id' | 'takenAt' | 'sortOrder'>>(photos: P[]): { id: string; sortOrder: number }[] {
  return [...photos]
    .sort((a, b) => (a.takenAt && b.takenAt ? a.takenAt.localeCompare(b.takenAt) : a.takenAt ? -1 : b.takenAt ? 1 : 0) || a.sortOrder - b.sortOrder)
    .map((p, i) => ({ id: p.id, sortOrder: i }));
}

/** Statistics for one calendar year (or all years when ``year`` is null). */
export interface YearStats {
  year: number | null;
  visits: number;
  places: number;
  prefectures: number;
  newPrefectures: string[];
  photos: number;
  topTags: [string, number][];
  extremes: { north?: Place; south?: Place; east?: Place; west?: Place };
  busiestMonth: string | null;
}

/** Works out the statistics shown in "Year in review". */
export function yearStats(year: number | null, places: Place[], visits: Visit[], photos: Pick<Photo, 'visitId'>[]): YearStats {
  const byId = new Map(places.map((p) => [p.id, p]));
  const inYear = (v: Visit) => year === null || v.date.startsWith(String(year));
  const vs = visits.filter((v) => inYear(v) && byId.has(v.placeId));
  const ps = [...new Set(vs.map((v) => v.placeId))].map((id) => byId.get(id)!);
  const prefs = new Set(ps.map((p) => p.prefCode));
  const firstSeen = prefFirstVisit(places, visits);
  const newPrefectures = [...firstSeen].filter(([, d]) => year !== null && d.startsWith(String(year))).map(([c]) => c);
  const ids = new Set(vs.map((v) => v.id));
  const tagCount = new Map<string, number>();
  for (const p of ps) for (const t of p.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const pick = (cmp: (a: Place, b: Place) => boolean) => ps.reduce<Place | undefined>((m, p) => (!m || cmp(p, m) ? p : m), undefined);
  const months = new Map<string, number>();
  for (const v of vs) months.set(v.date.slice(0, 7), (months.get(v.date.slice(0, 7)) ?? 0) + 1);
  const busiest = [...months].sort((a, b) => b[1] - a[1])[0];
  return {
    year,
    visits: vs.length,
    places: ps.length,
    prefectures: prefs.size,
    newPrefectures,
    photos: photos.filter((p) => ids.has(p.visitId)).length,
    topTags: [...tagCount].sort((a, b) => b[1] - a[1]).slice(0, 5),
    extremes: {
      north: pick((a, b) => a.lat > b.lat),
      south: pick((a, b) => a.lat < b.lat),
      east: pick((a, b) => a.lng > b.lng),
      west: pick((a, b) => a.lng < b.lng),
    },
    busiestMonth: busiest ? busiest[0] : null,
  };
}

/** Date of the first visit in each prefecture (only visited places count). */
export function prefFirstVisit(places: Place[], visits: Visit[]): Map<string, string> {
  const pref = new Map(places.filter((p) => p.status === 'visited').map((p) => [p.id, p.prefCode]));
  const first = new Map<string, string>();
  for (const v of visits) {
    const code = pref.get(v.placeId);
    if (code && v.date && (!first.has(code) || v.date < first.get(code)!)) first.set(code, v.date);
  }
  for (const p of places) if (p.status === 'visited' && !first.has(p.prefCode)) first.set(p.prefCode, '');
  return first;
}

/** The eight traditional regions, with their prefecture codes (JIS). */
export const REGIONS: { name: string; codes: string[] }[] = [
  { name: 'Hokkaido', codes: ['01'] },
  { name: 'Tohoku', codes: ['02', '03', '04', '05', '06', '07'] },
  { name: 'Kanto', codes: ['08', '09', '10', '11', '12', '13', '14'] },
  { name: 'Chubu', codes: ['15', '16', '17', '18', '19', '20', '21', '22', '23'] },
  { name: 'Kansai', codes: ['24', '25', '26', '27', '28', '29', '30'] },
  { name: 'Chugoku', codes: ['31', '32', '33', '34', '35'] },
  { name: 'Shikoku', codes: ['36', '37', '38', '39'] },
  { name: 'Kyushu & Okinawa', codes: ['40', '41', '42', '43', '44', '45', '46', '47'] },
];
