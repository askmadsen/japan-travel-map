import { db, uid, type Place, type Photo, type Visit } from './db';
import type { GeoIndex } from './geo';

/** Demo content, so new users can see what a filled-in map looks like. Photos are generated drawings. */
const SAMPLE: {
  title: string;
  lat: number;
  lng: number;
  status: 'visited' | 'want';
  tags: string[];
  notes: string;
  visits?: { date: string; photos: number; note?: string }[];
}[] = [
  { title: 'Fushimi Inari Taisha', lat: 34.9671, lng: 135.7727, status: 'visited', tags: ['shrine', 'viewpoint'], notes: 'Thousands of red torii gates. Went early in the morning to avoid the crowds – walked all the way to the top.', visits: [{ date: '2024-04-08', photos: 4, note: 'Cherry blossom season' }, { date: '2026-03-21', photos: 3, note: 'Second time, with friends' }] },
  { title: 'Kinkaku-ji', lat: 35.0394, lng: 135.7292, status: 'visited', tags: ['temple'], notes: 'The Golden Pavilion. Best light in the afternoon.', visits: [{ date: '2024-04-09', photos: 3 }] },
  { title: 'Dotonbori', lat: 34.6687, lng: 135.5013, status: 'visited', tags: ['food', 'nightlife'], notes: 'Takoyaki and okonomiyaki everywhere. Go after dark for the neon signs.', visits: [{ date: '2024-04-11', photos: 5 }] },
  { title: 'Osaka Castle', lat: 34.6873, lng: 135.5262, status: 'visited', tags: ['castle'], notes: '', visits: [{ date: '2024-04-12', photos: 2 }] },
  { title: 'Nara Park', lat: 34.6851, lng: 135.843, status: 'visited', tags: ['nature'], notes: 'The deer bow if you bow first.', visits: [{ date: '2024-04-10', photos: 3 }] },
  { title: 'Shibuya Crossing', lat: 35.6595, lng: 139.7005, status: 'visited', tags: ['viewpoint', 'shopping'], notes: 'View from Shibuya Sky at sunset is amazing.', visits: [{ date: '2024-04-02', photos: 3 }, { date: '2026-03-15', photos: 2 }] },
  { title: 'Senso-ji', lat: 35.7148, lng: 139.7967, status: 'visited', tags: ['temple'], notes: 'Nakamise street snacks on the way in.', visits: [{ date: '2024-04-03', photos: 3 }] },
  { title: 'Chureito Pagoda', lat: 35.5011, lng: 138.8017, status: 'visited', tags: ['viewpoint'], notes: 'Classic Mt Fuji view. ~400 steps up.', visits: [{ date: '2024-04-05', photos: 4 }] },
  { title: 'Hakone Yumoto', lat: 35.2329, lng: 139.1067, status: 'visited', tags: ['onsen'], notes: 'Day-trip onsen, stayed in a ryokan.', visits: [{ date: '2024-04-06', photos: 2 }] },
  { title: 'Itsukushima Shrine', lat: 34.2959, lng: 132.3199, status: 'visited', tags: ['shrine'], notes: 'The floating torii – check the tide times.', visits: [{ date: '2026-03-25', photos: 3 }] },
  { title: 'Hiroshima Peace Memorial', lat: 34.3955, lng: 132.4536, status: 'visited', tags: ['museum'], notes: '', visits: [{ date: '2026-03-24', photos: 2 }] },
  { title: 'Shirakawa-go', lat: 36.2578, lng: 136.9063, status: 'want', tags: ['nature'], notes: 'Go in winter for the snow-covered houses.' },
  { title: 'Otaru Canal', lat: 43.1977, lng: 140.9944, status: 'want', tags: ['viewpoint'], notes: '' },
  { title: 'Nikko Toshogu', lat: 36.758, lng: 139.5989, status: 'want', tags: ['shrine'], notes: '' },
  { title: 'Kumamoto Castle', lat: 32.8061, lng: 130.7058, status: 'want', tags: ['castle'], notes: '' },
  { title: 'Yakushima', lat: 30.3581, lng: 130.5286, status: 'want', tags: ['nature', 'mountain'], notes: 'Hike to Jomon Sugi – needs a full day.' },
  { title: 'Churaumi Aquarium', lat: 26.6943, lng: 127.8779, status: 'want', tags: ['museum'], notes: '' },
  { title: 'Kabira Bay', lat: 24.4543, lng: 124.1452, status: 'want', tags: ['beach'], notes: 'Ishigaki island.' },
];

