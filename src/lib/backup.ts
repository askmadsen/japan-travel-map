import { Zip, ZipPassThrough, Unzip, UnzipPassThrough, UnzipInflate, strToU8, strFromU8 } from 'fflate';
import {
  db, getSetting, setSetting, type DailyRoute, type DayPlan, type Deletion, type Photo, type Place, type PlaceList, type RoutePhoto, type Trip, type Visit,
} from './db';

const FORMAT = 'japan-travel-map-backup';
/** 1: places, visits, photos. 2: also trips, lists and day plans. 3: also daily routes and their photos. Older files still import. */
const VERSION = 3;

type PhotoMeta = Omit<Photo, 'blob' | 'thumb'> & { hasFile: boolean };
type RoutePhotoMeta = Omit<RoutePhoto, 'blob' | 'thumb'> & { hasFile: boolean };

interface Manifest {
  format: typeof FORMAT;
  version: number;
  exportedAt: number;
  places: Place[];
  visits: Visit[];
  photos: PhotoMeta[];
  deletions: Deletion[];
  trips?: Trip[];
  lists?: PlaceList[];
  plans?: DayPlan[];
  routes?: DailyRoute[];
  routePhotos?: RoutePhotoMeta[];
}

export type ExportMode = 'all' | 'new' | 'none';

/**
 * Create a single .zip with everything:
 *   manifest.json            places, visits, photo info, deletions
 *   photos/<id>.jpg          photos (all, only new since the last export, or none)
 *   thumbs/<id>.jpg          their thumbnails
 * Photos are stored without re-compression (they are already JPEGs).
 */
export async function exportBackup(mode: ExportMode, onProgress?: (done: number, total: number) => void): Promise<File> {
  const [places, visits, deletions, trips, lists, plans, routes, routePhotoRows] = await Promise.all([
    db.places.toArray(), db.visits.toArray(), db.deletions.toArray(), db.trips.toArray(), db.lists.toArray(), db.plans.toArray(),
    db.routes.toArray(), db.routePhotos.toArray(),
  ]);
  const lastExport = await getSetting<number>('lastExportAt', 0);
  const photoRows: Photo[] = [];
  await db.photos.each((p) => {
    photoRows.push(p);
  });
  const include = (p: Photo) => mode === 'all' || (mode === 'new' && p.updatedAt > lastExport);
  const photos: PhotoMeta[] = photoRows.map(({ blob: _b, thumb: _t, ...meta }) => ({ ...meta, hasFile: include({ ...meta, blob: _b, thumb: _t }) }));
  const includeRoute = (p: RoutePhoto) => mode === 'all' || (mode === 'new' && p.updatedAt > lastExport);
  const routePhotos: RoutePhotoMeta[] = routePhotoRows.map(({ blob: _b, thumb: _t, ...meta }) => ({ ...meta, hasFile: includeRoute({ ...meta, blob: _b, thumb: _t }) }));
  const manifest: Manifest = { format: FORMAT, version: VERSION, exportedAt: Date.now(), places, visits, photos, deletions, trips, lists, plans, routes, routePhotos };

  const parts: Uint8Array[] = [];
  let finished!: () => void;
  let failed!: (e: unknown) => void;
  const done = new Promise<void>((res, rej) => {
    finished = res;
    failed = rej;
  });
  const zip = new Zip((err, chunk, final) => {
    if (err) return failed(err);
    parts.push(chunk);
    if (final) finished();
  });
  const add = (name: string, data: Uint8Array) => {
    const f = new ZipPassThrough(name);
    zip.add(f);
    f.push(data, true);
  };
  add('manifest.json', strToU8(JSON.stringify(manifest)));
  const withFiles = photoRows.filter(include);
  let i = 0;
  for (const p of withFiles) {
    add(`photos/${p.id}.jpg`, new Uint8Array(await p.blob.arrayBuffer()));
    add(`thumbs/${p.id}.jpg`, new Uint8Array(await p.thumb.arrayBuffer()));
    onProgress?.(++i, withFiles.length);
  }
  for (const p of routePhotoRows.filter(includeRoute)) {
    add(`routephotos/${p.id}.jpg`, new Uint8Array(await p.blob.arrayBuffer()));
    add(`routethumbs/${p.id}.jpg`, new Uint8Array(await p.thumb.arrayBuffer()));
  }
  zip.end();
  await done;
  await setSetting('lastExportAt', manifest.exportedAt);

  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const suffix = mode === 'none' ? '-no-photos' : mode === 'new' ? '-new-photos' : '';
  return new File(parts as BlobPart[], `japan-travel-map-${stamp}${suffix}.zip`, { type: 'application/zip' });
}

/** Share on the phone (Android share sheet), or download on a PC. */
export async function shareOrDownload(file: File) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
      // fall through to download (e.g. file too large to share)
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'downloaded';
}

export interface ImportSummary {
  placesAdded: number;
  placesUpdated: number;
  othersAdded: number;
  visitsAdded: number;
  photosAdded: number;
  photosMissing: number;
  deleted: number;
}

