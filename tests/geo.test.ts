import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { buildGeoData } from '../src/lib/geo';

const read = (f: string) => JSON.parse(fs.readFileSync(`public/data/${f}`, 'utf8'));
const { index } = buildGeoData(read('municipalities.json'), read('prefectures.json'), read('mask.json'));

describe('GeoIndex.check', () => {
  it('finds municipalities on Japanese land', () => {
    const shibuya = index.check({ lat: 35.6595, lng: 139.7005 });
    expect(shibuya.ok && shibuya.area.muniName).toBe('Shibuya-ku');
    const kyoto = index.check({ lat: 34.9671, lng: 135.7727 });
    expect(kyoto.ok && kyoto.area.muniName).toBe('Kyoto-shi');
    expect(kyoto.ok && kyoto.area.prefName).toBe('Kyoto');
    const naha = index.check({ lat: 26.2124, lng: 127.6792 });
    expect(naha.ok && naha.area.prefName).toBe('Okinawa');
    const chichijima = index.check({ lat: 27.0945, lng: 142.1918 });
    expect(chichijima.ok && chichijima.area.muniName).toBe('Ogasawara-mura');
  });
  it('rejects places outside Japan', () => {
    expect(index.check({ lat: 55.6761, lng: 12.5683 })).toMatchObject({ ok: false, reason: 'outside-bounds' }); // Copenhagen
    expect(index.check({ lat: 37.5665, lng: 126.978 })).toMatchObject({ ok: false, reason: 'not-japan' }); // Seoul
    expect(index.check({ lat: 25.033, lng: 121.5654 })).toMatchObject({ ok: false }); // Taipei
    expect(index.check({ lat: 37.5, lng: 135 })).toMatchObject({ ok: false, reason: 'not-japan' }); // Sea of Japan
  });
  it('suggests swapping latitude and longitude', () => {
    const r = index.check({ lat: 139.7005, lng: 35.6595 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.swapped).toEqual({ lat: 35.6595, lng: 139.7005 });
  });
  it('accepts points just off the coast', () => {
    // Enoshima area, slightly out in Sagami Bay
    const r = index.check({ lat: 35.296, lng: 139.48 });
    expect(r.ok).toBe(true);
  });
});
