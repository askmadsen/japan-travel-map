import imageCompression from 'browser-image-compression';
import exifr from 'exifr';

export const PHOTO_MAX_PX = 1280;
export const THUMB_MAX_PX = 360;

export interface ProcessedPhoto {
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  takenAt: string | null;
}

/** Read the "date taken" from a photo's EXIF data, as YYYY-MM-DD. */
export async function readTakenDate(file: File): Promise<string | null> {
  try {
    const data = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
    const d: Date | undefined = data?.DateTimeOriginal ?? data?.CreateDate;
    if (d instanceof Date && !isNaN(d.getTime())) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
  } catch {
    /* no EXIF */
  }
  return null;
}

async function dimensions(blob: Blob) {
  const bmp = await createImageBitmap(blob);
  const r = { width: bmp.width, height: bmp.height };
  bmp.close();
  return r;
}

/** Resize a photo to max 1280 px (JPEG) and make a small thumbnail. */
export async function processPhoto(file: File): Promise<ProcessedPhoto> {
  const takenAt = await readTakenDate(file);
  const opts = { useWebWorker: false, fileType: 'image/jpeg', initialQuality: 0.82, preserveExif: false };
  const blob = await imageCompression(file, { ...opts, maxWidthOrHeight: PHOTO_MAX_PX, maxSizeMB: 0.6 });
  const thumb = await imageCompression(blob as File, { ...opts, maxWidthOrHeight: THUMB_MAX_PX, maxSizeMB: 0.05 });
  const { width, height } = await dimensions(blob);
  return { blob, thumb, width, height, takenAt };
}

/** Object URLs for blobs, created on demand and reused. */
const urls = new WeakMap<Blob, string>();
export function blobUrl(b: Blob) {
  let u = urls.get(b);
  if (!u) {
    u = URL.createObjectURL(b);
    urls.set(b, u);
  }
  return u;
}