/** Merge a backup into this device. Newest edit wins; nothing is wiped. */
export async function importBackup(file: File, onProgress?: (fraction: number) => void): Promise<ImportSummary> {
  const files = new Map<string, Uint8Array>();
  await new Promise<void>((resolve, reject) => {
    const unzip = new Unzip((entry) => {
      const chunks: Uint8Array[] = [];
      entry.ondata = (err, data, final) => {
        if (err) return reject(err);
        chunks.push(data);
        if (final) files.set(entry.name, concat(chunks));
      };
      entry.start();
    });
    unzip.register(UnzipPassThrough);
    unzip.register(UnzipInflate);
    const reader = file.stream().getReader();
    let read = 0;
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            unzip.push(new Uint8Array(0), true);
            break;
          }
          read += value.byteLength;
          unzip.push(value);
          onProgress?.(read / file.size);
        }
        resolve();
      } catch (e) {
        reject(e);
      }
    })();
  });

  const raw = files.get('manifest.json');
  if (!raw) throw new Error('This file is not a Japan Travel Map backup.');
  const m = JSON.parse(strFromU8(raw)) as Manifest;
  if (m.format !== FORMAT) throw new Error('This file is not a Japan Travel Map backup.');
  if (m.version > VERSION) throw new Error('This backup was made by a newer version of the app. Update the app first.');

  const s: ImportSummary = { placesAdded: 0, placesUpdated: 0, othersAdded: 0, visitsAdded: 0, photosAdded: 0, photosMissing: 0, deleted: 0 };
  const tables = {
    place: db.places, visit: db.visits, photo: db.photos, trip: db.trips, list: db.lists, plan: db.plans, route: db.routes, routePhoto: db.routePhotos,
  } as const;
  await db.transaction('rw', [db.places, db.visits, db.photos, db.deletions, db.trips, db.lists, db.plans, db.routes, db.routePhotos], async () => {
    // 1. deletions made on the other device
    for (const d of m.deletions) {
      const table = tables[d.kind] as unknown as typeof db.places;
      const local = (await table.get(d.id)) as { updatedAt: number } | undefined;
      if (local && local.updatedAt <= d.deletedAt) {
        await table.delete(d.id);
        s.deleted++;
      }
      const known = await db.deletions.get(d.id);
      if (!known || known.deletedAt < d.deletedAt) await db.deletions.put(d);
    }
    const deletedAt = new Map((await db.deletions.toArray()).map((d) => [d.id, d.deletedAt]));
    const wasDeleted = (id: string, updatedAt: number) => (deletedAt.get(id) ?? -1) >= updatedAt;

    // 2. places and visits: newest edit wins
    for (const p of m.places) {
      if (wasDeleted(p.id, p.updatedAt)) continue;
      const local = await db.places.get(p.id);
      if (!local) {
        await db.places.put(p);
        s.placesAdded++;
      } else if (p.updatedAt > local.updatedAt) {
        await db.places.put(p);
        s.placesUpdated++;
      }
    }
    for (const v of m.visits) {
      if (wasDeleted(v.id, v.updatedAt)) continue;
      const local = await db.visits.get(v.id);
      if (!local) s.visitsAdded++;
      if (!local || v.updatedAt > local.updatedAt) await db.visits.put(v);
    }

    // trips, lists and day plans (backup version 2): newest edit wins
    for (const [rows, table] of [[m.trips, db.trips], [m.lists, db.lists], [m.plans, db.plans], [m.routes, db.routes]] as const) {
      for (const r of (rows ?? []) as { id: string; updatedAt: number }[]) {
        if (wasDeleted(r.id, r.updatedAt)) continue;
        const local = (await (table as typeof db.trips).get(r.id)) as { updatedAt: number } | undefined;
        if (!local) s.othersAdded++;
        if (!local || r.updatedAt > local.updatedAt) await (table as typeof db.trips).put(r as Trip);
      }
    }

    // 3. photos
    for (const meta of m.photos) {
      if (wasDeleted(meta.id, meta.updatedAt)) continue;
      const local = await db.photos.get(meta.id);
      const { hasFile: _h, ...info } = meta;
      if (local) {
        if (meta.updatedAt > local.updatedAt) await db.photos.update(meta.id, { caption: info.caption, sortOrder: info.sortOrder, visitId: info.visitId, updatedAt: info.updatedAt });
        continue;
      }
      const img = files.get(`photos/${meta.id}.jpg`);
      const thumb = files.get(`thumbs/${meta.id}.jpg`);
      if (!img || !thumb) {
        s.photosMissing++;
        continue;
      }
      await db.photos.put({
        ...info,
        blob: new Blob([img as BlobPart], { type: 'image/jpeg' }),
        thumb: new Blob([thumb as BlobPart], { type: 'image/jpeg' }),
      });
      s.photosAdded++;
    }

    // 4. photos on daily routes (backup version 3)
    for (const meta of m.routePhotos ?? []) {
      if (wasDeleted(meta.id, meta.updatedAt)) continue;
      const local = await db.routePhotos.get(meta.id);
      const { hasFile: _h, ...info } = meta;
      if (local) {
        if (meta.updatedAt > local.updatedAt) await db.routePhotos.update(meta.id, { caption: info.caption, lat: info.lat, lng: info.lng, distanceAlongM: info.distanceAlongM, updatedAt: info.updatedAt });
        continue;
      }
      const img = files.get(`routephotos/${meta.id}.jpg`);
      const thumb = files.get(`routethumbs/${meta.id}.jpg`);
      if (!img || !thumb) {
        s.photosMissing++;
        continue;
      }
      await db.routePhotos.put({ ...info, blob: new Blob([img as BlobPart], { type: 'image/jpeg' }), thumb: new Blob([thumb as BlobPart], { type: 'image/jpeg' }) });
      s.photosAdded++;
    }
  });
  return s;
}

function concat(chunks: Uint8Array[]) {
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
