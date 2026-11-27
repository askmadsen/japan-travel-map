<script lang="ts">
  import { app } from '../lib/state.svelte';
  import { db } from '../lib/db';
  import { storageInfo, formatBytes, requestPersistence } from '../lib/offline';
  import { loadSampleData } from '../lib/sample';
  import Sheet from './Sheet.svelte';

  let storage = $state<{ usage: number; quota: number; persisted: boolean } | null>(null);
  let photoCount = $state(0);
  let loading = $state(false);
  let confirmReset = $state(false);

  /** Deletes all places, visits, photos, trips, lists and day plans on this device (offline maps stay). */
  async function resetAll() {
    await db.transaction('rw', [db.places, db.visits, db.photos, db.trips, db.lists, db.plans, db.deletions], async () => {
      await Promise.all([db.places.clear(), db.visits.clear(), db.photos.clear(), db.trips.clear(), db.lists.clear(), db.plans.clear(), db.deletions.clear()]);
    });
    confirmReset = false;
    app.listFilter = null;
    app.route = null;
    app.notify('All places deleted – the map is empty again');
    refresh();
  }

  async function refresh() {
    storage = await storageInfo();
    photoCount = await db.photos.count();
  }
  $effect(() => {
    refresh();
  });

  async function sample() {
    loading = true;
    await loadSampleData(app.geo!.index);
    loading = false;
    app.panel = 'none';
    app.notify('Sample places added');
  }
  async function protect() {
    const ok = await requestPersistence();
    app.notify(ok ? 'Storage is now protected' : 'The browser did not allow it yet – install the app to your home screen and try again.', ok ? 'info' : 'error');
    refresh();
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}<h2>About & storage</h2>{/snippet}

  <p>
    <strong>Japan Travel Map</strong> – your own map of the places you have visited and want to visit in Japan. Everything you add stays on this device.
  </p>

  <h3>Your data</h3>
  <p class="small">
    {app.places.length} places · {app.visits.length} visits · {photoCount} photos
    {#if storage}<br />Storage used by the app: {formatBytes(storage.usage)}{storage.quota ? ` (available: ${formatBytes(storage.quota)})` : ''}{/if}
  </p>
  {#if storage && !storage.persisted}
    <p class="small muted">The browser may clear app data when the device runs low on space unless storage is protected.</p>
    <button class="btn small" onclick={protect}>Protect my data</button>
  {:else if storage}
    <p class="small muted">Storage is protected from automatic clean-up. Still, export a backup now and then.</p>
  {/if}

  <h3>Try it out</h3>
  <p class="small muted">Adds 18 example places across Japan with generated sample photos. You can delete them one by one afterwards.</p>
  <button class="btn small" onclick={sample} disabled={loading}>{loading ? 'Adding…' : 'Load sample places'}</button>

  <h3>Start over</h3>
  <p class="small muted">Deletes every place, visit, photo, trip, list and day plan on this device, e.g. after trying the sample places. Downloaded offline maps are kept. Other devices are not affected; export a backup first if you might want the data back.</p>
  {#if confirmReset}
    <div class="row">
      <button class="btn small danger" onclick={resetAll}>Yes, delete everything</button>
      <button class="btn small" onclick={() => (confirmReset = false)}>No</button>
    </div>
  {:else}
    <button class="btn small danger" onclick={() => (confirmReset = true)} disabled={!app.places.length}>Delete all places…</button>
  {/if}

  <h3>Credits</h3>
  <ul class="small muted">
    <li>Map: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></li>
    <li>Boundaries: 「国土数値情報（行政区域データ）」 (MLIT), processed by SmartNews Media Research Institute, simplified</li>
    <li>Romanised place names: <a href="https://github.com/geolonia/japanese-addresses" target="_blank" rel="noopener">geolonia/japanese-addresses</a></li>
    <li>Other countries: Natural Earth</li>
    <li>Open source (MIT license)</li>
  </ul>
</Sheet>

<style>
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  ul {
    padding-left: 18px;
    line-height: 1.6;
  }
  a {
    color: var(--blue);
  }
</style>
