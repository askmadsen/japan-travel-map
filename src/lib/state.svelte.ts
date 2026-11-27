import { liveQuery } from 'dexie';
import { db, getSetting, type DayPlan, type Place, type PlaceList, type Trip, type Visit } from './db';
import type { GeoData } from './geo';
import type { LatLng } from './coords';

export type Panel =
  | 'none' | 'search' | 'offline' | 'backup' | 'about' | 'add'
  | 'nearby' | 'trips' | 'timeline' | 'stats' | 'stamps' | 'lists' | 'plans' | 'guide';

/** A line drawn on the map through numbered stops (a trip or a day plan). */
export interface MapRoute {
  points: { lat: number; lng: number }[];
  color: string;
  dashed: boolean;
}
export type StatusFilter = 'all' | 'visited' | 'want';

export interface Draft {
  /** null = new place */
  placeId: string | null;
  point: LatLng | null;
}

class AppState {
  places = $state<Place[]>([]);
  visits = $state<Visit[]>([]);
  trips = $state<Trip[]>([]);
  lists = $state<PlaceList[]>([]);
  plans = $state<DayPlan[]>([]);
  /** only show places on this list (null = all) */
  listFilter = $state<string | null>(null);
  /** route shown on the map (trip or day plan) */
  route = $state<MapRoute | null>(null);
  /** photos picked in "Add from a photo", attached once the visit form opens */
  pendingFiles = $state<File[] | null>(null);
  geo = $state<GeoData | null>(null);
  /** true once places and visits have been read from the database */
  loaded = $state(false);

  selectedId = $state<string | null>(null);
  /** place form open (create or edit) */
  draft = $state<Draft | null>(null);
  /** visit form open */
  visitEdit = $state<{ placeId: string; visitId: string | null } | null>(null);
  /** waiting for the user to tap the map to add a place */
  pickingOnMap = $state(false);
  /** a point tapped on empty map (offers "Add a place here") */
  tapPoint = $state<LatLng | null>(null);

  panel = $state<Panel>('none');
  mode = $state<'map' | 'overview'>('map');
  overviewLevel = $state<'pref' | 'muni'>('pref');
  selectedArea = $state<{ level: 'pref' | 'muni'; code: string } | null>(null);
  statusFilter = $state<StatusFilter>('all');
  /** light red wash over visited prefectures on the pin map */
  tint = $state(true);

  toast = $state<{ text: string; kind: 'info' | 'error'; id: number } | null>(null);

  get selected() {
    return this.places.find((p) => p.id === this.selectedId) ?? null;
  }

  visibleStatus(p: Place) {
    if (this.listFilter) {
      const list = this.lists.find((l) => l.id === this.listFilter);
      if (list && !list.placeIds.includes(p.id)) return false;
    }
    return this.statusFilter === 'all' || p.status === this.statusFilter;
  }

  notify(text: string, kind: 'info' | 'error' = 'info') {
    const id = Date.now();
    this.toast = { text, kind, id };
    setTimeout(() => {
      if (this.toast?.id === id) this.toast = null;
    }, kind === 'error' ? 6000 : 3500);
  }

  closeSheets() {
    this.selectedId = null;
    this.draft = null;
    this.visitEdit = null;
    this.panel = 'none';
    this.selectedArea = null;
    this.tapPoint = null;
    this.pickingOnMap = false;
  }
}

export const app = new AppState();

let gotPlaces = false;
let gotVisits = false;
liveQuery(() => db.places.toArray()).subscribe((v) => {
  app.places = v;
  gotPlaces = true;
  app.loaded = gotPlaces && gotVisits;
});
liveQuery(() => db.visits.toArray()).subscribe((v) => {
  app.visits = v;
  gotVisits = true;
  app.loaded = gotPlaces && gotVisits;
});
liveQuery(() => db.trips.toArray()).subscribe((v) => (app.trips = v));
liveQuery(() => db.lists.toArray()).subscribe((v) => (app.lists = v));
liveQuery(() => db.plans.toArray()).subscribe((v) => (app.plans = v));

/** Visited areas: counts of visited places per prefecture and per municipality, plus want-to-go areas. */
export function areaStats(places: Place[]) {
  const prefVisited = new Map<string, number>();
  const muniVisited = new Map<string, number>();
  const prefWant = new Set<string>();
  const muniWant = new Set<string>();
  for (const p of places) {
    if (p.status === 'visited') {
      prefVisited.set(p.prefCode, (prefVisited.get(p.prefCode) ?? 0) + 1);
      muniVisited.set(p.muniCode, (muniVisited.get(p.muniCode) ?? 0) + 1);
    } else {
      prefWant.add(p.prefCode);
      muniWant.add(p.muniCode);
    }
  }
  return { prefVisited, muniVisited, prefWant, muniWant };
}

getSetting<boolean>('tint', true).then((v) => (app.tint = v));
