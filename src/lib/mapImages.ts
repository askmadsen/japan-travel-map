import type { Map as MLMap } from 'maplibre-gl';
import { PRESET_TAGS } from './tags';

const PR = 2; // draw at 2x for sharp pins
export const COLORS = {
  visited: '#15803d',
  want: '#2563eb',
  cluster: '#1f2937',
};

/** Image ids: pin-visited, pin-want, pin-visited-food, pin-want-onsen, cluster-12, ... */
export function pinImageId(status: 'visited' | 'want', tag: string) {
  return tag ? `pin-${status}-${tag}` : `pin-${status}`;
}

function drawPin(status: 'visited' | 'want', tag: string): ImageData {
  const w = 36 * PR, h = 48 * PR;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  const color = status === 'visited' ? COLORS.visited : COLORS.want;
  const cx = w / 2, cy = 17 * PR, r = 15 * PR;

  // teardrop
  g.beginPath();
  g.moveTo(cx, h - 2 * PR);
  g.bezierCurveTo(cx - 4 * PR, h - 14 * PR, cx - r, cy + 10 * PR, cx - r, cy);
  g.arc(cx, cy, r, Math.PI, 0);
  g.bezierCurveTo(cx + r, cy + 10 * PR, cx + 4 * PR, h - 14 * PR, cx, h - 2 * PR);
  g.closePath();
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 3 * PR;
  g.shadowOffsetY = 1 * PR;
  if (status === 'visited') {
    g.fillStyle = color;
    g.fill();
  } else {
    // want-to-go: light fill with a thick colored outline (different shape, not only color)
    g.fillStyle = '#dbeafe';
    g.fill();
    g.shadowColor = 'transparent';
    g.lineWidth = 3 * PR;
    g.strokeStyle = color;
    g.stroke();
  }
  g.shadowColor = 'transparent';

  // inner disc
  g.beginPath();
  g.arc(cx, cy, 10 * PR, 0, Math.PI * 2);
  g.fillStyle = status === 'visited' ? '#ffffff' : color;
  g.fill();

  const icon = PRESET_TAGS.find((t) => t.id === tag)?.icon;
  if (icon) {
    g.font = `${12 * PR}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, cx, cy + 1 * PR);
  } else if (status === 'visited') {
    // check mark
    g.strokeStyle = color;
    g.lineWidth = 3 * PR;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - 5 * PR, cy);
    g.lineTo(cx - 1.5 * PR, cy + 4 * PR);
    g.lineTo(cx + 5.5 * PR, cy - 4 * PR);
    g.stroke();
  } else {
    // star
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = (i % 2 === 0 ? 6.5 : 2.8) * PR;
      g.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
    }
    g.closePath();
    g.fill();
  }
  // a want-to-go pin with a tag icon gets a small star badge, a visited one a small check badge
  if (icon) {
    const bx = cx + 10 * PR, by = cy - 10 * PR;
    g.beginPath();
    g.arc(bx, by, 5.5 * PR, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5 * PR;
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `bold ${7 * PR}px system-ui,sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(status === 'visited' ? '✓' : '★', bx, by + 0.5 * PR);
  }
  return g.getImageData(0, 0, w, h);
}

function drawCluster(label: string): ImageData {
  const size = (label.length <= 1 ? 30 : label.length === 2 ? 34 : 40) * PR;
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 2 * PR, 0, Math.PI * 2);
  g.fillStyle = COLORS.cluster;
  g.fill();
  g.lineWidth = 2.5 * PR;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = `600 ${13 * PR}px system-ui,-apple-system,sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, size / 2, size / 2 + 0.5 * PR);
  return g.getImageData(0, 0, size, size);
}

const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

/** Area names, drawn as images so they work offline without map fonts. */
function drawLabel(kind: 'lp' | 'lm', text: string): ImageData {
  const pref = kind === 'lp';
  const label = pref ? text.toUpperCase() : text;
  const font = pref ? `650 ${11 * PR}px ${FONT}` : `500 ${12 * PR}px ${FONT}`;
  const probe = new OffscreenCanvas(1, 1).getContext('2d')!;
  probe.font = font;
  const spacing = pref ? 1.6 * PR : 0;
  const w = Math.ceil(probe.measureText(label).width + spacing * label.length + 10 * PR);
  const h = 20 * PR;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')! as OffscreenCanvasRenderingContext2D & { letterSpacing?: string };
  g.font = font;
  if (spacing) g.letterSpacing = `${spacing}px`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 3.5 * PR;
  g.strokeText(label, w / 2 + spacing / 2, h / 2);
  g.fillStyle = pref ? '#8a817a' : '#4b4540';
  g.fillText(label, w / 2 + spacing / 2, h / 2);
  return g.getImageData(0, 0, w, h);
}

/** Count bubble for a prefecture (or several prefectures merged when zoomed far out). */
function drawPrefBubble(count: string, visited: boolean): ImageData {
  const size = (count.length <= 1 ? 32 : count.length === 2 ? 36 : 42) * PR;
  const pad = 4 * PR;
  const c = new OffscreenCanvas(size + pad * 2, size + pad * 2);
  const g = c.getContext('2d')!;
  const cx = size / 2 + pad, r = size / 2 - 2 * PR;
  g.shadowColor = 'rgba(0,0,0,0.3)';
  g.shadowBlur = 4 * PR;
  g.shadowOffsetY = 1 * PR;
  g.beginPath();
  g.arc(cx, cx, r, 0, Math.PI * 2);
  g.fillStyle = visited ? COLORS.visited : '#ffffff';
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 3 * PR;
  g.strokeStyle = visited ? '#ffffff' : COLORS.want;
  g.stroke();
  g.fillStyle = visited ? '#ffffff' : COLORS.want;
  g.font = `700 ${14 * PR}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(count, cx, cx + 0.5 * PR);
  return g.getImageData(0, 0, size + pad * 2, size + pad * 2);
}

