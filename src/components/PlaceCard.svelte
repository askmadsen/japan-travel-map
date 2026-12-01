<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, uid, type Photo } from '../lib/db';
  import { app, saveSetting } from '../lib/state.svelte';
  import { tagIcon, tagLabel } from '../lib/tags';
  import { formatDate } from '../lib/messages';
  import { orderPhotos } from '../lib/travel';
  import Sheet from './Sheet.svelte';
  import PhotoCarousel from './PhotoCarousel.svelte';
  import Icon from './Icon.svelte';

  const place = $derived(app.selected!);
  const visits = $derived(app.visits.filter((v) => v.placeId === place.id).sort((a, b) => b.date.localeCompare(a.date)));
  const area = $derived(app.geo?.index.muniByCode.get(place.muniCode));
  const prefName = $derived(app.geo?.index.prefNames.get(place.prefCode) ?? '');

  let photos = $state<Photo[]>([]);
  $effect(() => {
    const id = place.id;
    const sub = liveQuery(() => db.photos.where('placeId').equals(id).toArray()).subscribe((p) => (photos = p));
    return () => sub.unsubscribe();
  });

  let visitFilter = $state<string>('all');
  $effect(() => {
    void place.id;
    visitFilter = 'all';
  });

  /** the slider: oldest photo first (the cover photo leads when all photos are shown) */
  const shown = $derived(
    orderPhotos(
      photos.filter((p) => visitFilter === 'all' || p.visitId === visitFilter),
      visits,
      visitFilter === 'all' ? place.coverPhotoId : null,
    ),
  );
  const visitsOldestFirst = $derived([...visits].reverse());
  /** the Visits list, in the order chosen with the Oldest/Newest toggle (saved) */
  const visitList = $derived(app.visitSort === 'asc' ? visitsOldestFirst : visits);
  function flipSort() {
    app.visitSort = app.visitSort === 'asc' ? 'desc' : 'asc';
    saveSetting('visitSort');
  }

  async function togglePlan(planId: string) {
    const plan = app.plans.find((p) => p.id === planId);
    if (!plan) return;
    const ids = plan.placeIds.includes(place.id) ? plan.placeIds.filter((x) => x !== place.id) : [...plan.placeIds, place.id];
    await db.plans.update(planId, { placeIds: ids, updatedAt: Date.now() });
  }

  /** Quick check-in: a visit dated today, the place marked visited, then straight to adding photos. */
  async function checkIn() {
    const id = uid();
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    await db.visits.put({ id, placeId: place.id, date: today, note: '', updatedAt: now });
    await db.places.update(place.id, { status: 'visited', updatedAt: now });
    app.notify(`Checked in at ${place.title}`);
    app.visitEdit = { placeId: place.id, visitId: id };
  }

  async function toggleList(listId: string) {
    const list = app.lists.find((l) => l.id === listId);
    if (!list) return;
    const ids = list.placeIds.includes(place.id) ? list.placeIds.filter((x) => x !== place.id) : [...list.placeIds, place.id];
    await db.lists.update(listId, { placeIds: ids, updatedAt: Date.now() });
  }

  const gmaps = $derived(`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`);
  const photoCount = (visitId: string) => photos.filter((p) => p.visitId === visitId).length;
</script>

