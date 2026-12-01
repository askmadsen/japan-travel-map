<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, uid, deleteVisit, deletePhoto, type Photo, type Visit } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { processPhoto, readTakenDate, blobUrl } from '../lib/photos';
  import { requestPersistence } from '../lib/offline';
  import { sortByTaken } from '../lib/travel';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  const ctx = app.visitEdit!;
  const place = app.places.find((p) => p.id === ctx.placeId)!;
  const existing: Visit | undefined = ctx.visitId ? app.visits.find((v) => v.id === ctx.visitId) : undefined;

  // A new visit gets its id now, so photos can be attached right away.
  const visitId = existing?.id ?? uid();
  let date = $state(existing?.date ?? '');
  let note = $state(existing?.note ?? '');
  let dateFromPhoto = $state(false);
  let busy = $state<{ done: number; total: number } | null>(null);
  let confirmDelete = $state(false);
  let coverId = $state(place.coverPhotoId);
  let fileInput: HTMLInputElement | undefined = $state();

  let photos = $state<Photo[]>([]);
  $effect(() => {
    const sub = liveQuery(() => db.photos.where('visitId').equals(visitId).sortBy('sortOrder')).subscribe((p) => (photos = p));
    return () => sub.unsubscribe();
  });

  async function ensureVisit() {
    const now = Date.now();
    await db.visits.put({ id: visitId, placeId: place.id, date: date || today(), note: note.trim(), updatedAt: now });
  }
  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  async function addFiles(e: Event) {
    const files = [...((e.target as HTMLInputElement).files ?? [])];
    (e.target as HTMLInputElement).value = '';
    await addFileList(files);
  }

  // photos picked earlier ("Add from a photo") are attached as soon as the form opens
  $effect(() => {
    const pending = app.pendingFiles;
    if (pending) {
      app.pendingFiles = null;
      addFileList(pending);
    }
  });

  async function addFileList(files: File[]) {
    if (!files.length) return;
    if (!date) {
      for (const f of files) {
        const d = await readTakenDate(f);
        if (d) {
          date = d;
          dateFromPhoto = true;
          break;
        }
      }
      if (!date) date = today();
    }
    await ensureVisit();
    requestPersistence();
    busy = { done: 0, total: files.length };
    const start = photos.length ? Math.max(...photos.map((p) => p.sortOrder)) + 1 : 0;
    let order = start;
    let failed = 0;
    const added: Photo[] = [];
    for (const f of files) {
      try {
        const p = await processPhoto(f);
        const photo: Photo = {
          id: uid(),
          placeId: place.id,
          visitId,
          blob: p.blob,
          thumb: p.thumb,
          width: p.width,
          height: p.height,
          takenAt: p.takenAt,
          caption: '',
          sortOrder: order++,
          updatedAt: Date.now(),
        };
        await db.photos.put(photo);
        added.push(photo);
        if (!coverId) {
          coverId = photo.id;
          await db.places.update(place.id, { coverPhotoId: photo.id, updatedAt: Date.now() });
        }
      } catch {
        failed++;
      }
      busy = { done: busy!.done + 1, total: files.length };
    }
    // the new photos go after the existing ones, in the order they were taken (not the order picked)
    const now = Date.now();
    for (const r of sortByTaken(added)) await db.photos.update(r.id, { sortOrder: start + r.sortOrder, updatedAt: now });
    busy = null;
    if (failed) app.notify(`${failed} photo${failed > 1 ? 's' : ''} could not be read.`, 'error');
  }

  /** Puts all photos of this visit back in the order they were taken. */
  async function sortTaken() {
    const now = Date.now();
    for (const r of sortByTaken(photos)) await db.photos.update(r.id, { sortOrder: r.sortOrder, updatedAt: now });
    app.notify('Photos sorted by the time they were taken');
  }

  async function setCaption(p: Photo, caption: string) {
    await db.photos.update(p.id, { caption, updatedAt: Date.now() });
  }
  async function makeCover(p: Photo) {
    coverId = p.id;
    await db.places.update(place.id, { coverPhotoId: p.id, updatedAt: Date.now() });
  }
  async function move(p: Photo, d: number) {
    const i = photos.findIndex((x) => x.id === p.id);
    const other = photos[i + d];
    if (!other) return;
    const now = Date.now();
    await db.photos.update(p.id, { sortOrder: other.sortOrder, updatedAt: now });
    await db.photos.update(other.id, { sortOrder: p.sortOrder, updatedAt: now });
  }
  async function removePhoto(p: Photo) {
    await deletePhoto(p.id);
    if (coverId === p.id) coverId = null;
  }

  async function save() {
    if (!date) {
      app.notify('Choose the date of the visit.', 'error');
      return;
    }
    await ensureVisit();
    // adding a visit to a want-to-go place means you've been there
    if (place.status === 'want') {
      await db.places.update(place.id, { status: 'visited', updatedAt: Date.now() });
      app.notify(`${place.title} is now marked as visited`);
    }
    app.visitEdit = null;
  }
  async function cancel() {
    // a brand-new visit that got photos but was never saved is kept (photos are not lost)
    if (!existing && photos.length && date) await ensureVisit();
    app.visitEdit = null;
  }
  async function remove() {
    await deleteVisit(visitId);
    app.visitEdit = null;
    app.notify('Visit deleted');
  }
