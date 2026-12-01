/**
 * Trip Graph: pure functions (no map or screen code), unit-tested in tests/graph.test.ts.
 *
 * Overview: one node per city (municipality) with a stop on a ticked trip, at the midpoint of all your
 * visited places in that city. Nodes that would overlap on screen are merged. One trip: its cities joined
 * in visit order. Several trips: a Delaunay triangulation, keeping only edges between cities that share a
 * trip, coloured by the earliest shared trip, without very long edges.
 *
 * City view: the stops in one city as plain nodes, joined by a minimum spanning tree that grows out from
 * the city's centre (a grey dot, or the stop that sits on the centre).
 */
import { Delaunay } from 'd3-delaunay';
import type { LatLng } from './coords';
import type { Place, Trip, Visit } from './db';
import { meters } from './polyline';

export interface CityNode extends LatLng {
  /** municipality codes in this node (several when merged) */
  codes: string[];
  /** trips with a stop here, earliest trip first */
  tripIds: string[];
  /** first visit date here on the ticked trips */
  first: string;
}

export interface GraphEdge {
  a: LatLng;
  b: LatLng;
  tripId: string;
}

/** Visits of a trip in travel order: by date, then in the order they were added. */
export function tripStops(trip: Trip, visits: Visit[], places: Place[], upTo: string | null = null) {
  const byId = new Map(places.map((p) => [p.id, p]));
  return visits
    .filter((v) => v.date >= trip.from && v.date <= trip.to && (!upTo || v.date <= upTo) && byId.has(v.placeId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt - b.updatedAt)
    .map((visit) => ({ visit, place: byId.get(visit.placeId)! }));
}

/** Midpoint of all visited places per city (all of them, whichever trip): the fixed position of a city node. */
export function cityMidpoints(places: Place[]): Map<string, LatLng> {
  const sum = new Map<string, { lat: number; lng: number; n: number }>();
  for (const p of places) {
    if (p.status !== 'visited') continue;
    const s = sum.get(p.muniCode) ?? { lat: 0, lng: 0, n: 0 };
    s.lat += p.lat;
    s.lng += p.lng;
    s.n++;
    sum.set(p.muniCode, s);
  }
  return new Map([...sum].map(([c, s]) => [c, { lat: s.lat / s.n, lng: s.lng / s.n }]));
}

/** City nodes of the ticked trips (visits up to `upTo` only, for the year slider). */
export function selectCities(trips: Trip[], visits: Visit[], places: Place[], upTo: string | null = null): CityNode[] {
  const mids = cityMidpoints(places);
  const ordered = [...trips].sort((a, b) => a.from.localeCompare(b.from));
  const out = new Map<string, CityNode>();
  for (const t of ordered) {
    for (const { visit, place } of tripStops(t, visits, places, upTo)) {
      const mid = mids.get(place.muniCode) ?? place;
      const n = out.get(place.muniCode) ?? { codes: [place.muniCode], tripIds: [], first: visit.date, lat: mid.lat, lng: mid.lng };
      if (!n.tripIds.includes(t.id)) n.tripIds.push(t.id);
      if (visit.date < n.first) n.first = visit.date;
      out.set(place.muniCode, n);
    }
  }
  return [...out.values()];
}

/** Web Mercator world pixels at a zoom level (512 px tiles, as MapLibre draws them). */
export function project(p: LatLng, zoom: number): [number, number] {
  const s = 512 * 2 ** zoom;
  const x = ((p.lng + 180) / 360) * s;
  const sin = Math.sin((p.lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s;
  return [x, y];
}

/**
 * Merges nodes closer than `px` screen pixels at `zoom` (single linkage: chains of close nodes become one).
 * The merged node sits at the mean of its members and carries all their trips.
 */
export function mergeNearby(nodes: CityNode[], zoom: number, px: number, tripOrder: string[]): CityNode[] {
  const xy = nodes.map((n) => project(n, zoom));
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if (Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) < px) parent[find(i)] = find(j);
    }
  const groups = new Map<number, CityNode[]>();
  nodes.forEach((n, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(n);
  });
  const rank = new Map(tripOrder.map((id, i) => [id, i]));
  return [...groups.values()].map((g) =>
    g.length === 1
      ? g[0]
      : {
          codes: g.flatMap((n) => n.codes),
          tripIds: [...new Set(g.flatMap((n) => n.tripIds))].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0)),
          first: g.map((n) => n.first).sort()[0],
          lat: g.reduce((s, n) => s + n.lat, 0) / g.length,
          lng: g.reduce((s, n) => s + n.lng, 0) / g.length,
        },
  );
}

