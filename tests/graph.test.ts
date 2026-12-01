import { describe, expect, it } from 'vitest';
import {
  buildCityTree, cityStops, filterSharedEdges, mergeNearby, overviewGraph, pickCityRoot, pruneLongEdges, selectCities, triangulate,
  type CityNode, type TreeStop,
} from '../src/lib/graph';
import type { Place, Trip, Visit } from '../src/lib/db';

const place = (id: string, muniCode: string, lat: number, lng: number, status: 'visited' | 'want' = 'visited'): Place => ({
  id, title: id, lat, lng, status, notes: '', tags: [], link: '', coverPhotoId: null, prefCode: muniCode.slice(0, 2), muniCode, createdAt: 0, updatedAt: 0,
});
const visit = (id: string, placeId: string, date: string, updatedAt = 0): Visit => ({ id, placeId, date, note: '', updatedAt });
const trip = (id: string, from: string, to: string): Trip => ({ id, name: id, color: '#000', from, to, updatedAt: 0 });

// Tokyo (2 places in Shibuya), Kyoto, Osaka, Sapporo
const places = [
  place('shibuya1', '13113', 35.66, 139.70),
  place('shibuya2', '13113', 35.67, 139.71),
  place('kyoto', '26100', 35.01, 135.77),
  place('osaka', '27100', 34.69, 135.50),
  place('sapporo', '01100', 43.06, 141.35),
  place('wish', '26100', 35.03, 135.73, 'want'),
];
const spring = trip('spring', '2024-04-01', '2024-04-10');
const autumn = trip('autumn', '2025-11-01', '2025-11-05');
const visits = [
  visit('v1', 'shibuya1', '2024-04-01'),
  visit('v2', 'kyoto', '2024-04-03'),
  visit('v3', 'osaka', '2024-04-05'),
  visit('v4', 'kyoto', '2025-11-02'),
  visit('v5', 'sapporo', '2025-11-04'),
  visit('v6', 'shibuya2', '2025-11-01'),
];

describe('city nodes', () => {
  it('makes one node per city with a stop, at the midpoint of all visited places in it', () => {
    const nodes = selectCities([spring], visits, places);
    expect(nodes.map((n) => n.codes[0]).sort()).toEqual(['13113', '26100', '27100']);
    const tokyo = nodes.find((n) => n.codes[0] === '13113')!;
    // both Shibuya places count for the position, even though only one was on this trip
    expect(tokyo.lat).toBeCloseTo(35.665);
    // want-to-go places never move a city node
    expect(nodes.find((n) => n.codes[0] === '26100')!.lng).toBeCloseTo(135.77);
  });
  it('gives a city every trip with a stop there, earliest trip first', () => {
    const kyoto = selectCities([autumn, spring], visits, places).find((n) => n.codes[0] === '26100')!;
    expect(kyoto.tripIds).toEqual(['spring', 'autumn']);
  });
  it('only counts visits up to the year slider', () => {
    expect(selectCities([spring, autumn], visits, places, '2024-12-31').length).toBe(3);
  });
});

describe('merging', () => {
  const nodes = selectCities([spring], visits, places);
  it('merges Kyoto and Osaka at country zoom and separates them when zoomed in', () => {
    expect(mergeNearby(nodes, 5, 30, ['spring']).length).toBe(2);
    expect(mergeNearby(nodes, 9, 30, ['spring']).length).toBe(3);
  });
});

describe('edges', () => {
  it('joins one trip in visit order', () => {
    const g = overviewGraph([spring], visits, places, { zoom: 9, mergePx: null, upTo: null });
    expect(g.edges.length).toBe(2);
  });
  it('only keeps Delaunay edges between cities that share a trip, coloured by the earliest one', () => {
    const g = overviewGraph([spring, autumn], visits, places, { zoom: 9, mergePx: null, upTo: null, pruneK: 100 });
    for (const e of g.edges) {
      const a = g.nodes.find((n) => n.lat === e.a.lat)!, b = g.nodes.find((n) => n.lat === e.b.lat)!;
      expect(a.tripIds.includes(e.tripId) && b.tripIds.includes(e.tripId)).toBe(true);
    }
    // Osaka (spring only) and Sapporo (autumn only) share nothing
    const osaka = g.nodes.find((n) => n.codes[0] === '27100')!, sapporo = g.nodes.find((n) => n.codes[0] === '01100')!;
    expect(g.edges.some((e) => (e.a === osaka && e.b === sapporo) || (e.a === sapporo && e.b === osaka))).toBe(false);
    // Tokyo–Kyoto is on both trips: spring is earlier
    const tokyo = g.nodes.find((n) => n.codes[0] === '13113')!, kyoto = g.nodes.find((n) => n.codes[0] === '26100')!;
    const tk = g.edges.find((e) => (e.a === tokyo && e.b === kyoto) || (e.a === kyoto && e.b === tokyo));
    expect(tk?.tripId).toBe('spring');
  });
  it('handles 1, 2 and collinear points', () => {
    expect(triangulate([{ lat: 35, lng: 135 }])).toEqual([]);
    expect(triangulate([{ lat: 35, lng: 135 }, { lat: 36, lng: 136 }])).toEqual([[0, 1]]);
    // on one parallel: really on one line on the map
    expect(triangulate([{ lat: 35, lng: 135 }, { lat: 35, lng: 136 }, { lat: 35, lng: 137 }]).length).toBe(2);
  });
  it('drops edges much longer than the median', () => {
    const n = (lat: number, lng: number): CityNode => ({ lat, lng, codes: [String(lat)], tripIds: ['t'], first: '' });
    const ns = [n(35, 135), n(35, 135.1), n(35.1, 135.05), n(35.05, 135.2), n(43, 141)];
    const all = filterSharedEdges(triangulate(ns), ns, ['t']);
    const kept = pruneLongEdges(all, 3);
    expect(kept.length).toBeLessThan(all.length);
    expect(kept.some((e) => e.a.lat === 43 || e.b.lat === 43)).toBe(false);
  });
});

describe('city tree', () => {
  const s = (id: string, lat: number, lng: number, tripIds: string[]): TreeStop => ({ id, title: id, lat, lng, tripIds, visits: tripIds.length });
  const stops = [s('a', 35.0, 135.76, ['t1']), s('b', 35.01, 135.77, ['t1', 't2']), s('c', 35.02, 135.75, ['t2'])];
  it('uses a grey centre dot when no stop sits on the centroid', () => {
    const r = pickCityRoot(stops, { lat: 35.05, lng: 135.80 }, 300);
    expect(r.stop).toBeNull();
  });
  it('uses the stop on the centroid as the root', () => {
    expect(pickCityRoot(stops, { lat: 35.0101, lng: 135.7701 }, 300).stop?.id).toBe('b');
  });
  it('connects every stop once, every edge coloured', () => {
    const root = pickCityRoot(stops, { lat: 35.05, lng: 135.80 }, 300);
    const edges = buildCityTree(stops, root, ['t1', 't2']);
    expect(edges.length).toBe(3);
    expect(edges.every((e) => e.tripId)).toBe(true);
  });
  it('counts a place visited on two trips once, with both trips', () => {
    const k = cityStops('26100', [spring, autumn], visits, places).find((x) => x.id === 'kyoto')!;
    expect(k.tripIds).toEqual(['spring', 'autumn']);
    expect(k.visits).toBe(2);
  });
});