<Sheet onclose={() => (app.selectedId = null)}>
  {#snippet header()}
    <div class="head">
      <span class="badge {place.status}">
        {#if place.status === 'visited'}<Icon name="check" size={13} /> Visited{:else}<Icon name="star" size={12} /> Want to go{/if}
      </span>
      <h2>{place.title}</h2>
      <div class="muted small">{area?.en ?? ''}{area ? ', ' : ''}{prefName} · <span lang="ja">{area?.ja ?? ''}</span></div>
    </div>
  {/snippet}

  {#if shown.length}
    <PhotoCarousel photos={shown} {visits} />
  {:else if place.status === 'visited' || visits.length}
    <button class="empty-photos" onclick={() => (app.visitEdit = { placeId: place.id, visitId: visits[0]?.id ?? null })}>
      <Icon name="camera" size={28} />
      <span>Add photos</span>
    </button>
  {/if}

  {#if visits.length > 1}
    <div class="chips">
      <button class="chip" class:on={visitFilter === 'all'} onclick={() => (visitFilter = 'all')}>All photos</button>
      {#each visitsOldestFirst as v (v.id)}
        <button class="chip" class:on={visitFilter === v.id} onclick={() => (visitFilter = v.id)}>
          {formatDate(v.date)}
        </button>
      {/each}
    </div>
  {/if}

  {#if place.status === 'want'}
    <button class="btn primary block checkin" onclick={checkIn}><Icon name="here" size={18} /> I'm here now – check in</button>
  {/if}

  <div class="actions">
    <a class="btn small" href={gmaps} target="_blank" rel="noopener"><Icon name="directions" size={16} /> Open in Google Maps</a>
    <button class="btn small" onclick={() => (app.draft = { placeId: place.id, point: { lat: place.lat, lng: place.lng } })}>
      <Icon name="edit" size={16} /> Edit
    </button>
  </div>

  {#if place.tags.length}
    <div class="tags">
      {#each place.tags as t (t)}
        <span class="chip">{tagIcon(t)} {tagLabel(t)}</span>
      {/each}
    </div>
  {/if}

  {#if place.notes}
    <p class="notes">{place.notes}</p>
  {/if}

  {#if app.lists.length}
    <div class="lists">
      <span class="muted small">On your lists:</span>
      {#each app.lists as l (l.id)}
        <button class="chip" class:on={l.placeIds.includes(place.id)} onclick={() => toggleList(l.id)}>
          {l.emoji} {l.name}{l.placeIds.includes(place.id) ? ' ✓' : ''}
        </button>
      {/each}
    </div>
  {/if}

  {#if app.plans.length}
    <div class="lists">
      <span class="muted small">On your day plans:</span>
      {#each app.plans as pl (pl.id)}
        <button class="chip" class:on={pl.placeIds.includes(place.id)} onclick={() => togglePlan(pl.id)}>
          🚩 {pl.name}{pl.placeIds.includes(place.id) ? ' ✓' : ''}
        </button>
      {/each}
    </div>
  {/if}

  {#if place.link}
    <a class="link" href={place.link} target="_blank" rel="noopener"><Icon name="link" size={16} /> {place.link.replace(/^https?:\/\//, '')}</a>
  {/if}

  <div class="vhead">
    <h3>Visits</h3>
    {#if visits.length > 1}
      <button class="btn small" onclick={flipSort} aria-label="Change the order of the visits">
        <Icon name="sort" size={15} /> {app.visitSort === 'asc' ? 'Oldest first' : 'Newest first'}
      </button>
    {/if}
  </div>
  {#if visits.length}
    <ul class="visits">
      {#each visitList as v (v.id)}
        <li>
          <button onclick={() => (app.visitEdit = { placeId: place.id, visitId: v.id })}>
            <Icon name="calendar" size={18} />
            <div class="vtext">
              <strong>{formatDate(v.date)}</strong>
              <span class="muted small">{photoCount(v.id)} photo{photoCount(v.id) === 1 ? '' : 's'}{v.note ? ' · ' + v.note : ''}</span>
            </div>
            <Icon name="chevron" size={18} />
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted small">
      {place.status === 'want' ? 'Not visited yet. Add a visit when you have been here.' : 'No visits added yet.'}
    </p>
  {/if}
  <button class="btn block" onclick={() => (app.visitEdit = { placeId: place.id, visitId: null })}>
    <Icon name="plus" size={18} /> Add visit & photos
  </button>

  <p class="coords muted small">{place.lat.toFixed(5)}, {place.lng.toFixed(5)}</p>
</Sheet>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: flex-start;
    padding-bottom: 8px;
  }
  .empty-photos {
    width: 100%;
    aspect-ratio: 3 / 1;
    border-radius: 16px;
    border: 2px dashed var(--line);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--ink-2);
    font-weight: 600;
  }
  .checkin {
    margin-top: 12px;
  }
  .lists {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 10px 0;
  }
  .chips,
  .tags {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 10px 0 2px;
    scrollbar-width: none;
  }
  .tags {
    flex-wrap: wrap;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin: 12px 0 4px;
    flex-wrap: wrap;
  }
  a.btn {
    text-decoration: none;
    color: inherit;
  }
  .notes {
    white-space: pre-wrap;
    line-height: 1.5;
    margin: 12px 0;
  }
  .link {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    color: var(--blue);
    word-break: break-all;
    font-size: 14px;
  }
  .visits {
    list-style: none;
    padding: 0;
    margin: 0 0 12px;
    border: 1px solid var(--line);
    border-radius: 14px;
    overflow: hidden;
  }
  .visits li + li {
    border-top: 1px solid var(--line);
  }
  .visits button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    text-align: left;
  }
  .vtext {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .vhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .coords {
    margin-top: 16px;
    text-align: center;
  }
</style>
