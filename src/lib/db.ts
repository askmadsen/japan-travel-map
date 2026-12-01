import Dexie, { type EntityTable } from 'dexie';

export type PlaceStatus = 'visited' | 'want';

export interface Place {
  id: string;
  title: string;
  lat: number;
  lng: number;
  status: PlaceStatus;
  notes: string;
  tags: string[];
  link: string;
  coverPhotoId: string | null;
  prefCode: string;
  muniCode: string;
  createdAt: number;
  updatedAt: number;
}

export interface Visit {
  id: string;
  placeId: string;
  date: string; // YYYY-MM-DD
  note: string;
  updatedAt: number;
}

export interface Photo {
  id: string;
  placeId: string;
  visitId: string;
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  takenAt: string | null; // ISO date
  caption: string;
  sortOrder: number;
  updatedAt: number;
}

/** Remembers deletions so export/import can apply them on the other device. */
export interface Deletion {
  id: string;
  kind: 'place' | 'visit' | 'photo' | 'trip' | 'list' | 'plan' | 'route' | 'routePhoto';
  deletedAt: number;
}

/** One piece of a daily route: a walk, a train ride or a hand-drawn indoor part. */
export interface RoutePart {
  mode: 'walk' | 'train' | 'indoor';
  /** the path as an encoded polyline (precision 6) */
  line: string;
  /** e.g. the train line's name, or "36F" for an indoor part */
  label?: string;
  /** the train line's own colour */
  color?: string;
  /** station dots with names (train parts) */
  stations?: { name: string; lat: number; lng: number }[];
}

/** A daily route (e.g. host family → school), drawn once and kept only as lines. Linked to a trip, no date. */
export interface DailyRoute {
  id: string;
  name: string;
  color: string;
  notes: string;
  tripId: string | null;
  parts: RoutePart[];
  updatedAt: number;
}

/** A photo on a daily route. Not a place and not a visit: it is only seen on its route. */
export interface RoutePhoto {
  id: string;
  routeId: string;
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  takenAt: string | null;
  caption: string;
  lat: number;
  lng: number;
  /** metres from the start of the route, where the photo sits on the line */
  distanceAlongM: number;
  updatedAt: number;
}

export interface OfflineRegion {
  id: string;
  name: string;
  bbox: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  bytes: number;
  tileTemplate: string;
  createdAt: number;
}

export interface Setting {
  key: string;
  value: unknown;
}

/** A trip groups every visit between two dates ("Spring 2024"). Membership is by date, so nothing is stored on visits. */
export interface Trip {
  id: string;
  name: string;
  color: string; // route colour on the map
  from: string; // YYYY-MM-DD, inclusive
  to: string; // YYYY-MM-DD, inclusive
  updatedAt: number;
}

/** A user list across places ("Ramen to try"); the order of placeIds is the ranking. */
export interface PlaceList {
  id: string;
  name: string;
  emoji: string;
  placeIds: string[];
  updatedAt: number;
}

/** A day plan: places to visit on one day, in route order. */
export interface DayPlan {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD or ''
  placeIds: string[];
  updatedAt: number;
}

export const db = new Dexie('japan-travel-map') as Dexie & {
  places: EntityTable<Place, 'id'>;
  visits: EntityTable<Visit, 'id'>;
  photos: EntityTable<Photo, 'id'>;
  deletions: EntityTable<Deletion, 'id'>;
  regions: EntityTable<OfflineRegion, 'id'>;
  settings: EntityTable<Setting, 'key'>;
  trips: EntityTable<Trip, 'id'>;
  lists: EntityTable<PlaceList, 'id'>;
  plans: EntityTable<DayPlan, 'id'>;
  routes: EntityTable<DailyRoute, 'id'>;
  routePhotos: EntityTable<RoutePhoto, 'id'>;
};