/** Numbered stop of a trip or day-plan route: a coloured circle with the stop number. */
function drawStop(num: string, color: string): ImageData {
  const size = 22 * PR;
  const pad = 3 * PR;
  const c = new OffscreenCanvas(size + pad * 2, size + pad * 2);
  const g = c.getContext('2d')!;
  const cx = size / 2 + pad;
  g.shadowColor = 'rgba(0,0,0,0.3)';
  g.shadowBlur = 3 * PR;
  g.beginPath();
  g.arc(cx, cx, size / 2 - PR, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 2.5 * PR;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = `700 ${(num.length > 1 ? 10 : 12) * PR}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(num, cx, cx + 0.5 * PR);
  return g.getImageData(0, 0, size + pad * 2, size + pad * 2);
}

/**
 * Trip Graph node: a circle split into equal pie slices, one per trip colour, with thin white separators
 * and a white outline. `ring` adds the thin grey ring of a stop that is also the city's centre.
 */
function drawNode(colors: string[], size: number, ring: boolean): ImageData {
  const r = (size / 2) * PR;
  const pad = 4 * PR;
  const dim = Math.ceil(2 * r + 2 * pad);
  const c = new OffscreenCanvas(dim, dim);
  const g = c.getContext('2d')!;
  const cx = dim / 2;
  g.shadowColor = 'rgba(0,0,0,0.3)';
  g.shadowBlur = 3 * PR;
  g.beginPath();
  g.arc(cx, cx, r, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.shadowColor = 'transparent';
  const inner = r - 2 * PR;
  const n = Math.max(colors.length, 1);
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n, a1 = a0 + (2 * Math.PI) / n;
    g.beginPath();
    g.moveTo(cx, cx);
    g.arc(cx, cx, inner, a0, a1);
    g.closePath();
    g.fillStyle = colors[i] ?? '#9ca3af';
    g.fill();
  }
  if (n > 1) {
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.5 * PR;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      g.beginPath();
      g.moveTo(cx, cx);
      g.lineTo(cx + inner * Math.cos(a), cx + inner * Math.sin(a));
      g.stroke();
    }
  }
  if (ring) {
    g.beginPath();
    g.arc(cx, cx, r + 2 * PR, 0, Math.PI * 2);
    g.strokeStyle = '#6b7280';
    g.lineWidth = 2 * PR;
    g.stroke();
  }
  return g.getImageData(0, 0, dim, dim);
}

/** A route photo pin: the thumbnail in a white rounded frame with a small pointer. Added once its thumbnail has loaded. */
export async function addPhotoPin(map: MLMap, id: string, thumb: Blob) {
  const key = `rp|${id}`;
  if (map.hasImage(key)) return;
  const bmp = await createImageBitmap(thumb);
  const s = 40 * PR, border = 3 * PR, tip = 7 * PR;
  const c = new OffscreenCanvas(s, s + tip);
  const g = c.getContext('2d')!;
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 3 * PR;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(0, 0, s, s, 8 * PR);
  g.moveTo(s / 2 - tip, s - 1);
  g.lineTo(s / 2, s + tip - 1);
  g.lineTo(s / 2 + tip, s - 1);
  g.fill();
  g.shadowColor = 'transparent';
  // crop the thumbnail to a square
  const side = Math.min(bmp.width, bmp.height);
  g.save();
  g.beginPath();
  g.roundRect(border, border, s - 2 * border, s - 2 * border, 6 * PR);
  g.clip();
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, border, border, s - 2 * border, s - 2 * border);
  g.restore();
  if (!map.hasImage(key)) map.addImage(key, g.getImageData(0, 0, s, s + tip), { pixelRatio: PR });
}

/** Pins and cluster bubbles are drawn on demand, so the map needs no font downloads for them. */
export function installImageFactory(map: MLMap) {
  const resolve = (id: string) => {
    if (map.hasImage(id)) return;
    let img: ImageData | null = null;
    const m = id.match(/^pin-(visited|want)(?:-(.+))?$/);
    if (m) img = drawPin(m[1] as 'visited' | 'want', m[2] ?? '');
    else if (id.startsWith('cluster-')) img = drawCluster(id.slice(8));
    else if (id.startsWith('lp|') || id.startsWith('lm|')) img = drawLabel(id.slice(0, 2) as 'lp' | 'lm', id.slice(3));
    else if (id.startsWith('stop|')) {
      const [, n, color] = id.split('|');
      img = drawStop(n, color);
    } else if (id.startsWith('gn|')) {
      const [, colors, size, ring] = id.split('|');
      img = drawNode(colors.split(','), Number(size), ring === '1');
    } else if (id.startsWith('pb|')) {
      const [, n, v] = id.split('|');
      img = drawPrefBubble(n, v === '1');
    }
    if (img) map.addImage(id, img, { pixelRatio: PR });
  };
  // MapLibre 6 creates on-demand images through a resolver; the 'styleimagemissing' event alone no
  // longer adds them in time (pins, bubbles and city names stayed invisible with the street basemap).
  const withResolver = map as MLMap & { setMissingStyleImageResolver?: (r: (id: string) => void) => MLMap };
  if (withResolver.setMissingStyleImageResolver) withResolver.setMissingStyleImageResolver(resolve);
  else map.on('styleimagemissing', (e) => resolve(e.id));
}
