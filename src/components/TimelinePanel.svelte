<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, type Photo } from '../lib/db';
  import { app, saveSetting } from '../lib/state.svelte';
  import Icon from './Icon.svelte';
  import { flyToPlace } from '../lib/mapRef';
  import { blobUrl } from '../lib/photos';
  import { formatDate } from '../lib/messages';
  import { tripFor } from '../lib/travel';
  import Sheet from './Sheet.svelte';

  let tab = $state<'timeline' | 'photos'>('timeline');
  let year = $state<string>('all');
  let shownVisits = $state(30);
  let shownPhotos = $state(90);

  // photo records hold their images as Blobs; IndexedDB hands them out lazily, so loading all is cheap
  let photos = $state<Photo[]>([]);
  $effect(() => {
    const sub = liveQuery(() => db.photos.toArray()).subscribe((p) => (photos = p));
    return () => sub.unsubscribe();
  });

  const byVisit = $derived.by(() => {
    const m = new Map<string, Photo[]>();
    for (const p of photos) m.set(p.visitId, [...(m.get(p.visitId) ?? []), p]);
    for (const list of m.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return m;
  });
  const placeById = $derived(new Map(app.places.map((p) => [p.id, p])));
  const visitById = $derived(new Map(app.visits.map((v) => [v.id, v])));
  const years = $derived([...new Set(app.visits.map((v) => v.date.slice(0, 4)))].sort().reverse());

  const visits = $derived(
    app.visits
      .filter((v) => placeById.has(v.placeId) && (year === 'all' || v.date.startsWith(year)))
      .sort((a, b) => (app.visitSort === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))),
  );
  function flipSort() {
    app.visitSort = app.visitSort === 'asc' ? 'desc' : 'asc';
    saveSetting('visitSort');
  }
  /** visits grouped by month, in the chosen order */
  const months = $derived.by(() => {
    const out: { key: string; label: string; items: typeof visits }[] = [];
    for (const v of visits.slice(0, shownVisits)) {
      const key = v.date.slice(0, 7);
      if (out[out.length - 1]?.key !== key) {
        const label = new Date(key + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
        out.push({ key, label, items: [] });
      }
      out[out.length - 1].items.push(v);
    }
    return out;
  });
  const wall = $derived(
    photos
      .filter((p) => placeById.has(p.placeId) && (year === 'all' || (visitById.get(p.visitId)?.date ?? '').startsWith(year)))
      .sort((a, b) => (visitById.get(b.visitId)?.date ?? '').localeCompare(visitById.get(a.visitId)?.date ?? '') || a.sortOrder - b.sortOrder),
  );

  function open(placeId: string) {
    const p = placeById.get(placeId);
    if (!p) return;
    app.selectedId = p.id;
    flyToPlace(p.lat, p.lng);
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}
    <div>
      <h2>{tab === 'timeline' ? 'Timeline' : 'Photo wall'}</h2>
      <div class="muted small">{visits.length} visit{visits.length === 1 ? '' : 's'} · {wall.length} photo{wall.length === 1 ? '' : 's'}</div>
    </div>
  {/snippet}

  <div class="bar">
    <div class="seg">
      <button class:on={tab === 'timeline'} onclick={() => (tab = 'timeline')}>Timeline</button>
      <button class:on={tab === 'photos'} onclick={() => (tab = 'photos')}>Photo wall</button>
    </div>
    {#if tab === 'timeline'}
      <button class="btn small" onclick={flipSort}><Icon name="sort" size={15} /> {app.visitSort === 'asc' ? 'Oldest first' : 'Newest first'}</button>
    {/if}
    <select class="input year" bind:value={year} aria-label="Year">
      <option value="all">All years</option>
      {#each years as y (y)}<option value={y}>{y}</option>{/each}
    </select>
  </div>

  {#if tab === 'timeline'}
    {#if !visits.length}<p class="muted">No visits yet. Add a visit to a place, and it appears here.</p>{/if}
    {#each months as m (m.key)}
      <h3>{m.label}</h3>
      {#each m.items as v (v.id)}
        {@const place = placeById.get(v.placeId)!}
        {@const trip = tripFor(v.date, app.trips)}
        {@const ph = byVisit.get(v.id) ?? []}
        <button class="visit" onclick={() => open(v.placeId)}>
          <div class="vhead">
            <span class="date">{formatDate(v.date)}</span>
            {#if trip}<span class="trip" style:background={trip.color}>{trip.name}</span>{/if}
          </div>
          <strong>{place.title}</strong>
          {#if v.note}<span class="muted small">{v.note}</span>{/if}
          {#if ph.length}
            <div class="thumbs">
              {#each ph.slice(0, 6) as p (p.id)}<img src={blobUrl(p.thumb)} alt={p.caption || place.title} loading="lazy" />{/each}
              {#if ph.length > 6}<span class="more">+{ph.length - 6}</span>{/if}
            </div>
          {/if}
        </button>
      {/each}
    {/each}
    {#if visits.length > shownVisits}
      <button class="btn block" onclick={() => (shownVisits += 30)}>Show older visits</button>
    {/if}
  {:else}
    {#if !wall.length}<p class="muted">No photos yet.</p>{/if}
    <div class="wall">
      {#each wall.slice(0, shownPhotos) as p (p.id)}
        <button onclick={() => open(p.placeId)} title={placeById.get(p.placeId)?.title}>
          <img src={blobUrl(p.thumb)} alt={p.caption || placeById.get(p.placeId)?.title || 'Photo'} loading="lazy" />
        </button>
      {/each}
    </div>
    {#if wall.length > shownPhotos}
      <button class="btn block" onclick={() => (shownPhotos += 90)}>Show more photos</button>
    {/if}
  {/if}
</Sheet>

<style>
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .bar .seg { box-shadow: none; background: var(--paper-2); }
  .year { width: auto; padding: 6px 10px; }
  h3 { margin: 18px 0 6px; }
  .visit { width: 100%; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 14px; margin-bottom: 8px; text-align: left; }
  .vhead { display: flex; gap: 8px; align-items: center; }
  .date { font-size: 13px; color: var(--ink-2); font-weight: 600; }
  .trip { color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
  .thumbs { display: flex; gap: 4px; margin-top: 6px; align-items: center; flex-wrap: wrap; }
  .thumbs img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; }
  .more { font-size: 13px; color: var(--ink-2); padding-left: 4px; }
  .wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 4px; margin-top: 10px; }
  .wall button { aspect-ratio: 1; padding: 0; overflow: hidden; border-radius: 6px; }
  .wall img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
