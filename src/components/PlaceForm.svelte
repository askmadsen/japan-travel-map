<script lang="ts">
  import { db, uid, deletePlace, type Place, type PlaceStatus } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { parseCoordinates, formatCoordinates, type LatLng } from '../lib/coords';
  import { checkMessage } from '../lib/messages';
  import { PRESET_TAGS, tagLabel } from '../lib/tags';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { requestPersistence } from '../lib/offline';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  const editing: Place | null = app.draft?.placeId ? (app.places.find((p) => p.id === app.draft!.placeId) ?? null) : null;

  let title = $state(editing?.title ?? '');
  let status = $state<PlaceStatus>(editing?.status ?? 'visited');
  let tags = $state<string[]>(editing ? [...editing.tags] : []);
  let notes = $state(editing?.notes ?? '');
  let link = $state(editing?.link ?? '');
  let customTag = $state('');
  let coordText = $state(app.draft?.point ? formatCoordinates(app.draft.point) : '');
  let coordError = $state('');
  let swapSuggestion = $state<LatLng | null>(null);
  let confirmDelete = $state(false);
  let saving = $state(false);
  let titleInput: HTMLInputElement | undefined = $state();
  let coordInput: HTMLInputElement | undefined = $state();

  const point = $derived(app.draft?.point ?? null);
  const check = $derived(point ? app.geo!.index.check(point) : null);

  // keep the text box in sync when the pin is dragged on the map
  let lastPoint: LatLng | null = null;
  $effect(() => {
    if (point && point !== lastPoint) {
      lastPoint = point;
      coordText = formatCoordinates(point);
      coordError = '';
      swapSuggestion = null;
    }
  });

  let focused = false;
  $effect(() => {
    if (focused || !coordInput || !titleInput) return;
    focused = true;
    if (!point) coordInput.focus();
    else if (!editing && matchMedia('(pointer: fine)').matches) titleInput.focus();
  });
  $effect(() => {
    if (point) flyToPlace(point.lat, point.lng, editing ? (mapRef.map?.getZoom() ?? 13) : 13);
  });

  function applyCoords() {
    swapSuggestion = null;
    const r = parseCoordinates(coordText);
    if (!r.ok) {
      coordError = r.error;
      if (r.swapped && app.geo!.index.check(r.swapped).ok) {
        coordError += ` Did you swap latitude and longitude? (${formatCoordinates(r.swapped)})`;
        swapSuggestion = r.swapped;
      }
      return;
    }
    setPoint(r.value);
  }
  function setPoint(p: LatLng) {
    const c = app.geo!.index.check(p);
    if (!c.ok) {
      coordError = checkMessage(c);
      swapSuggestion = c.swapped ?? null;
      return;
    }
    coordError = '';
    swapSuggestion = null;
    lastPoint = null;
    app.draft = { ...app.draft!, point: p };
  }

  function toggleTag(t: string) {
    tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t];
  }
  function addCustomTag() {
    const t = customTag.trim().toLowerCase();
    if (t && !tags.includes(t)) tags = [...tags, t];
    customTag = '';
  }
  const customTags = $derived(tags.filter((t) => !PRESET_TAGS.some((p) => p.id === t)));

  async function save() {
    if (!point || !check?.ok) {
      coordError = coordError || 'Choose where the place is: tap the map, drag the pin or enter coordinates.';
      return;
    }
    if (!title.trim()) {
      titleInput?.focus();
      app.notify('Give the place a name.', 'error');
      return;
    }
    let url = link.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    saving = true;
    const now = Date.now();
    const place: Place = {
      id: editing?.id ?? uid(),
      title: title.trim(),
      lat: point.lat,
      lng: point.lng,
      status,
      notes: notes.trim(),
      tags: [...tags], // plain array (Svelte state proxies can't be stored in IndexedDB)
      link: url,
      coverPhotoId: editing?.coverPhotoId ?? null,
      prefCode: check.area.prefCode,
      muniCode: check.area.muniCode,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await db.places.put(place);
    } catch (e) {
      saving = false;
      app.notify('Could not save: ' + (e as Error).message, 'error');
      return;
    }
    if (!editing && app.places.length === 0) requestPersistence();
    saving = false;
    app.draft = null;
    app.selectedId = place.id;
    app.notify(editing ? 'Saved' : 'Place added');
    // "Add from a photo": continue straight to the visit with those photos
    if (!editing && app.pendingFiles) app.visitEdit = { placeId: place.id, visitId: null };
  }

  async function remove() {
    if (!editing) return;
    await deletePlace(editing.id);
    app.draft = null;
    app.selectedId = null;
    app.notify('Place deleted');
  }
  function cancel() {
    app.draft = null;
    app.pendingFiles = null;
  }
