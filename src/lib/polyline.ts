/**
 * Compact storage of lines (Google's encoded polyline format, precision 6 = about 0.1 m) plus the small
 * geometry helpers the daily routes need: length, nearest point on a line, distance along it.
 */
import type { LatLng } from './coords';

const FACTOR = 1e6;

/** Encodes points as one short text string. */
export function encodeLine(points: LatLng[]): string {
  let out = '';
  let pLat = 0, pLng = 0;
  for (const p of points) {
    const lat = Math.round(p.lat * FACTOR), lng = Math.round(p.lng * FACTOR);
    out += encodeNum(lat - pLat) + encodeNum(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

function encodeNum(n: number): string {
  let v = n < 0 ? ~(n << 1) : n << 1;
  let s = '';
  while (v >= 0x20) {
    s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return s + String.fromCharCode(v + 63);
}

/** Decodes a string made by {@link encodeLine}. */
export function decodeLine(s: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let result = 0, shift = 0, b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lng += next();
    out.push({ lat: lat / FACTOR, lng: lng / FACTOR });
  }
  return out;
}

/** Distance between two points in metres. */
export function meters(a: LatLng, b: LatLng): number {
  const R = 6371000, rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a line in metres. */
export function lineLength(points: LatLng[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += meters(points[i - 1], points[i]);
  return m;
}

/**
 * The point on a line closest to `p` (flat-earth math per segment, fine for a few km).
 *
 * @returns The point, its distance from `p` and its distance along the line from the start, in metres.
 */
export function nearestOnLine(points: LatLng[], p: LatLng): { point: LatLng; offM: number; alongM: number } | null {
  if (!points.length) return null;
  const kx = Math.cos((p.lat * Math.PI) / 180) * 111320, ky = 110540;
  let best = { point: points[0], offM: meters(points[0], p), alongM: 0 };
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const ax = a.lng * kx, ay = a.lat * ky, bx = b.lng * kx, by = b.lat * ky, px = p.lng * kx, py = p.lat * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const q = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    const off = meters(q, p);
    const seg = meters(a, b);
    if (off < best.offM) best = { point: q, offM: off, alongM: walked + seg * t };
    walked += seg;
  }
  return best;
}

/** Guide points in the order the line passes them (so the router visits them in the right order). */
export function orderGuides<T>(line: LatLng[], guides: T[], at: (g: T) => LatLng = (g) => g as unknown as LatLng): T[] {
  const along = (g: T) => nearestOnLine(line, at(g))?.alongM ?? 0;
  return [...guides].sort((a, b) => along(a) - along(b));
}
