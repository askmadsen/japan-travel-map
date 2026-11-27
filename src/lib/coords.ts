export interface LatLng {
  lat: number;
  lng: number;
}

export type ParseResult = { ok: true; value: LatLng } | { ok: false; error: string; swapped?: LatLng };

const DMS_PART =
  /(-?\d+(?:\.\d+)?)\s*[°º˚d]\s*(?:(\d+(?:\.\d+)?)\s*['′’m]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:["″”]|''|s)\s*)?([NSEW])?/gi;

/**
 * Parse coordinates typed or pasted by the user. Accepts:
 *  - "35.6595, 139.7005" / "35.6595 139.7005" / "35,6595; 139,7005" is NOT accepted (ambiguous)
 *  - "N35.6595 E139.7005" / "35.6595N 139.7005E"
 *  - degrees-minutes-seconds: 35°39'34.2"N 139°42'01.8"E
 *  - a Google Maps URL containing "@lat,lng" or "q=lat,lng"
 */
export function parseCoordinates(input: string): ParseResult {
  const text = input.trim();
  if (!text) return { ok: false, error: 'Enter latitude and longitude, e.g. 35.6595, 139.7005' };

  // Google Maps URLs
  const url = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ?? text.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (url) return validate(Number(url[1]), Number(url[2]));

  // Degrees / minutes / seconds
  if (/[°º˚]/.test(text)) {
    const parts = [...text.matchAll(DMS_PART)];
    if (parts.length === 2) {
      const vals = parts.map((m) => {
        let v = Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600;
        const hemi = (m[4] ?? '').toUpperCase();
        if (Number(m[1]) < 0 || hemi === 'S' || hemi === 'W') v = -v;
        return { v, hemi };
      });
      let [a, b] = vals;
      if (a.hemi === 'E' || a.hemi === 'W' || b.hemi === 'N' || b.hemi === 'S') [a, b] = [b, a];
      return validate(a.v, b.v);
    }
    return { ok: false, error: 'Could not read the degrees/minutes/seconds. Example: 35°39\'34"N 139°42\'02"E' };
  }

  // Decimal degrees, optional N/S/E/W letters before or after
  const dec = [...text.matchAll(/([NSEW])?\s*(-?\d+(?:\.\d+)?)\s*([NSEW])?/gi)].filter((m) => m[2] !== undefined);
  if (dec.length === 2) {
    const vals = dec.map((m) => {
      const hemi = ((m[1] ?? m[3]) || '').toUpperCase();
      let v = Number(m[2]);
      if (hemi === 'S' || hemi === 'W') v = -Math.abs(v);
      return { v, hemi };
    });
    let [a, b] = vals;
    if (a.hemi === 'E' || a.hemi === 'W' || b.hemi === 'N' || b.hemi === 'S') [a, b] = [b, a];
    return validate(a.v, b.v);
  }

  return { ok: false, error: 'Could not read these coordinates. Use the format: 35.6595, 139.7005' };
}

function validate(lat: number, lng: number): ParseResult {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ok: false, error: 'These are not valid numbers.' };
  if (lat < -90 || lat > 90) {
    const swapped = Math.abs(lng) <= 90 ? { lat: lng, lng: lat } : undefined;
    return { ok: false, error: 'Latitude must be between -90 and 90.', swapped };
  }
  if (lng < -180 || lng > 180) return { ok: false, error: 'Longitude must be between -180 and 180.' };
  return { ok: true, value: { lat, lng } };
}

export function formatCoordinates(p: LatLng): string {
  return `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
}