db.version(1).stores({
  places: 'id, status, prefCode, muniCode, updatedAt',
  visits: 'id, placeId, date, updatedAt',
  photos: 'id, placeId, visitId, updatedAt',
  deletions: 'id, deletedAt',
  regions: 'id',
  settings: 'key',
});
// version 2: trips, lists and day plans (older data is kept as it is)
db.version(2).stores({
  trips: 'id, from',
  lists: 'id',
  plans: 'id, date',
});
// version 3: daily routes and their photos (only adds tables)
db.version(3).stores({
  routes: 'id, tripId',
  routePhotos: 'id, routeId, updatedAt',
});

export const uid = () => crypto.randomUUID();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value });
}

export async function deletePlace(id: string) {
  const now = Date.now();
  await db.transaction('rw', db.places, db.visits, db.photos, db.deletions, async () => {
    const visits = await db.visits.where('placeId').equals(id).toArray();
    const photos = await db.photos.where('placeId').equals(id).primaryKeys();
    await db.deletions.bulkPut([
      { id, kind: 'place', deletedAt: now },
      ...visits.map((v) => ({ id: v.id, kind: 'visit' as const, deletedAt: now })),
      ...photos.map((p) => ({ id: p, kind: 'photo' as const, deletedAt: now })),
    ]);
    await db.photos.where('placeId').equals(id).delete();
    await db.visits.where('placeId').equals(id).delete();
    await db.places.delete(id);
  });
}

export async function deleteVisit(id: string) {
  const now = Date.now();
  await db.transaction('rw', db.visits, db.photos, db.deletions, db.places, async () => {
    const visit = await db.visits.get(id);
    const photos = await db.photos.where('visitId').equals(id).primaryKeys();
    await db.deletions.bulkPut([
      { id, kind: 'visit', deletedAt: now },
      ...photos.map((p) => ({ id: p, kind: 'photo' as const, deletedAt: now })),
    ]);
    await db.photos.where('visitId').equals(id).delete();
    await db.visits.delete(id);
    if (visit) await clearCoverIfGone(visit.placeId);
  });
}

/** Deletes a trip, list or day plan and remembers the deletion for backups. */
export async function deleteOther(kind: 'trip' | 'list' | 'plan', id: string) {
  const table = kind === 'trip' ? db.trips : kind === 'list' ? db.lists : db.plans;
  await db.transaction('rw', table, db.deletions, async () => {
    await db.deletions.put({ id, kind, deletedAt: Date.now() });
    await table.delete(id);
  });
}

/** Deletes a daily route with its photos, and remembers the deletions for backups. */
export async function deleteRoute(id: string) {
  const now = Date.now();
  await db.transaction('rw', db.routes, db.routePhotos, db.deletions, async () => {
    const photos = await db.routePhotos.where('routeId').equals(id).primaryKeys();
    await db.deletions.bulkPut([
      { id, kind: 'route', deletedAt: now },
      ...photos.map((p) => ({ id: p, kind: 'routePhoto' as const, deletedAt: now })),
    ]);
    await db.routePhotos.where('routeId').equals(id).delete();
    await db.routes.delete(id);
  });
}

export async function deleteRoutePhoto(id: string) {
  await db.transaction('rw', db.routePhotos, db.deletions, async () => {
    await db.deletions.put({ id, kind: 'routePhoto', deletedAt: Date.now() });
    await db.routePhotos.delete(id);
  });
}

export async function deletePhoto(id: string) {
  const photo = await db.photos.get(id);
  await db.transaction('rw', db.photos, db.deletions, db.places, async () => {
    await db.deletions.put({ id, kind: 'photo', deletedAt: Date.now() });
    await db.photos.delete(id);
    if (photo) await clearCoverIfGone(photo.placeId);
  });
}

async function clearCoverIfGone(placeId: string) {
  const place = await db.places.get(placeId);
  if (place?.coverPhotoId && !(await db.photos.get(place.coverPhotoId))) {
    await db.places.update(placeId, { coverPhotoId: null, updatedAt: Date.now() });
  }
}
