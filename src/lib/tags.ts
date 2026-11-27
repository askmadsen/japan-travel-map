export interface TagDef {
  id: string;
  label: string;
  icon: string;
}

/** Preset tags. Users can also type their own tags (those show without an icon). */
export const PRESET_TAGS: TagDef[] = [
  { id: 'food', label: 'Food', icon: '🍜' },
  { id: 'cafe', label: 'Café', icon: '☕' },
  { id: 'temple', label: 'Temple', icon: '🛕' },
  { id: 'shrine', label: 'Shrine', icon: '⛩️' },
  { id: 'castle', label: 'Castle', icon: '🏯' },
  { id: 'nature', label: 'Nature', icon: '🌲' },
  { id: 'mountain', label: 'Mountain', icon: '⛰️' },
  { id: 'beach', label: 'Beach', icon: '🏖️' },
  { id: 'onsen', label: 'Onsen', icon: '♨️' },
  { id: 'shopping', label: 'Shopping', icon: '🛍️' },
  { id: 'museum', label: 'Museum', icon: '🏛️' },
  { id: 'viewpoint', label: 'Viewpoint', icon: '🌅' },
  { id: 'nightlife', label: 'Nightlife', icon: '🏮' },
  { id: 'hotel', label: 'Stay', icon: '🛏️' },
  { id: 'transport', label: 'Station', icon: '🚉' },
];

const byId = new Map(PRESET_TAGS.map((t) => [t.id, t]));

export function tagLabel(tag: string) {
  return byId.get(tag)?.label ?? tag;
}
export function tagIcon(tag: string) {
  return byId.get(tag)?.icon ?? '';
}
/** The icon shown inside the pin: the first tag that has one. */
export function pinIcon(tags: string[]) {
  for (const t of tags) {
    const i = byId.get(t)?.icon;
    if (i) return t;
  }
  return '';
}
