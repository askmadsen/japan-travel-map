import { db, uid, type OfflineRegion } from './db';
import { BASEMAP_STYLE_URL } from './map';
import { JAPAN_BOUNDS, type GeoIndex } from './geo';

/** Cache shared with the service worker (src/sw.ts). Tiles here are never evicted automatically. */
export const OFFLINE_CACHE = 'map-offline';
const AVG_TILE_KB = 28; // rough average for OpenMapTiles vector tiles in Japan (estimate)
const SOURCE_MAX_ZOOM = 14; // the basemap has data up to z14; closer zoom levels reuse z14 tiles

export type BBox = [number, number, number, number];

export const PRESET_REGIONS: { id: string; name: string; bbox: BBox }[] = [
  { id: 'japan', name: 'All of Japan (overview detail)', bbox: JAPAN_BOUNDS },
  { id: 'hokkaido', name: 'Hokkaido', bbox: [139.3, 41.3, 146.0, 45.6] },
  { id: 'tohoku', name: 'Tohoku', bbox: [139.0, 36.8, 142.1, 41.6] },
  { id: 'kanto', name: 'Kanto (Tokyo area)', bbox: [138.4, 34.8, 140.9, 37.2] },
  { id: 'chubu', name: 'Chubu', bbox: [135.4, 34.5, 139.9, 38.6] },
  { id: 'kansai', name: 'Kansai (Osaka, Kyoto, Nara)', bbox: [134.2, 33.4, 136.9, 35.8] },
  { id: 'chugoku', name: 'Chugoku (Hiroshima area)', bbox: [130.8, 33.7, 134.5, 35.7] },
  { id: 'shikoku', name: 'Shikoku', bbox: [132.0, 32.7, 134.8, 34.6] },
  { id: 'kyushu', name: 'Kyushu', bbox: [128.9, 30.9, 132.1, 34.8] },
  { id: 'okinawa', name: 'Okinawa & southern islands', bbox: [122.9, 24.0, 131.4, 27.9] },
];

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const x2lon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const y2lat = (y: number, z: number) => {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

/** All tiles in the box, skipping tiles that don't touch Japanese land (saves a lot of storage over sea). */
export function tilesFor(bbox: BBox, minZ: number, maxZ: number, geo: GeoIndex | null) {
  const tiles: [number, number, number][] = [];
  const [w, s, e, n] = bbox;
  for (let z = minZ; z <= Math.min(maxZ, SOURCE_MAX_ZOOM); z++) {
    for (let x = lon2x(w, z); x <= lon2x(e, z); x++) {
      for (let y = lat2y(n, z); y <= lat2y(s, z); y++) {
        if (z >= 6 && geo && !geo.touchesLand([x2lon(x, z), y2lat(y + 1, z), x2lon(x + 1, z), y2lat(y, z)])) continue;
        tiles.push([z, x, y]);
      }
    }
  }
  return tiles;
}

/** Max tiles in one download (about 2–3 GB). Bigger requests should use less detail or a smaller area. */
export const MAX_TILES = 80_000;

export function estimate(bbox: BBox, maxZ: number, geo: GeoIndex | null) {
  const [w, s, e, n] = bbox;
  let raw = 0;
  for (let z = 0; z <= Math.min(maxZ, SOURCE_MAX_ZOOM); z++)
    raw += (lon2x(e, z) - lon2x(w, z) + 1) * (lat2y(s, z) - lat2y(n, z) + 1);
  if (raw > MAX_TILES * 3) return { count: raw, bytes: raw * AVG_TILE_KB * 1024, tooBig: true };
  const count = tilesFor(bbox, 0, maxZ, geo).length;
  return { count, bytes: count * AVG_TILE_KB * 1024, tooBig: count > MAX_TILES };
}

export function formatBytes(b: number) {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

interface BasemapInfo {
  tileTemplate: string;
  assetUrls: string[];
}

/** Read the basemap style to find the tile URL and the sprite/font files to keep offline. */
async function basemapInfo(): Promise<BasemapInfo> {
  const style = await (await fetch(BASEMAP_STYLE_URL)).json();
  const assetUrls = [BASEMAP_STYLE_URL];
  let tileTemplate = '';
  for (const src of Object.values(style.sources) as { type: string; url?: string; tiles?: string[] }[]) {
    if (src.type !== 'vector') continue;
    if (src.tiles?.length) tileTemplate = src.tiles[0];
    else if (src.url) {
      assetUrls.push(src.url);
      const tj = await (await fetch(src.url)).json();
      tileTemplate = tj.tiles[0];
    }
    if (tileTemplate) break;
  }
  if (!tileTemplate) throw new Error('Could not find the map tile address.');
  const sprites: string[] = typeof style.sprite === 'string' ? [style.sprite] : (style.sprite ?? []).map((s: { url: string }) => s.url);
  for (const s of sprites) for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) assetUrls.push(s + suffix);
  if (style.glyphs) {
    const fonts = new Set<string>();
    for (const l of style.layers) {
      const f = l.layout?.['text-font'];
      if (Array.isArray(f) && f.every((x: unknown) => typeof x === 'string')) fonts.add(f.join(','));
    }
    // Latin glyph ranges (labels are shown in English; Japanese characters are drawn with the phone's own font)
    for (const font of fonts)
      for (const range of ['0-255', '256-511', '512-767', '768-1023', '7680-7935', '8192-8447'])
        assetUrls.push(style.glyphs.replace('{fontstack}', font).replace('{range}', range));
  }
  return { tileTemplate, assetUrls };
}

export interface Progress {
  done: number;
  total: number;
  bytes: number;
  failed: number;
}

export async function downloadRegion(
  name: string,
  bbox: BBox,
  maxZoom: number,
  geo: GeoIndex | null,
  onProgress: (p: Progress) => void,
  signal: AbortSignal,
): Promise<OfflineRegion> {
  const info = await basemapInfo();
  const cache = await caches.open(OFFLINE_CACHE);
  const urls = [
    ...info.assetUrls,
    ...tilesFor(bbox, 0, maxZoom, geo).map(([z, x, y]) =>
      info.tileTemplate.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)),
    ),
  ];
  const p: Progress = { done: 0, total: urls.length, bytes: 0, failed: 0 };
  let next = 0;
  async function worker() {
    while (next < urls.length && !signal.aborted) {
      const url = urls[next++];
      try {
        const existing = await cache.match(url);
        if (existing) {
          p.bytes += Number(existing.headers.get('content-length')) || AVG_TILE_KB * 1024;
        } else {
          const res = await fetch(url, { signal });
          if (res.ok || res.status === 204) {
            const body = await res.arrayBuffer();
            p.bytes += body.byteLength;
            await cache.put(url, new Response(body, { status: 200, headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-length': String(body.byteLength) } }));
          } else p.failed++;
        }
      } catch {
        if (!signal.aborted) p.failed++;
      }
      p.done++;
      if (p.done % 20 === 0 || p.done === p.total) onProgress({ ...p });
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  const region: OfflineRegion = {
    id: uid(),
    name,
    bbox,
    minZoom: 0,
    maxZoom,
    tileCount: urls.length - info.assetUrls.length,
    bytes: p.bytes,
    tileTemplate: info.tileTemplate,
    createdAt: Date.now(),
  };
  await db.regions.put(region);
  return region;
}

/** Remove a region's tiles (tiles also used by another downloaded region are kept). */
export async function deleteRegion(region: OfflineRegion, geo: GeoIndex | null) {
  const cache = await caches.open(OFFLINE_CACHE);
  const others = (await db.regions.toArray()).filter((r) => r.id !== region.id);
  const keep = new Set<string>();
  for (const o of others) for (const [z, x, y] of tilesFor(o.bbox, 0, o.maxZoom, geo)) keep.add(`${z}/${x}/${y}`);
  for (const [z, x, y] of tilesFor(region.bbox, 0, region.maxZoom, geo)) {
    if (keep.has(`${z}/${x}/${y}`)) continue;
    await cache.delete(region.tileTemplate.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  }
  await db.regions.delete(region.id);
}

export async function storageInfo() {
  const est = await navigator.storage?.estimate?.();
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  return { usage: est?.usage ?? 0, quota: est?.quota ?? 0, persisted };
}

export async function requestPersistence() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
