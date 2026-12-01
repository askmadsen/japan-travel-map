import { describe, expect, it } from 'vitest';
import { leastUsedColor, orderPhotos, sortByTaken, TRIP_COLORS } from '../src/lib/travel';

const visits = [
  { id: 'new', date: '2026-03-21' },
  { id: 'old', date: '2024-04-08' },
];
const photo = (id: string, visitId: string, sortOrder: number, takenAt: string | null = null) => ({ id, visitId, sortOrder, takenAt });

describe('orderPhotos (the photo slider)', () => {
  it('shows the oldest visit first, whatever the order the visits come in', () => {
    const list = [photo('a', 'new', 0), photo('b', 'old', 0), photo('c', 'new', 1), photo('d', 'old', 1)];
    expect(orderPhotos(list, visits).map((p) => p.id)).toEqual(['b', 'd', 'a', 'c']);
  });
  it('keeps the order of the visit form inside a visit (moving a photo by hand counts)', () => {
    const list = [photo('late', 'old', 0, '2024-04-10'), photo('early', 'old', 1, '2024-04-08'), photo('x', 'old', 3), photo('y', 'old', 2)];
    expect(orderPhotos(list, visits).map((p) => p.id)).toEqual(['late', 'early', 'y', 'x']);
  });
  it('"Sort by time taken" gives new orders by capture time, photos without a time last', () => {
    const list = [photo('late', 'old', 0, '2024-04-10T10:00'), photo('none', 'old', 1), photo('early', 'old', 2, '2024-04-08T09:00')];
    const next = new Map(sortByTaken(list).map((r) => [r.id, r.sortOrder]));
    const sorted = list.map((p) => ({ ...p, sortOrder: next.get(p.id)! }));
    expect(orderPhotos(sorted, visits).map((p) => p.id)).toEqual(['early', 'late', 'none']);
  });
  it('puts the cover photo first and keeps the rest in order', () => {
    const list = [photo('a', 'old', 0), photo('b', 'old', 1), photo('c', 'new', 0)];
    expect(orderPhotos(list, visits, 'c').map((p) => p.id)).toEqual(['c', 'a', 'b']);
    expect(orderPhotos(list, visits, null).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
  it('does not change the input', () => {
    const list = [photo('a', 'new', 0), photo('b', 'old', 0)];
    orderPhotos(list, visits);
    expect(list.map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('trip colours', () => {
  it('gives a new trip the colour used least so far', () => {
    expect(leastUsedColor([])).toBe(TRIP_COLORS[0]);
    expect(leastUsedColor([{ color: TRIP_COLORS[0] }, { color: TRIP_COLORS[1] }])).toBe(TRIP_COLORS[2]);
    // all used once, one twice: the first of the least used
    const all = TRIP_COLORS.map((color) => ({ color }));
    expect(leastUsedColor([...all, { color: TRIP_COLORS[0] }])).toBe(TRIP_COLORS[1]);
    // own colours (not from the palette) do not count
    expect(leastUsedColor([{ color: '#123456' }])).toBe(TRIP_COLORS[0]);
  });
});
