import { liveQuery } from 'dexie';
import { db, getSetting, setSetting, type DailyRoute, type DayPlan, type Place, type PlaceList, type RoutePhoto, type Trip, type Visit } from './db';
import type { GeoData } from './geo';
import type { LatLng } from './coords';

export type Panel =
  | 'none' | 'search' | 'offline' | 'backup' | 'about' | 'add'
  | 'nearby' | 'trips' | 'timeline' | 'stats' | 'stamps' | 'lists' | 'plans' | 'guide' | 'routes';

/** The four map modes. Only 'map' (📍 Pins) shows pins, pin groups and count bubbles. */
export type Mode = 'map' | 'overview' | 'graph' | 'routes';

/** A daily route while it is being drawn (shown on the map, not saved yet). */
export interface RouteDraft {
  parts: { mode: 'walk' | 'train' | 'indoor'; points: LatLng[]; label: string; color: string; stations: { name: string; lat: number; lng: number }[] }[];
  /** points tapped for the part being drawn by hand */
  tracing: LatLng[];
  /** where the next part starts */
  cursor: LatLng | null;
  color: string;
}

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

  /** trips highlighted on the map (coloured routes in Pins mode, the graph in Trip Graph mode); saved */
  highlightedTripIds = $state<string[]>([]);
  /** order of visit lists on the place card and in the Timeline; saved */
  visitSort = $state<'asc' | 'desc'>('desc');
  /** "Show pins in Visited Japan" (off: Visited Japan shows only the coloured areas); saved */
  showPinsInOverview = $state(false);
  /** Trip Graph: merge city nodes that would overlap on the screen; saved */
  cityMerging = $state(true);
  /** Trip Graph year slider: only visits up to this date (null = all) */
  graphUpTo = $state<string | null>(null);
  /** Trip Graph: the tapped node (its cities) */
  graphNode = $state<{ codes: string[]; tripIds: string[]; stopId?: string } | null>(null);

  /** "Add from map": tapping pins adds them to this day plan or list */
  selecting = $state<{ kind: 'plan' | 'list'; id: string; ids: string[] } | null>(null);

  routes = $state<DailyRoute[]>([]);
  routePhotos = $state<RoutePhoto[]>([]);
  /** routes switched off in the Routes panel; saved */
  hiddenRouteIds = $state<string[]>([]);
  routeDraft = $state<RouteDraft | null>(null);
  /** while set, a tap on the map goes here instead of the normal handling (route builder, photo placing) */
  mapTap = $state<((pt: LatLng) => void) | null>(null);
  /** the route photo opened by tapping its pin */
  routePhotoId = $state<string | null>(null);
  /** the mode whose panel is minimised: the mode stays on the map, only its panel is hidden (tap its tab to bring it back) */
  minimisedMode = $state<Mode | null>(null);
  get modePanelHidden() {
    return this.minimisedMode === this.mode;
  }

  panel = $state<Panel>('none');
  mode = $state<Mode>('map');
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
    this.graphNode = null;
    this.routePhotoId = null;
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
liveQuery(() => db.routes.toArray()).subscribe((v) => (app.routes = v));
liveQuery(() => db.routePhotos.toArray()).subscribe((v) => (app.routePhotos = v));

/** Saves a setting that lives on the app state. */
export function saveSetting(key: 'highlightedTripIds' | 'visitSort' | 'showPinsInOverview' | 'cityMerging' | 'hiddenRouteIds') {
  setSetting(key, $state.snapshot(app[key]));
}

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
getSetting<string[]>('highlightedTripIds', []).then((v) => (app.highlightedTripIds = v));
getSetting<'asc' | 'desc'>('visitSort', 'desc').then((v) => (app.visitSort = v));
getSetting<boolean>('showPinsInOverview', false).then((v) => (app.showPinsInOverview = v));
getSetting<boolean>('cityMerging', true).then((v) => (app.cityMerging = v));
getSetting<string[]>('hiddenRouteIds', []).then((v) => (app.hiddenRouteIds = v));