/** One trip: its cities joined in the order visited (merged nodes count once per stay). */
export function tripLine(trip: Trip, visits: Visit[], places: Place[], nodes: CityNode[], upTo: string | null = null): GraphEdge[] {
  const nodeOf = new Map<string, CityNode>();
  for (const n of nodes) for (const c of n.codes) nodeOf.set(c, n);
  const seq: CityNode[] = [];
  for (const { place } of tripStops(trip, visits, places, upTo)) {
    const n = nodeOf.get(place.muniCode);
    if (n && seq[seq.length - 1] !== n) seq.push(n);
  }
  const out: GraphEdge[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < seq.length; i++) {
    const a = seq[i - 1], b = seq[i];
    if (a === b) continue;
    const k = [a.codes[0], b.codes[0]].sort().join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ a, b, tripId: trip.id });
  }
  return out;
}

/** Delaunay edges between the nodes (index pairs), computed in Web Mercator so they match the map. */
export function triangulate(points: LatLng[]): [number, number][] {
  if (points.length < 2) return [];
  if (points.length === 2) return [[0, 1]];
  const d = Delaunay.from(points.map((p) => project(p, 0)));
  const out = new Set<string>();
  const add = (i: number, j: number) => out.add(i < j ? `${i},${j}` : `${j},${i}`);
  // all points on one line: d3 makes flat triangles by jittering; join them in order along the line instead
  const line = (d as unknown as { collinear?: Int32Array }).collinear;
  if (line) {
    for (let i = 1; i < line.length; i++) add(line[i - 1], line[i]);
  } else {
    const { triangles } = d;
    for (let t = 0; t < triangles.length; t += 3) {
      add(triangles[t], triangles[t + 1]);
      add(triangles[t + 1], triangles[t + 2]);
      add(triangles[t + 2], triangles[t]);
    }
  }
  return [...out].map((s) => s.split(',').map(Number) as [number, number]);
}

/** Keeps the edges whose cities share a trip; the edge takes the earliest shared trip's colour. */
export function filterSharedEdges(pairs: [number, number][], nodes: CityNode[], tripOrder: string[]): GraphEdge[] {
  const rank = new Map(tripOrder.map((id, i) => [id, i]));
  const out: GraphEdge[] = [];
  for (const [i, j] of pairs) {
    const shared = nodes[i].tripIds.filter((t) => nodes[j].tripIds.includes(t));
    if (!shared.length) continue;
    shared.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    out.push({ a: nodes[i], b: nodes[j], tripId: shared[0] });
  }
  return out;
}

/** Drops edges longer than `k` × the median edge length (no lines across the sea from Hokkaido to Kyushu). */
export function pruneLongEdges(edges: GraphEdge[], k = 3): GraphEdge[] {
  if (edges.length < 3) return edges;
  const len = edges.map((e) => meters(e.a, e.b));
  const median = [...len].sort((a, b) => a - b)[Math.floor(len.length / 2)];
  return edges.filter((_, i) => len[i] <= k * median);
}

