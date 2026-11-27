import type { Map as MLMap } from 'maplibre-gl';

/** The single map instance, shared by components. */
export const mapRef: { map: MLMap | null } = { map: null };

export function flyToPlace(lat: number, lng: number, minZoom = 13) {
  const map = mapRef.map;
  if (!map) return;
  const narrow = window.innerWidth < 900;
  map.flyTo({
    center: [lng, lat],
    zoom: Math.max(map.getZoom(), minZoom),
    // keep the pin visible above the bottom sheet (phone) or left of the side panel (PC)
    offset: narrow ? [0, -window.innerHeight * 0.22] : [-200, 0],
    duration: 900,
  });
}