const PALETTES = [
  ['#fde68a', '#f97316', '#7c2d12'],
  ['#bae6fd', '#38bdf8', '#0c4a6e'],
  ['#fbcfe8', '#f472b6', '#831843'],
  ['#bbf7d0', '#22c55e', '#14532d'],
  ['#ddd6fe', '#8b5cf6', '#3b0764'],
  ['#fecaca', '#ef4444', '#450a0a'],
];

async function samplePhoto(seed: number, label: string): Promise<{ blob: Blob; thumb: Blob; w: number; h: number }> {
  const w = 1280, h = 853;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  const [sky1, sky2, ground] = PALETTES[seed % PALETTES.length];
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky1);
  grad.addColorStop(1, sky2);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.arc(200 + ((seed * 137) % 880), 180 + ((seed * 53) % 120), 70, 0, Math.PI * 2);
  g.fill();
  // mountains
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = ground;
    g.globalAlpha = 0.35 + layer * 0.3;
    g.beginPath();
    g.moveTo(0, h);
    const base = h * (0.55 + layer * 0.13);
    for (let x = 0; x <= w; x += 80) g.lineTo(x, base - Math.abs(Math.sin((x + seed * 97 + layer * 300) / 210)) * (160 - layer * 40));
    g.lineTo(w, h);
    g.fill();
  }
  g.globalAlpha = 1;
  // a torii gate silhouette
  if (seed % 2 === 0) {
    g.fillStyle = '#b91c1c';
    const x = 760 + ((seed * 31) % 200), y = 420;
    g.fillRect(x, y, 26, 320);
    g.fillRect(x + 230, y, 26, 320);
    g.fillRect(x - 50, y - 40, 360, 34);
    g.fillRect(x - 20, y + 30, 300, 22);
  }
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, h - 70, w, 70);
  g.fillStyle = '#fff';
  g.font = '600 34px system-ui, sans-serif';
  g.fillText(label, 32, h - 24);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
  const t = new OffscreenCanvas(360, 240);
  t.getContext('2d')!.drawImage(c, 0, 0, 360, 240);
  const thumb = await t.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  return { blob, thumb, w, h };
}

export async function loadSampleData(geo: GeoIndex) {
  const now = Date.now();
  let seed = 1;
  for (const s of SAMPLE) {
    const check = geo.check(s);
    if (!check.ok) continue;
    const placeId = uid();
    const visits: Visit[] = [];
    const photos: Photo[] = [];
    for (const v of s.visits ?? []) {
      const visitId = uid();
      visits.push({ id: visitId, placeId, date: v.date, note: v.note ?? '', updatedAt: now });
      for (let i = 0; i < v.photos; i++) {
        const img = await samplePhoto(seed++, `${s.title} · sample photo ${i + 1}`);
        photos.push({ id: uid(), placeId, visitId, blob: img.blob, thumb: img.thumb, width: img.w, height: img.h, takenAt: v.date, caption: '', sortOrder: i, updatedAt: now });
      }
    }
    const place: Place = {
      id: placeId,
      title: s.title,
      lat: s.lat,
      lng: s.lng,
      status: s.status,
      notes: s.notes,
      tags: s.tags,
      link: '',
      coverPhotoId: photos[0]?.id ?? null,
      prefCode: check.area.prefCode,
      muniCode: check.area.muniCode,
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', db.places, db.visits, db.photos, async () => {
      await db.places.put(place);
      await db.visits.bulkPut(visits);
      await db.photos.bulkPut(photos);
    });
  }
}