</script>

<Sheet onclose={cancel} startFull>
  {#snippet header()}
    <div>
      <h2>{existing ? 'Edit visit' : 'Add visit'}</h2>
      <div class="muted small">{place.title}</div>
    </div>
  {/snippet}

  <label class="field">
    <span>Date of visit</span>
    <input class="input" type="date" bind:value={date} max={today()} oninput={() => (dateFromPhoto = false)} />
    {#if dateFromPhoto}<span class="muted small">Date taken from your photo – change it if needed.</span>{/if}
  </label>

  <label class="field">
    <span>Note for this visit (optional)</span>
    <input class="input" bind:value={note} placeholder="e.g. Cherry blossom season" />
  </label>

  <div class="field">
    <span>Photos ({photos.length})</span>
    <input bind:this={fileInput} type="file" accept="image/*" multiple hidden onchange={addFiles} />
    <button class="btn block" onclick={() => fileInput?.click()} disabled={!!busy}>
      <Icon name="image" size={18} />
      {busy ? `Processing ${busy.done} / ${busy.total}…` : 'Add photos from gallery or camera'}
    </button>
  </div>

  {#if photos.length > 1}
    <button class="btn small sortbtn" onclick={sortTaken} disabled={!!busy}><Icon name="clock" size={15} /> Sort by time taken</button>
  {/if}
  <div class="grid">
    {#each photos as p, i (p.id)}
      <div class="ph">
        <div class="thumb">
          <img src={blobUrl(p.thumb)} alt={p.caption || 'Photo'} />
          <button class="cover" class:on={coverId === p.id} title="Use as cover photo" onclick={() => makeCover(p)}>
            <Icon name="star" size={14} />
            {coverId === p.id ? 'Cover' : ''}
          </button>
          <button class="del" aria-label="Remove photo" onclick={() => removePhoto(p)}><Icon name="trash" size={15} /></button>
          <div class="order">
            <button aria-label="Move left" disabled={i === 0} onclick={() => move(p, -1)}>‹</button>
            <button aria-label="Move right" disabled={i === photos.length - 1} onclick={() => move(p, 1)}>›</button>
          </div>
        </div>
        <input class="cap" value={p.caption} placeholder="Caption…" onchange={(e) => setCaption(p, (e.target as HTMLInputElement).value)} />
      </div>
    {/each}
  </div>

  {#if existing}
    <div class="danger">
      {#if confirmDelete}
        <span>Delete this visit and its {photos.length} photos?</span>
        <button class="btn small danger" onclick={remove}>Yes, delete</button>
        <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
      {:else}
        <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete visit</button>
      {/if}
    </div>
  {/if}

  {#snippet footer()}
    <button class="btn" onclick={cancel}>Close</button>
    <button class="btn primary" style="flex:1" onclick={save} disabled={!!busy}>Save visit</button>
  {/snippet}
</Sheet>

<style>
  .sortbtn {
    margin-bottom: 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 10px;
  }
  .thumb {
    position: relative;
    aspect-ratio: 1;
    border-radius: 12px;
    overflow: hidden;
    background: #eee;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .cover,
  .del {
    position: absolute;
    top: 6px;
    height: 28px;
    min-width: 28px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.92);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 7px;
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-3);
  }
  .cover {
    left: 6px;
  }
  .cover.on {
    color: #b45309;
  }
  .del {
    right: 6px;
    color: var(--red);
  }
  .order {
    position: absolute;
    bottom: 6px;
    right: 6px;
    display: flex;
    gap: 4px;
  }
  .order button {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.92);
    font-size: 18px;
    line-height: 1;
  }
  .order button:disabled {
    opacity: 0.35;
  }
  .cap {
    width: 100%;
    border: none;
    border-bottom: 1px solid var(--line);
    padding: 6px 2px;
    font-size: 14px;
    outline: none;
    background: transparent;
  }
  .danger {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 20px;
  }
</style>