/** Everything the overview draws for the ticked trips at one zoom level. */
export function overviewGraph(
  trips: Trip[],
  visits: Visit[],
  places: Place[],
  opts: { zoom: number; mergePx: number | null; upTo: string | null; pruneK?: number },
): { nodes: CityNode[]; edges: GraphEdge[] } {
  const order = [...trips].sort((a, b) => a.from.localeCompare(b.from)).map((t) => t.id);
  let nodes = selectCities(trips, visits, places, opts.upTo);
  if (opts.mergePx) nodes = mergeNearby(nodes, opts.zoom, opts.mergePx, order);
  let edges: GraphEdge[];
  if (trips.length === 1) edges = tripLine(trips[0], visits, places, nodes, opts.upTo);
  else edges = pruneLongEdges(filterSharedEdges(triangulate(nodes), nodes, order), opts.pruneK ?? 3);
  return { nodes, edges };
}

// ---------------------------------------------------------------- city view

export interface TreeStop extends LatLng {
  id: string;
  title: string;
  tripIds: string[];
  visits: number;
}

/**
 * The root of a city's tree: the stop that sits on the centroid (closer than `overlapM`), otherwise the
 * centroid itself as a grey dot.
 */
export function pickCityRoot(stops: TreeStop[], centroid: LatLng, overlapM: number): { stop: TreeStop | null; at: LatLng } {
  let best: TreeStop | null = null, bestM = Infinity;
  for (const s of stops) {
    const m = meters(s, centroid);
    if (m < bestM) [best, bestM] = [s, m];
  }
  return best && bestM <= overlapM ? { stop: best, at: best } : { stop: null, at: centroid };
}

/**
 * Minimum spanning tree from the root (Prim's algorithm on distance). Each edge takes the colour of the stop
 * it leads to: a trip shared with its parent (earliest), otherwise the child's earliest trip.
 */
export function buildCityTree(stops: TreeStop[], root: { stop: TreeStop | null; at: LatLng }, tripOrder: string[]): GraphEdge[] {
  const rank = new Map(tripOrder.map((id, i) => [id, i]));
  const earliest = (ids: string[]) => [...ids].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))[0];
  type N = { p: LatLng; trips: string[] };
  const inTree: N[] = [{ p: root.at, trips: root.stop?.tripIds ?? [] }];
  const rest: N[] = stops.filter((s) => s !== root.stop).map((s) => ({ p: s, trips: s.tripIds }));
  const out: GraphEdge[] = [];
  while (rest.length) {
    let bi = 0, bj = 0, bm = Infinity;
    for (let i = 0; i < rest.length; i++)
      for (let j = 0; j < inTree.length; j++) {
        const m = meters(rest[i].p, inTree[j].p);
        if (m < bm) [bi, bj, bm] = [i, j, m];
      }
    const child = rest.splice(bi, 1)[0], parent = inTree[bj];
    const shared = child.trips.filter((t) => parent.trips.includes(t));
    out.push({ a: parent.p, b: child.p, tripId: earliest(shared.length ? shared : child.trips) });
    inTree.push(child);
  }
  return out;
}

/** Stops of the ticked trips inside one city, one node per place, with their trips and visit counts. */
export function cityStops(muniCode: string, trips: Trip[], visits: Visit[], places: Place[], upTo: string | null = null): TreeStop[] {
  const out = new Map<string, TreeStop>();
  for (const t of [...trips].sort((a, b) => a.from.localeCompare(b.from))) {
    for (const { visit, place } of tripStops(t, visits, places, upTo)) {
      if (place.muniCode !== muniCode) continue;
      const s = out.get(place.id) ?? { id: place.id, title: place.title, lat: place.lat, lng: place.lng, tripIds: [], visits: 0 };
      if (!s.tripIds.includes(t.id)) s.tripIds.push(t.id);
      s.visits++;
      void visit;
      out.set(place.id, s);
    }
  }
  return [...out.values()];
}

/** Midpoint of all pins (visited and want-to-go) in a city: where the city view's tree starts. */
export function cityCentroid(muniCode: string, places: Place[]): LatLng | null {
  const ps = places.filter((p) => p.muniCode === muniCode);
  if (!ps.length) return null;
  return { lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lng: ps.reduce((s, p) => s + p.lng, 0) / ps.length };
}
