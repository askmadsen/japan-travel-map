/**
 * Paths for daily routes.
 *
 * - Train: the shortest path along the rail lines that are already in the map's own vector tiles
 *   (OpenMapTiles `transportation` layer, class `rail` and `transit`). Tiles cut lines at their edges, so the
 *   pieces are joined again where their ends lie within a few metres of another line.
 * - Walking: the free OpenStreetMap foot router of FOSSGIS (no key; meant for light use).
 */
import type { LatLng } from './coords';
import { meters } from './polyline';

type Key = string;
const keyOf = (p: LatLng): Key => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

interface Graph {
  pts: Map<Key, LatLng>;
  adj: Map<Key, { to: Key; m: number }[]>;
}

function addEdge(g: Graph, a: LatLng, b: LatLng) {
  const ka = keyOf(a), kb = keyOf(b);
  if (ka === kb) return;
  const m = meters(a, b);
  g.pts.set(ka, a);
  g.pts.set(kb, b);
  if (!g.adj.has(ka)) g.adj.set(ka, []);
  if (!g.adj.has(kb)) g.adj.set(kb, []);
  g.adj.get(ka)!.push({ to: kb, m });
  g.adj.get(kb)!.push({ to: ka, m });
}

/** Grid of points for quick "what is near here" lookups (cells of about 100 m). */
function grid(points: Iterable<[Key, LatLng]>) {
  const cells = new Map<string, [Key, LatLng][]>();
  const cell = (p: LatLng) => `${Math.floor(p.lat * 1000)},${Math.floor(p.lng * 1000)}`;
  for (const e of points) {
    const c = cell(e[1]);
    if (!cells.has(c)) cells.set(c, []);
    cells.get(c)!.push(e);
  }
  return (p: LatLng): [Key, LatLng][] => {
    const out: [Key, LatLng][] = [];
    const la = Math.floor(p.lat * 1000), ln = Math.floor(p.lng * 1000);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(`${la + i},${ln + j}`) ?? []));
    return out;
  };
}

/**
 * Builds a rail network from line pieces and joins pieces whose ends lie within `joinM` metres of another
 * piece (tile edges, and lines that meet at stations).
 */
export function buildRailGraph(lines: LatLng[][], joinM = 12): Graph {
  const g: Graph = { pts: new Map(), adj: new Map() };
  for (const line of lines) for (let i = 1; i < line.length; i++) addEdge(g, line[i - 1], line[i]);
  const near = grid(g.pts.entries());
  // ends of pieces: points with only one neighbour
  for (const [k, p] of [...g.pts]) {
    if ((g.adj.get(k)?.length ?? 0) !== 1) continue;
    let best: [Key, LatLng, number] | null = null;
    const own = new Set([k, ...g.adj.get(k)!.map((e) => e.to)]);
    for (const [k2, p2] of near(p)) {
      if (own.has(k2)) continue;
      const d = meters(p, p2);
      if (d <= joinM && (!best || d < best[2])) best = [k2, p2, d];
    }
    if (best) addEdge(g, p, best[1]);
  }
  return g;
}

/**
 * Rail points near `p` (closest first, at most `max`), with their distance in metres. A big station has
 * many lines and short stubs ending there, so every nearby piece is a candidate, not only the closest.
 */
function nearNodes(g: Graph, p: LatLng, maxM: number, max = 40): { key: Key; m: number }[] {
  const out: { key: Key; m: number }[] = [];
  for (const [k, q] of g.pts) {
    const m = meters(p, q);
    if (m <= maxM) out.push({ key: k, m });
  }
  return out.sort((a, b) => a.m - b.m).slice(0, max);
}

/** Walking from a tapped point to the rail counts this many times its distance (prefers the closest connected line). */
const SNAP_PENALTY = 3;

/**
 * Shortest path along the rails from `from` to `to`, through `via` points in order (to pick one line
 * where several run side by side).
 *
 * @param maxSnapM How far a tapped point may be from the rails.
 * @returns The path, or null when the points are too far from the rails or the rails are not connected.
 */