</script>

<Sheet onclose={cancel} startFull={!point}>
  {#snippet header()}
    <h2>{editing ? 'Edit place' : 'New place'}</h2>
  {/snippet}

  <div class="field">
    <span>Location</span>
    <div class="row">
      <input
        class="input"
        bind:this={coordInput}
        bind:value={coordText}
        placeholder="Latitude, longitude – e.g. 35.6595, 139.7005"
        inputmode="text"
        autocomplete="off"
        onkeydown={(e) => e.key === 'Enter' && applyCoords()}
      />
      <button class="btn" onclick={applyCoords}>Go</button>
    </div>
    {#if coordError}
      <div class="error-box">
        {coordError}
        {#if swapSuggestion}
          <button class="btn small swap" onclick={() => setPoint(swapSuggestion!)}>Swap them</button>
        {/if}
      </div>
    {:else if check?.ok}
      <div class="ok-box">
        <Icon name="pin" size={15} />
        {check.area.muniName}, {check.area.prefName}
        <span class="muted small">· drag the pin on the map to adjust</span>
      </div>
    {:else}
      <p class="muted small">Type or paste coordinates (Google Maps coordinates work), or close this and tap the map.</p>
    {/if}
  </div>

  <label class="field">
    <span>Name</span>
    <input class="input" bind:this={titleInput} bind:value={title} placeholder="e.g. Fushimi Inari Taisha" />
  </label>

  <div class="field">
    <span>Status</span>
    <div class="status">
      <button class="opt visited" class:on={status === 'visited'} onclick={() => (status = 'visited')}>
        <Icon name="check" size={18} /> Visited
      </button>
      <button class="opt want" class:on={status === 'want'} onclick={() => (status = 'want')}>
        <Icon name="star" size={16} /> Want to go
      </button>
    </div>
  </div>

  <div class="field">
    <span>Tags</span>
    <div class="tagwrap">
      {#each PRESET_TAGS as t (t.id)}
        <button class="chip" class:on={tags.includes(t.id)} onclick={() => toggleTag(t.id)}>{t.icon} {t.label}</button>
      {/each}
      {#each customTags as t (t)}
        <button class="chip on" onclick={() => toggleTag(t)}>{tagLabel(t)} ✕</button>
      {/each}
    </div>
    <div class="row">
      <input class="input" bind:value={customTag} placeholder="Own tag…" onkeydown={(e) => e.key === 'Enter' && addCustomTag()} />
      <button class="btn" onclick={addCustomTag} disabled={!customTag.trim()}>Add</button>
    </div>
  </div>

  <label class="field">
    <span>Notes</span>
    <textarea class="input" bind:value={notes} placeholder="What you did, what to remember…"></textarea>
  </label>

  <label class="field">
    <span>Link</span>
    <input class="input" bind:value={link} placeholder="Website or Google Maps link" inputmode="url" />
  </label>

  {#if editing}
    <div class="danger">
      {#if confirmDelete}
        <span>Delete this place, its visits and photos?</span>
        <button class="btn small danger" onclick={remove}>Yes, delete</button>
        <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
      {:else}
        <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete place</button>
      {/if}
    </div>
  {/if}

  {#snippet footer()}
    <button class="btn" onclick={cancel}>Cancel</button>
    <button class="btn primary" style="flex:1" onclick={save} disabled={saving}>{editing ? 'Save' : 'Add place'}</button>
  {/snippet}
</Sheet>

<style>
  .row {
    display: flex;
    gap: 8px;
  }
  .error-box,
  .ok-box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .swap {
    margin-left: auto;
  }
  .status {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .opt {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 12px;
    border-radius: 14px;
    border: 2px solid var(--line);
    font-weight: 600;
    color: var(--ink-2);
  }
  .opt.visited.on {
    border-color: var(--green);
    background: #f0fdf4;
    color: var(--green);
  }
  .opt.want.on {
    border-color: var(--blue);
    background: #eff6ff;
    color: var(--blue);
  }
  .tagwrap {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
  }
  .danger {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
</style>
