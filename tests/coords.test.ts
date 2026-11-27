import { describe, expect, it } from 'vitest';
import { parseCoordinates } from '../src/lib/coords';

const ok = (s: string) => {
  const r = parseCoordinates(s);
  if (!r.ok) throw new Error(r.error);
  return [Number(r.value.lat.toFixed(4)), Number(r.value.lng.toFixed(4))];
};

describe('parseCoordinates', () => {
  it('reads decimal degrees', () => {
    expect(ok('35.6595, 139.7005')).toEqual([35.6595, 139.7005]);
    expect(ok('35.6595 139.7005')).toEqual([35.6595, 139.7005]);
    expect(ok('  34.9671,135.7727 ')).toEqual([34.9671, 135.7727]);
  });
  it('reads hemisphere letters', () => {
    expect(ok('N35.6595 E139.7005')).toEqual([35.6595, 139.7005]);
    expect(ok('139.7005E 35.6595N')).toEqual([35.6595, 139.7005]);
  });
  it('reads degrees minutes seconds', () => {
    expect(ok(`35°39'34.2"N 139°42'01.8"E`)).toEqual([35.6595, 139.7005]);
  });
  it('reads Google Maps URLs', () => {
    expect(ok('https://www.google.com/maps/@35.6595,139.7005,15z')).toEqual([35.6595, 139.7005]);
    expect(ok('https://www.google.com/maps/search/?api=1&query=35.6595,139.7005')).toEqual([35.6595, 139.7005]);
  });
  it('rejects garbage and out-of-range values', () => {
    expect(parseCoordinates('hello').ok).toBe(false);
    expect(parseCoordinates('').ok).toBe(false);
    expect(parseCoordinates('95, 139').ok).toBe(false);
    expect(parseCoordinates('139.7005, 35.6595')).toMatchObject({ ok: false, swapped: { lat: 35.6595, lng: 139.7005 } });
    expect(parseCoordinates('35, 200').ok).toBe(false);
    expect(parseCoordinates('35,6595; 139,7005').ok).toBe(false);
  });
});
