<script lang="ts">
  import Fuse from 'fuse.js';
  import { liveQuery } from 'dexie';
  import { db, type Place } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { tagIcon, tagLabel } from '../lib/tags';
  import { blobUrl } from '../lib/photos';
  import { flyToPlace } from '../lib/mapRef';
  import { formatDate } from '../lib/messages';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  let q = $state('');
  let status = $state<'all' | 'visited' | 'want'>('all');
  let pref = $state('');
  let tag = $state('');
  let year = $state('');
  let input: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (matchMedia('(pointer: fine)').matches) input?.focus();
  });

  const idx = $derived(app.geo!.index);
  const rows = $derived(
    app.places.map((p) => {
      const m = idx.muniByCode.get(p.muniCode);
      const visits = app.visits.filter((v) => v.placeId === p.id).map((v) => v.date).sort().reverse();
      return {
        p,
        city: m?.en ?? '',
        cityJa: m?.ja ?? '',
        pref: idx.prefNames.get(p.prefCode) ?? '',
        tagText: p.tags.map(tagLabel).join(' '),
        visits,
      };
    }),
  );
  const fuse = $derived(
    new Fuse(rows, {
      keys: [
        { name: 'p.title', weight: 3 },
        { name: 'p.notes', weight: 1 },
        { name: 'tagText', weight: 1.5 },
        { name: 'city', weight: 1.5 },
        { name: 'cityJa', weight: 1 },
        { name: 'pref', weight: 1.5 },
      ],
      threshold: 0.35,
      ignoreLocation: true,
    }),
  );

  const prefsUsed = $derived([...new Set(app.places.map((p) => p.prefCode))].sort().map((c) => ({ c, n: idx.prefNames.get(c) ?? c })));
  const tagsUsed = $derived([...new Set(app.places.flatMap((p) => p.tags))]);
  const years = $derived([...new Set(app.visits.map((v) => v.date.slice(0, 4)))].sort().reverse());

  const results = $derived.by(() => {
    let list = q.trim() ? fuse.search(q.trim()).map((r) => r.item) : [...rows].sort((a, b) => a.p.title.localeCompare(b.p.title));
    if (status !== 'all') list = list.filter((r) => r.p.status === status);
    if (pref) list = list.filter((r) => r.p.prefCode === pref);
    if (tag) list = list.filter((r) => r.p.tags.includes(tag));
    if (year) list = list.filter((r) => r.visits.some((d) => d.startsWith(year)));
    return list;
  });

  // cover thumbnails, loaded lazily
  let thumbs = $state<Record<string, string>>({});
  $effect(() => {
    const ids = app.places.map((p) => p.coverPhotoId).filter((x): x is string => !!x);
    const sub = liveQuery(() => db.photos.where('id').anyOf(ids).toArray()).subscribe((ps) => {
      const t: Record<string, string> = {};
      for (const ph of ps) t[ph.id] = blobUrl(ph.thumb);
      thumbs = t;
    });
    return () => sub.unsubscribe();
  });

  function open(p: Place) {
    app.panel = 'none';
    app.mode = 'map';
    app.selectedId = p.id;
    flyToPlace(p.lat, p.lng, 14);
  }
</script>

<Sheet onclose={() => (app.panel = 'none')} startFull>
  {#snippet header()}
    <div class="searchbox">
      <Icon name="search" />
      <input bind:this={input} bind:value={q} placeholder="Search your places" type="search" enterkeyhint="search" />
    </div>
  {/snippet}

  <div class="filters">
    <select class="chip" bind:value={status}>
      <option value="all">All places</option>
      <option value="visited">Visited</option>
      <option value="want">Want to go</option>
    </select>
    <select class="chip" bind:value={pref}>
      <option value="">Any prefecture</option>
      {#each prefsUsed as p (p.c)}<option value={p.c}>{p.n}</option>{/each}
    </select>
    {#if tagsUsed.length}
      <select class="chip" bind:value={tag}>
        <option value="">Any tag</option>
        {#each tagsUsed as t (t)}<option value={t}>{tagIcon(t)} {tagLabel(t)}</option>{/each}
      </select>
    {/if}
    {#if years.length}
      <select class="chip" bind:value={year}>
        <option value="">Any year</option>
        {#each years as y (y)}<option value={y}>{y}</option>{/each}
      </select>
    {/if}
  </div>

  {#if !app.places.length}
    <p class="muted empty">You haven't added any places yet. Tap <strong>+</strong> to add your first one.</p>
  {:else if !results.length}
    <p class="muted empty">No places match.</p>
  {:else}
    <p class="muted small">{results.length} place{results.length === 1 ? '' : 's'}</p>
    <ul>
      {#each results as r (r.p.id)}
        <li>
          <button onclick={() => open(r.p)}>
            <div class="img">
              {#if r.p.coverPhotoId && thumbs[r.p.coverPhotoId]}
                <img src={thumbs[r.p.coverPhotoId]} alt="" />
              {:else}
                <span>{tagIcon(r.p.tags[0] ?? '') || (r.p.status === 'visited' ? '✓' : '★')}</span>
              {/if}
            </div>
            <div class="txt">
              <strong>{r.p.title}</strong>
              <span class="muted small">{r.city}, {r.pref}</span>
              <span class="small">
                <span class="badge {r.p.status}">{r.p.status === 'visited' ? 'Visited' : 'Want to go'}</span>
                {#if r.visits[0]}<span class="muted"> {formatDate(r.visits[0])}</span>{/if}
              </span>
            </div>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .searchbox {
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--paper-2);
    border-radius: 999px;
    padding: 0 14px;
    height: 44px;
    color: var(--ink-2);
  }
  .searchbox input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    font-size: 16px;
    min-width: 0;
  }
  .filters {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 4px 0 12px;
  }
  select.chip {
    appearance: none;
    padding-right: 12px;
  }
  .empty {
    text-align: center;
    padding: 30px 10px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li button {
    width: 100%;
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
    text-align: left;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .img {
    width: 64px;
    height: 64px;
    flex: none;
    border-radius: 12px;
    overflow: hidden;
    background: var(--paper-2);
    display: grid;
    place-items: center;
    font-size: 24px;
  }
  .img img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .txt strong {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
