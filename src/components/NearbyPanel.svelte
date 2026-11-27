<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/state.svelte';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { currentPosition, distanceKm, formatDistance } from '../lib/travel';
  import { tagIcon, tagLabel } from '../lib/tags';
  import type { LatLng } from '../lib/coords';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  let here = $state<LatLng | null>(null);
  let fromMap = $state(false);
  let status = $state<'want' | 'visited' | 'all'>('want');
  let tag = $state<string | null>(null);
  let locating = $state(true);

  onMount(locate);

  async function locate() {
    locating = true;
    try {
      here = await currentPosition();
      fromMap = false;
    } catch {
      // no location (permission, PC without GPS): measure from the middle of the map instead
      const c = mapRef.map?.getCenter();
      if (c) here = { lat: c.lat, lng: c.lng };
      fromMap = true;
    }
    locating = false;
  }

  const tags = $derived([...new Set(app.places.flatMap((p) => p.tags))].sort());
  const rows = $derived(
    here
      ? app.places
          .filter((p) => (status === 'all' || p.status === status) && (!tag || p.tags.includes(tag)))
          .map((p) => ({ p, km: distanceKm(here!, p) }))
          .sort((a, b) => a.km - b.km)
          .slice(0, 40)
      : [],
  );

  function open(id: string, lat: number, lng: number) {
    app.selectedId = id;
    flyToPlace(lat, lng);
  }
</script>

<Sheet onclose={() => (app.panel = 'none')}>
  {#snippet header()}
    <div>
      <h2>Nearby</h2>
      <div class="muted small">
        {locating ? 'Finding you…' : fromMap ? 'Measured from the middle of the map (your location is not available).' : 'Measured from where you are now.'}
      </div>
    </div>
  {/snippet}

  <div class="bar">
    <div class="seg">
      <button class:on={status === 'want'} onclick={() => (status = 'want')}>Want to go</button>
      <button class:on={status === 'visited'} onclick={() => (status = 'visited')}>Visited</button>
      <button class:on={status === 'all'} onclick={() => (status = 'all')}>All</button>
    </div>
    <button class="btn small" onclick={locate} disabled={locating}><Icon name="locate" size={16} /> Update</button>
  </div>
  {#if tags.length}
    <div class="tags">
      <button class="chip" class:on={!tag} onclick={() => (tag = null)}>Any</button>
      {#each tags as t (t)}
        <button class="chip" class:on={tag === t} onclick={() => (tag = tag === t ? null : t)}>{tagIcon(t)} {tagLabel(t)}</button>
      {/each}
    </div>
  {/if}

  {#if !locating && !rows.length}
    <p class="muted">No places match.</p>
  {/if}
  <ul class="rows">
    {#each rows as { p, km } (p.id)}
      <li>
        <button onclick={() => open(p.id, p.lat, p.lng)}>
          <span class="dist">{formatDistance(km)}</span>
          <span class="name">
            <strong>{p.title}</strong>
            <span class="muted small">{p.tags.map((t) => tagIcon(t)).join(' ')} {app.geo?.index.muniByCode.get(p.muniCode)?.en ?? ''}</span>
          </span>
          <span class="badge {p.status}">{p.status === 'want' ? '★' : '✓'}</span>
        </button>
      </li>
    {/each}
  </ul>
</Sheet>

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .bar .seg {
    box-shadow: none;
    background: var(--paper-2);
  }
  .tags {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 10px 0;
    scrollbar-width: none;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .rows li + li {
    border-top: 1px solid var(--line);
  }
  .rows button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 4px;
    text-align: left;
  }
  .dist {
    width: 64px;
    flex: none;
    font-weight: 700;
    color: var(--blue);
    font-variant-numeric: tabular-nums;
  }
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
</style>