export function railPath(lines: LatLng[][], from: LatLng, to: LatLng, via: LatLng[] = [], maxSnapM = 400): LatLng[] | null {
  const g = buildRailGraph(lines);
  if (!g.pts.size) return null;
  const stops = [from, ...via, to].map((p) => nearNodes(g, p, maxSnapM));
  if (stops.some((s) => !s.length)) return null;
  const out: LatLng[] = [];
  // each leg starts where the previous one ended
  let sources = stops[0];
  for (let i = 1; i < stops.length; i++) {
    const leg = dijkstra(g, sources, stops[i]);
    if (!leg) return null;
    out.push(...(out.length ? leg.slice(1) : leg));
    sources = [{ key: keyOf(leg[leg.length - 1]), m: 0 }];
  }
  return out;
}

/** Dijkstra from several start points to the best of several end points (both weighted by their snap distance). */
function dijkstra(g: Graph, sources: { key: Key; m: number }[], targets: { key: Key; m: number }[]): LatLng[] | null {
  const dist = new Map<Key, number>();
  const prev = new Map<Key, Key>();
  const goal = new Map(targets.map((t) => [t.key, t.m * SNAP_PENALTY]));
  let best: { key: Key; cost: number } | null = null;
  // binary heap on [distance, key]
  const heap: [number, Key][] = [];
  const push = (e: [number, Key]) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (heap[j][0] <= heap[i][0]) break;
      [heap[i], heap[j]] = [heap[j], heap[i]];
      i = j;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  for (const s of sources) {
    const d0 = s.m * SNAP_PENALTY;
    if (d0 < (dist.get(s.key) ?? Infinity)) {
      dist.set(s.key, d0);
      push([d0, s.key]);
    }
  }
  while (heap.length) {
    const [d, u] = pop();
    if (d > (dist.get(u) ?? Infinity)) continue;
    // nothing cheaper can be found once the queue passes the best finish so far
    if (best && d >= best.cost) break;
    const g0 = goal.get(u);
    if (g0 !== undefined && (!best || d + g0 < best.cost)) best = { key: u, cost: d + g0 };
    for (const e of g.adj.get(u) ?? []) {
      const nd = d + e.m;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, u);
        push([nd, e.to]);
      }
    }
  }
  if (!best) return null;
  const path: LatLng[] = [];
  for (let k: Key | undefined = best.key; k !== undefined; k = prev.get(k)) path.push(g.pts.get(k)!);
  return path.reverse();
}

/**
 * Walking paths along the streets from the free OpenStreetMap foot router (FOSSGIS).
 *
 * Without guide points the router also offers alternative routes (like Google Maps does), best first.
 *
 * @param via Guide points the path must pass, in order. They only steer the path; they are not kept.
 */
export async function walkingPaths(a: LatLng, b: LatLng, via: LatLng[] = []): Promise<LatLng[][]> {
  const stops = [a, ...via, b].map((p) => `${p.lng},${p.lat}`).join(';');
  const alt = via.length ? 'false' : 'true';
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${stops}?overview=full&geometries=geojson&steps=false&alternatives=${alt}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`the walking router answered ${res.status}`);
    const data = await res.json();
    const routes: { geometry?: { coordinates?: [number, number][] } }[] = data.routes ?? [];
    const paths = routes
      .map((r) => r.geometry?.coordinates ?? [])
      .filter((c) => c.length)
      .map((c) => [a, ...c.map(([lng, lat]) => ({ lat, lng })), b]);
    if (!paths.length) throw new Error('the walking router found no path');
    return paths;
  } finally {
    clearTimeout(t);
  }
}

/** The best walking path (see {@link walkingPaths}). */
export async function walkingPath(a: LatLng, b: LatLng, via: LatLng[] = []): Promise<LatLng[]> {
  return (await walkingPaths(a, b, via))[0];
}

/** Jumps to an address: returns its position from OpenStreetMap's Nominatim (light use, one request). */
export async function findAddress(q: string): Promise<LatLng | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=jp&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) return null;
  const rows = (await res.json()) as { lat: string; lon: string }[];
  return rows[0] ? { lat: +rows[0].lat, lng: +rows[0].lon } : null;
}
