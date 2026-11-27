<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, type OfflineRegion } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { mapRef } from '../lib/mapRef';
  import {
    PRESET_REGIONS,
    estimate,
    formatBytes,
    downloadRegion,
    deleteRegion,
    storageInfo,
    requestPersistence,
    type BBox,
    type Progress,
  } from '../lib/offline';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  const ZOOMS = [
    { z: 8, label: 'Overview (zoom 8)' },
    { z: 10, label: 'Cities (zoom 10)' },
    { z: 12, label: 'Neighbourhoods (zoom 12)' },
    { z: 13, label: 'Streets (zoom 13)' },
    { z: 14, label: 'Full detail (zoom 14)' },
  ];

  let regionId = $state('kansai');
  let maxZoom = $state(12);
  let regions = $state<OfflineRegion[]>([]);
  let progress = $state<Progress | null>(null);
  let ctrl: AbortController | null = null;
  let storage = $state<{ usage: number; quota: number; persisted: boolean } | null>(null);

  $effect(() => {
    const sub = liveQuery(() => db.regions.orderBy('id').toArray()).subscribe((r) => (regions = r.sort((a, b) => b.createdAt - a.createdAt)));
    return () => sub.unsubscribe();
  });
  async function refreshStorage() {
    storage = await storageInfo();
  }
  $effect(() => {
    refreshStorage();
  });

  function selectedBox(): { name: string; bbox: BBox } {
    if (regionId === 'view' && mapRef.map) {
      const b = mapRef.map.getBounds();
      return { name: 'Area on screen', bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] };
    }
    const r = PRESET_REGIONS.find((x) => x.id === regionId)!;
    return { name: r.name, bbox: r.bbox };
  }
  const est = $derived.by(() => {
    void regionId;
    void maxZoom;
    const { bbox } = selectedBox();
    return estimate(bbox, regionId === 'japan' ? Math.min(maxZoom, 8) : maxZoom, app.geo!.index);
  });

  async function start() {
    const { name, bbox } = selectedBox();
    const z = regionId === 'japan' ? Math.min(maxZoom, 8) : maxZoom;
    ctrl = new AbortController();
    progress = { done: 0, total: est.count, bytes: 0, failed: 0 };
    await requestPersistence();
    try {
      const r = await downloadRegion(`${name} · zoom ${z}`, bbox, z, app.geo!.index, (p) => (progress = p), ctrl.signal);
      app.notify(`Downloaded ${r.name} (${formatBytes(r.bytes)})`);
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') app.notify('Download cancelled');
      else app.notify('Download failed. Check your internet connection and try again.', 'error');
    }
    progress = null;
    ctrl = null;
    refreshStorage();
  }
  async function remove(r: OfflineRegion) {
    await deleteRegion(r, app.geo!.index);
    refreshStorage();
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}<h2>Offline maps</h2>{/snippet}

  <p class="muted small">
    Your places, photos and the outline of Japan always work offline. Street-level map detail is downloaded per region, so you only store what you
    need before a trip. Areas of sea are skipped to save space.
  </p>

  <label class="field">
    <span>Region</span>
    <select class="input" bind:value={regionId} disabled={!!progress}>
      {#each PRESET_REGIONS as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
      <option value="view">Area currently on screen</option>
    </select>
  </label>
  <label class="field">
    <span>Detail</span>
    <select class="input" bind:value={maxZoom} disabled={!!progress || regionId === 'japan'}>
      {#each ZOOMS as z (z.z)}<option value={z.z}>{z.label}</option>{/each}
    </select>
    {#if regionId === 'japan'}<span class="muted small">All of Japan is limited to overview detail (zoom 8).</span>{/if}
  </label>

  <div class="estimate">
    About <strong>{formatBytes(est.bytes)}</strong> · {est.count.toLocaleString('en')} map tiles
    <span class="muted small">(estimate)</span>
  </div>

  {#if progress}
    <div class="progress">
      <div class="bar"><div style:width="{(progress.done / Math.max(progress.total, 1)) * 100}%"></div></div>
      <span class="small muted">{progress.done.toLocaleString('en')} / {progress.total.toLocaleString('en')} · {formatBytes(progress.bytes)}{progress.failed ? ` · ${progress.failed} failed` : ''}</span>
      <button class="btn small" onclick={() => ctrl?.abort()}>Cancel</button>
    </div>
  {:else}
    {#if est.tooBig}<p class="error-box">That is too much for one download. Choose less detail or a smaller region.</p>{/if}
    <button class="btn primary block" onclick={start} disabled={!navigator.onLine || est.tooBig}>
      <Icon name="download" size={18} /> Download
    </button>
    {#if !navigator.onLine}<p class="muted small">You are offline. Connect to the internet to download maps.</p>{/if}
  {/if}

  <h3>Downloaded</h3>
  {#if regions.length}
    <ul>
      {#each regions as r (r.id)}
        <li>
          <div>
            <strong>{r.name}</strong>
            <span class="muted small">{formatBytes(r.bytes)} · {new Date(r.createdAt).toLocaleDateString('en-GB')}</span>
          </div>
          <button class="btn small danger" onclick={() => remove(r)}><Icon name="trash" size={15} /> Delete</button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted small">Nothing downloaded yet. Map areas you have looked at recently are also kept for a while.</p>
  {/if}

  {#if storage}
    <h3>Storage on this device</h3>
    <p class="small">
      Using {formatBytes(storage.usage)}{storage.quota ? ` of ${formatBytes(storage.quota)} available` : ''}.
      {#if storage.persisted}<span class="muted">Protected from automatic clean-up.</span>{:else}<span class="muted">Not yet protected from automatic clean-up – it will be requested when you add places or download maps.</span>{/if}
    </p>
  {/if}
</Sheet>

<style>
  .estimate {
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--paper-2);
    margin-bottom: 12px;
  }
  .progress {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
  }
  .bar {
    width: 100%;
    height: 8px;
    border-radius: 4px;
    background: var(--line);
    overflow: hidden;
  }
  .bar div {
    height: 100%;
    background: var(--red);
    transition: width 0.3s;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 0;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  li div {
    display: flex;
    flex-direction: column;
  }
</style>
