import { describe, expect, it } from 'vitest';
import { decodeLine, encodeLine, lineLength, nearestOnLine, orderGuides } from '../src/lib/polyline';
import { railPath } from '../src/lib/railRoute';

describe('polylines', () => {
  it('encodes and decodes a line to within 0.1 m', () => {
    const pts = [{ lat: 35.594171, lng: 139.604921 }, { lat: 35.6594567, lng: 139.7020856 }, { lat: 35.65, lng: 139.69 }];
    const back = decodeLine(encodeLine(pts));
    back.forEach((p, i) => {
      expect(p.lat).toBeCloseTo(pts[i].lat, 6);
      expect(p.lng).toBeCloseTo(pts[i].lng, 6);
    });
  });
  it('measures length and finds the nearest point along the line', () => {
    const line = [{ lat: 35, lng: 135 }, { lat: 35, lng: 135.01 }];
    expect(lineLength(line)).toBeGreaterThan(900);
    expect(lineLength(line)).toBeLessThan(920);
    const n = nearestOnLine(line, { lat: 35.0005, lng: 135.005 })!;
    expect(n.alongM).toBeCloseTo(lineLength(line) / 2, -1);
    expect(n.offM).toBeGreaterThan(50);
  });
});

describe('rail path from tile pieces', () => {
  // a line from west to east, cut in two "tiles" with a 3 m gap, plus a branch to the north
  const west = [{ lat: 35, lng: 139.6 }, { lat: 35, lng: 139.62 }, { lat: 35, lng: 139.64 }];
  const east = [{ lat: 35, lng: 139.64003 }, { lat: 35, lng: 139.66 }, { lat: 35, lng: 139.68 }];
  const branch = [{ lat: 35, lng: 139.62 }, { lat: 35.02, lng: 139.62 }];
  it('joins pieces cut at tile edges and follows the rails', () => {
    const p = railPath([west, east, branch], { lat: 35.0005, lng: 139.6 }, { lat: 34.9995, lng: 139.68 })!;
    expect(p).not.toBeNull();
    expect(lineLength(p) / 1000).toBeCloseTo(7.3, 0);
  });
  it('refuses points far from any rail', () => {
    expect(railPath([west, east], { lat: 35.1, lng: 139.6 }, { lat: 35, lng: 139.68 })).toBeNull();
  });
  it('goes through a waypoint (to pick the branch)', () => {
    const p = railPath([west, east, branch], { lat: 35, lng: 139.6 }, { lat: 35, lng: 139.62 }, [{ lat: 35.02, lng: 139.62 }])!;
    expect(lineLength(p)).toBeGreaterThan(5000);
  });
});

describe('orderGuides', () => {
  it('puts guide points in the order the line passes them', () => {
    const line = [{ lat: 35, lng: 139 }, { lat: 35, lng: 139.01 }, { lat: 35, lng: 139.02 }];
    const late = { lat: 35.0003, lng: 139.018 }, early = { lat: 34.9997, lng: 139.002 };
    expect(orderGuides(line, [late, early])).toEqual([early, late]);
  });
});
