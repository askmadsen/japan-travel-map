/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// App shell + boundary data: always available offline. Address parameters (?…) don't matter, and every
// page load is answered with the app itself, so links with parameters also open offline.
precacheAndRoute(self.__WB_MANIFEST, { ignoreURLParametersMatching: [/.*/] });
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
cleanupOutdatedCaches();
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const OFFLINE_CACHE = 'map-offline'; // regions you downloaded (see src/lib/offline.ts)

// Map tiles you scrolled past are kept too, up to a limit (oldest are removed first).
const browseTiles = new CacheFirst({
  cacheName: 'map-browse',
  plugins: [new ExpirationPlugin({ maxEntries: 4000, maxAgeSeconds: 60 * 60 * 24 * 60 })],
});
// Style, tile index, icons and fonts: try the network (to get updates). When offline, prefer the copy saved
// together with your downloaded regions (so it matches those tiles), then the last copy seen while browsing.
const ASSET_CACHE = 'map-assets';
async function assetHandler(request: Request): Promise<Response> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(request, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const cache = await caches.open(ASSET_CACHE);
      await cache.put(request, res.clone());
    }
    return res;
  } catch {
    const offline = await caches.match(request, { cacheName: OFFLINE_CACHE });
    if (offline) return offline;
    const seen = await caches.match(request, { cacheName: ASSET_CACHE });
    if (seen) return seen;
    return Response.error();
  }
}

registerRoute(
  ({ url }) => url.hostname === 'tiles.openfreemap.org',
  async (options) => {
    const { request, url } = options;
    const isTile = /\.(pbf|mvt)$/.test(url.pathname);
    if (isTile) {
      const offline = await caches.match(request, { cacheName: OFFLINE_CACHE });
      if (offline) return offline;
      return browseTiles.handle(options);
    }
    return assetHandler(request);
  },
);
