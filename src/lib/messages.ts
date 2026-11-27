import type { LocationCheck } from './geo';
import { formatCoordinates } from './coords';

export function checkMessage(c: LocationCheck): string {
  if (c.ok) return '';
  const swap = c.swapped ? ` Did you swap latitude and longitude? (${formatCoordinates(c.swapped)})` : '';
  if (c.reason === 'outside-bounds') return `These coordinates are not in Japan.${swap}`;
  return `These coordinates are not in Japan. Pins must be on Japanese land.${swap}`;
}

export function formatDate(iso: string) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
