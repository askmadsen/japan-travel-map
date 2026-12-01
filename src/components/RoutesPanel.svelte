<script lang="ts" module>
  /** The open route is remembered while another sheet is shown on top. */
  let remembered: string | null = null;
</script>

<script lang="ts">
  import { db, uid, deleteRoute, deleteRoutePhoto, type DailyRoute, type RoutePart } from '../lib/db';
  import { app, saveSetting } from '../lib/state.svelte';
  import { mapRef } from '../lib/mapRef';
  import { fitPoints, loadedRailLines } from '../lib/map';
  import { formatDate } from '../lib/messages';
  import { formatDistance, readPhotoGps } from '../lib/travel';
  import { decodeLine, encodeLine, lineLength, nearestOnLine } from '../lib/polyline';
  import { railPath, walkingPath, findAddress } from '../lib/railRoute';
  import { processPhoto, blobUrl } from '../lib/photos';
  import type { LatLng } from '../lib/coords';
  import Sheet from './Sheet.svelte';
  import ModeSwitch from './ModeSwitch.svelte';
  import Icon from './Icon.svelte';

  const WALK_COLOR = '#2563eb';
  const LINE_COLORS = ['#20A288', '#E5171F', '#F39700', '#0079C2', '#9CAEB7', '#B6007A', '#00A7DB', '#6CBB5A'];

  let openId = $state<string | null>(remembered);
  $effect(() => {
    remembered = openId;
  });
  const open = $derived(app.routes.find((r) => r.id === openId) ?? null);
  const tripName = (id: string | null) => app.trips.find((t) => t.id === id)?.name ?? '';
  const partsOf = (r: DailyRoute) => r.parts.map((p) => ({ ...p, points: decodeLine(p.line) }));
  const lengthOf = (r: DailyRoute) => partsOf(r).reduce((s, p) => s + lineLength(p.points), 0);
  const allPoints = (r: DailyRoute) => partsOf(r).flatMap((p) => p.points);

  // ---------------------------------------------------------------- list
  const visible = (id: string) => !app.hiddenRouteIds.includes(id);
  function setHidden(ids: string[]) {
    app.hiddenRouteIds = ids;
    saveSetting('hiddenRouteIds');
  }
  function toggleVisible(id: string) {
    setHidden(visible(id) ? [...app.hiddenRouteIds, id] : app.hiddenRouteIds.filter((x) => x !== id));
  }
  function solo(id: string) {
    setHidden(app.routes.filter((r) => r.id !== id).map((r) => r.id));
    show(app.routes.find((r) => r.id === id)!);
  }
  function show(r: DailyRoute) {
    if (!visible(r.id)) toggleVisible(r.id);
    const pts = allPoints(r);
    if (mapRef.map && pts.length) fitPoints(mapRef.map, pts);
  }
  function openRoute(r: DailyRoute) {
    openId = r.id;
    show(r);
  }

  // ---------------------------------------------------------------- route details
  const photos = $derived(open ? app.routePhotos.filter((p) => p.routeId === open.id).sort((a, b) => a.distanceAlongM - b.distanceAlongM) : []);
  let editing = $state<{ name: string; tripId: string; color: string; notes: string } | null>(null);
  let confirmDelete = $state(false);
  async function saveEdit() {
    if (!open || !editing) return;
    await db.routes.update(open.id, { name: editing.name.trim() || open.name, tripId: editing.tripId || null, color: editing.color, notes: editing.notes, updatedAt: Date.now() });
    editing = null;
  }
  async function remove() {
    if (!open) return;
    await deleteRoute(open.id);
    openId = null;
    confirmDelete = false;
  }

  // photos: with a location they snap onto the line; without, the next tap on the map places them
  let photoInput: HTMLInputElement | undefined = $state();
  let waiting = $state<File[]>([]);
  let busy = $state('');
  async function addPhotos(e: Event) {
    const files = [...((e.target as HTMLInputElement).files ?? [])];
    (e.target as HTMLInputElement).value = '';
    if (!open || !files.length) return;
    const line = allPoints(open);
    const later: File[] = [];
    let i = 0;
    for (const f of files) {
      busy = `Adding photo ${++i} / ${files.length}…`;
      const gps = await readPhotoGps(f);
      const near = gps ? nearestOnLine(line, gps) : null;
      if (near && near.offM <= 300) await storePhoto(open.id, f, near.point, near.alongM);
      else later.push(f);
    }
    busy = '';
    if (later.length) {
      waiting = later;
      app.notify(`${later.length} photo${later.length === 1 ? ' has' : 's have'} no location on this route: tap the line where ${later.length === 1 ? 'it was' : 'the first was'} taken.`);
      app.mapTap = placeWaiting;
    }
  }
  async function placeWaiting(pt: LatLng) {
    if (!open || !waiting.length) return;
    const near = nearestOnLine(allPoints(open), pt);
    if (!near || near.offM > 500) return app.notify('Tap closer to the route line.', 'error');
    const [f, ...rest] = waiting;
    waiting = rest;
    await storePhoto(open.id, f, near.point, near.alongM);
    if (!rest.length) app.mapTap = null;
  }
  function stopWaiting() {
    waiting = [];
    app.mapTap = null;
  }
  async function storePhoto(routeId: string, f: File, at: LatLng, alongM: number) {
    const p = await processPhoto(f);
    await db.routePhotos.put({
      id: uid(), routeId, blob: p.blob, thumb: p.thumb, width: p.width, height: p.height, takenAt: p.takenAt, caption: '',
      lat: at.lat, lng: at.lng, distanceAlongM: alongM, updatedAt: Date.now(),
    });
  }

  // the photo opened by tapping its pin (or from the list)
  const photo = $derived(app.routePhotos.find((p) => p.id === app.routePhotoId) ?? null);
  const photoRoute = $derived(photo ? app.routes.find((r) => r.id === photo.routeId) : null);
  const siblings = $derived(photo ? app.routePhotos.filter((p) => p.routeId === photo.routeId).sort((a, b) => a.distanceAlongM - b.distanceAlongM) : []);
  function step(d: number) {
    const i = siblings.findIndex((p) => p.id === app.routePhotoId);
    const next = siblings[i + d];
    if (!next) return;
    app.routePhotoId = next.id;
    mapRef.map?.easeTo({ center: [next.lng, next.lat], zoom: Math.max(mapRef.map.getZoom(), 15), duration: 600 });
  }
  function walkThrough() {
    if (!photos.length) return;
    app.routePhotoId = photos[0].id;
    mapRef.map?.easeTo({ center: [photos[0].lng, photos[0].lat], zoom: 16, duration: 600 });
  }

  // ---------------------------------------------------------------- the builder
  let building = $state(false);
  let draftName = $state('');
  let draftTrip = $state('');
  let tool = $state<'walk' | 'train' | 'indoor' | null>(null);
  let lineName = $state('');
  let lineColor = $state(LINE_COLORS[0]);
  let fromStation = $state('');
  let toStation = $state('');
  let indoorLabel = $state('');
  let address = $state('');
  let working = $state('');
  /** the last train part, kept so "pick another line" can redo it through a waypoint */
  let lastTrain: { from: LatLng; to: LatLng } | null = null;
  let pickingVia = $state(false);

  function startBuilding() {
    building = true;
    openId = null;
    draftName = '';
    draftTrip = app.highlightedTripIds[0] ?? '';
    tool = null;
    app.routeDraft = { parts: [], tracing: [], cursor: null, color: WALK_COLOR };
    app.mapTap = onBuilderTap;
  }
  function stopBuilding() {
    building = false;
    tool = null;
    app.routeDraft = null;
    app.mapTap = null;
  }
  async function jumpTo() {
    if (!address.trim()) return;
    working = 'Looking up the address…';
    try {
      const p = await findAddress(address.trim());
      if (!p) app.notify('Address not found. Move the map there yourself.', 'error');
      else mapRef.map?.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 900 });
    } catch {
      app.notify('The address search is not reachable right now.', 'error');
    }
    working = '';
  }

  async function onBuilderTap(pt: LatLng) {
    const d = app.routeDraft;
    if (!d || working) return;
    if (!d.cursor) {
      app.routeDraft = { ...d, cursor: pt };
      return;
    }
    if (pickingVia && lastTrain) {
      pickingVia = false;
      await redoTrain(pt);
      return;
    }
    if (!tool) return app.notify('First choose how this part goes: walk, train or indoor.');
    if (tool === 'indoor') {
      app.routeDraft = { ...d, tracing: d.tracing.length ? [...d.tracing, pt] : [d.cursor, pt] };
      return;
    }
    if (tool === 'walk') {
      working = 'Finding the walking path…';
      try {
        addPart({ mode: 'walk', points: await walkingPath(d.cursor, pt), label: '', color: d.color, stations: [] });
      } catch (e) {
        app.notify(`No walking path (${(e as Error).message}). Draw this part by hand: tap along the way.`, 'error');
        tool = 'indoor';
        indoorLabel = '';
        app.routeDraft = { ...d, tracing: [d.cursor, pt] };
      }
      working = '';
      return;
    }
    await trainTo(d.cursor, pt, []);
  }

  /** Train: the shortest path along the rails in the map tiles between two stations. */
  async function trainTo(from: LatLng, to: LatLng, via: LatLng[]) {
    const map = mapRef.map;
    if (!map) return;
    working = 'Following the rails…';
    // load the tiles along the way: show both stations, then read the rails that are on screen
    fitPoints(map, [from, to, ...via]);
    await new Promise<void>((r) => map.once('idle', () => r()));
    const path = railPath(loadedRailLines(map), from, to, via);
    working = '';
    if (!path) {
      app.notify('No rail line found between these points. Tap closer to the stations, or draw it by hand (Indoor / by hand).', 'error');
      return;
    }
    lastTrain = { from, to };
    addPart({
      mode: 'train', points: path, label: lineName.trim(), color: lineColor,
      stations: [{ name: fromStation.trim(), ...path[0] }, { name: toStation.trim(), ...path[path.length - 1] }],
    });
  }
  async function redoTrain(via: LatLng) {
    const d = app.routeDraft;
    if (!d || !lastTrain) return;
    const parts = d.parts.slice(0, -1);
    app.routeDraft = { ...d, parts, cursor: lastTrain.from };
    await trainTo(lastTrain.from, lastTrain.to, [via]);
  }

  function addPart(part: NonNullable<typeof app.routeDraft>['parts'][number]) {
    const d = app.routeDraft!;
    app.routeDraft = { ...d, parts: [...d.parts, part], tracing: [], cursor: part.points[part.points.length - 1] };
  }
  function finishTracing() {
    const d = app.routeDraft;
    if (!d || d.tracing.length < 2) return;
    addPart({ mode: 'indoor', points: d.tracing, label: indoorLabel.trim(), color: d.color, stations: [] });
    indoorLabel = '';
  }
  function undo() {
    const d = app.routeDraft;
    if (!d) return;
    if (d.tracing.length > 2) return (app.routeDraft = { ...d, tracing: d.tracing.slice(0, -1) });
    if (d.tracing.length) return (app.routeDraft = { ...d, tracing: [] });
    if (!d.parts.length) return (app.routeDraft = { ...d, cursor: null });
    const parts = d.parts.slice(0, -1);
    const prev = parts[parts.length - 1];
    app.routeDraft = { ...d, parts, cursor: prev ? prev.points[prev.points.length - 1] : d.parts[0].points[0] };
  }
  async function saveRoute() {
    // a plain copy: the database cannot store the app's reactive objects
    const d = $state.snapshot(app.routeDraft);
    if (!d || !d.parts.length) return app.notify('Draw at least one part first.', 'error');
    const parts: RoutePart[] = d.parts.map((p) => ({
      mode: p.mode,
      line: encodeLine(p.points),
      ...(p.label ? { label: p.label } : {}),
      ...(p.mode === 'train' ? { color: p.color, stations: p.stations } : {}),
    }));
    const r: DailyRoute = { id: uid(), name: draftName.trim() || 'My route', color: d.color, notes: '', tripId: draftTrip || null, parts, updatedAt: Date.now() };
    await db.routes.put(r);
    stopBuilding();
    app.notify(`Saved "${r.name}": ${formatDistance(lengthOf(r) / 1000)}`);
    openId = r.id;
  }

  function close() {
    stopWaiting();
    if (app.routePhotoId) return (app.routePhotoId = null);
    if (building) return stopBuilding();
    app.mode = 'map';
    app.panel = 'none';
  }
  const draft = $derived(app.routeDraft);
  const draftKm = $derived(draft ? draft.parts.reduce((s, p) => s + lineLength(p.points), 0) / 1000 : 0);
</script>

<Sheet onclose={close} compact>
  {#snippet header()}
    <div>
      {#if photo}
        <h2>{photoRoute?.name ?? 'Photo'}</h2>
        <div class="muted small">{photo.takenAt ? formatDate(photo.takenAt.slice(0, 10)) + ' · ' : ''}{formatDistance(photo.distanceAlongM / 1000)} from the start</div>
      {:else if building}
        <h2>New daily route</h2>
        <div class="muted small">{draft?.parts.length ?? 0} part{draft?.parts.length === 1 ? '' : 's'}{draftKm ? ' · ' + formatDistance(draftKm) : ''}</div>
      {:else if open}
        <h2>{open.name}</h2>
        <div class="muted small">{formatDistance(lengthOf(open) / 1000)}{open.tripId ? ' · ' + tripName(open.tripId) : ''}</div>
      {:else}
        <h2>Daily routes</h2>
        <div class="muted small">A path you took often, drawn once: walking, train and indoor parts.</div>
      {/if}
    </div>
  {/snippet}

  {#if photo}
    <img class="big" src={blobUrl(photo.blob)} alt={photo.caption || 'Photo on the route'} />
    <input class="input" value={photo.caption} placeholder="Caption…" onchange={(e) => db.routePhotos.update(photo.id, { caption: (e.target as HTMLInputElement).value, updatedAt: Date.now() })} />
    <div class="row">
      <button class="btn small" onclick={() => step(-1)} disabled={siblings[0]?.id === photo.id}>‹ Previous</button>
      <button class="btn small" onclick={() => step(1)} disabled={siblings[siblings.length - 1]?.id === photo.id}>Next ›</button>
      <button class="btn small danger" onclick={async () => { const id = photo.id; app.routePhotoId = null; await deleteRoutePhoto(id); }}><Icon name="trash" size={15} /> Delete</button>
    </div>
  {:else if building && draft}
    {#if !draft.cursor}
      <p class="step"><strong>1.</strong> Tap the <strong>start</strong> on the map, e.g. the house. Zoom in close: the address only finds the block.</p>
      <div class="row">
        <input class="input" bind:value={address} placeholder="Jump to an address (optional)" onkeydown={(e) => e.key === 'Enter' && jumpTo()} />
        <button class="btn" onclick={jumpTo} disabled={!!working}>Go</button>
      </div>
    {:else}
      <p class="step"><strong>{draft.parts.length + 2}.</strong> How does the next part go?</p>
      <div class="seg tools">
        <button class:on={tool === 'walk'} onclick={() => (tool = 'walk')}><Icon name="walk" size={16} /> Walk</button>
        <button class:on={tool === 'train'} onclick={() => (tool = 'train')}><Icon name="route" size={16} /> Train</button>
        <button class:on={tool === 'indoor'} onclick={() => (tool = 'indoor')}><Icon name="edit" size={16} /> Indoor / by hand</button>
      </div>
      {#if tool === 'walk'}
        <p class="muted small">Tap where the walk ends (e.g. the station entrance). The street path is looked up online.</p>
      {:else if tool === 'train'}
        <div class="two">
          <input class="input" bind:value={fromStation} placeholder="From station" />
          <input class="input" bind:value={toStation} placeholder="To station" />
        </div>
        <input class="input" bind:value={lineName} placeholder="Line name, e.g. Den-en-toshi Line" />
        <div class="colors">
          {#each LINE_COLORS as c (c)}<button class="swatch" class:on={lineColor === c} style:background={c} aria-label="Line colour {c}" onclick={() => (lineColor = c)}></button>{/each}
        </div>
        <p class="muted small">Then tap the station where you get off. The app follows the rails of the map. If it took a parallel line, use "Pick another line".</p>
      {:else if tool === 'indoor'}
        <input class="input" bind:value={indoorLabel} placeholder="Label at the end (optional), e.g. 36F" />
        <p class="muted small">Tap point after point along the way (station tunnels, inside a building), then press Finish part.</p>
        <button class="btn small primary" onclick={finishTracing} disabled={draft.tracing.length < 2}>Finish part</button>
      {/if}
    {/if}
    {#if working}<p class="busy">{working}</p>{/if}
    {#if pickingVia}<p class="busy">Tap a point on the right track…</p>{/if}

    {#if draft.parts.length}
      <ol class="parts">
        {#each draft.parts as p, i (i)}
          <li><span class="kind {p.mode}" style:background={p.mode === 'train' ? p.color : undefined}></span>{p.mode === 'walk' ? 'Walk' : p.mode === 'train' ? p.label || 'Train' : p.label || 'Indoor'} · {formatDistance(lineLength(p.points) / 1000)}</li>
        {/each}
      </ol>
    {/if}
    <div class="row">
      <button class="btn small" onclick={undo} disabled={!draft.cursor}><Icon name="undo" size={15} /> Undo</button>
      {#if draft.parts[draft.parts.length - 1]?.mode === 'train'}
        <button class="btn small" onclick={() => (pickingVia = true)}>Pick another line</button>
      {/if}
    </div>
    <h3>Save</h3>
    <input class="input" bind:value={draftName} placeholder="Name, e.g. Host family → school" />
    <select class="input" bind:value={draftTrip} aria-label="Trip">
      <option value="">No trip yet</option>
      {#each app.trips as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
    </select>
    <div class="row">
      <button class="btn" onclick={stopBuilding}>Cancel</button>
      <button class="btn primary" style="flex:1" onclick={saveRoute} disabled={!draft.parts.length}>Save route</button>
    </div>
  {:else if open}
    {#if editing}
      <input class="input" bind:value={editing.name} placeholder="Name" />
      <select class="input" bind:value={editing.tripId} aria-label="Trip">
        <option value="">No trip</option>
        {#each app.trips as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
      </select>
      <textarea class="input" bind:value={editing.notes} placeholder="Notes" rows="2"></textarea>
      <div class="row"><button class="btn" onclick={() => (editing = null)}>Cancel</button><button class="btn primary" onclick={saveEdit}>Save</button></div>
    {:else}
      <div class="row">
        <button class="btn small" onclick={() => (openId = null)}>‹ All routes</button>
        <button class="btn small" onclick={() => open && (editing = { name: open.name, tripId: open.tripId ?? '', color: open.color, notes: open.notes })}><Icon name="edit" size={15} /> Edit</button>
        <button class="btn small" onclick={() => open && show(open)}><Icon name="map" size={15} /> Show</button>
      </div>
      <ol class="parts">
        {#each open.parts as p, i (i)}
          <li><span class="kind {p.mode}" style:background={p.mode === 'train' ? p.color : undefined}></span>{p.mode === 'walk' ? 'Walk' : p.mode === 'train' ? p.label || 'Train' : p.label || 'Indoor'}{p.stations?.length ? ` · ${p.stations.map((s) => s.name).filter(Boolean).join(' → ')}` : ''} · {formatDistance(lineLength(decodeLine(p.line)) / 1000)}</li>
        {/each}
      </ol>
      {#if open.notes}<p class="small">{open.notes}</p>{/if}
      <h3>Photos on the route ({photos.length})</h3>
      <input bind:this={photoInput} type="file" accept="image/*" multiple hidden onchange={addPhotos} />
      <div class="row">
        <button class="btn small" onclick={() => photoInput?.click()} disabled={!!busy}><Icon name="image" size={15} /> Add photos</button>
        {#if photos.length}<button class="btn small" onclick={walkThrough}><Icon name="play" size={14} /> Walk through</button>{/if}
      </div>
      {#if busy}<p class="busy">{busy}</p>{/if}
      {#if waiting.length}<p class="busy">Tap the line where the photo was taken ({waiting.length} left) <button class="btn small" onclick={stopWaiting}>Stop</button></p>{/if}
      <div class="thumbs">
        {#each photos as p (p.id)}<button onclick={() => (app.routePhotoId = p.id)}><img src={blobUrl(p.thumb)} alt={p.caption || 'Route photo'} /></button>{/each}
      </div>
      <p class="muted small">Route photos stay on the route: they are not places and do not count anywhere else.</p>
      <div class="row">
        {#if confirmDelete}
          <button class="btn small danger" onclick={remove}>Yes, delete the route</button>
          <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
        {:else}
          <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={15} /> Delete route</button>
        {/if}
      </div>
    {/if}
  {:else}
    <ModeSwitch inSheet />
    <button class="btn primary block" onclick={startBuilding}><Icon name="plus" size={18} /> New route</button>
    {#if app.routes.length}
      <ul class="routes">
        {#each app.routes as r (r.id)}
          <li>
            <input type="checkbox" checked={visible(r.id)} onchange={() => toggleVisible(r.id)} aria-label="Show {r.name}" />
            <button class="name" onclick={() => openRoute(r)}>
              <strong>{r.name}</strong>
              <span class="muted small">{formatDistance(lengthOf(r) / 1000)}{r.tripId ? ' · ' + tripName(r.tripId) : ''}</span>
            </button>
            <button class="btn small" onclick={() => solo(r.id)}>Solo</button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted small">For example: host family → walk to the station → train → walk to the school. You tap the start, then the end of each part; the app draws the street or rail path once and keeps only the lines, so the route also shows offline.</p>
    {/if}
  {/if}
</Sheet>

<style>
  .row { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; align-items: center; }
  .row .input { flex: 1; min-width: 160px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
  .input + .input, select.input, textarea.input { margin-top: 8px; }
  .step { margin: 4px 0 8px; }
  .tools { box-shadow: none; background: var(--paper-2); display: flex; margin-bottom: 8px; }
  .tools button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; font-size: 13px; }
  .colors { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; }
  .swatch { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 1px var(--line); }
  .swatch.on { box-shadow: 0 0 0 3px var(--ink); }
  .busy { font-weight: 600; }
  .parts { padding-left: 20px; margin: 8px 0; }
  .parts li { padding: 3px 0; }
  .kind { display: inline-block; width: 22px; height: 5px; border-radius: 3px; margin-right: 8px; vertical-align: middle; }
  .kind.walk { background: repeating-linear-gradient(90deg, #2563eb 0 4px, transparent 4px 7px) !important; }
  .kind.indoor { background: repeating-linear-gradient(90deg, #2563eb 0 6px, transparent 6px 9px) !important; height: 2px; }
  .routes { list-style: none; padding: 0; margin: 10px 0; }
  .routes li { display: flex; align-items: center; gap: 8px; padding: 8px 0; }
  .routes li + li { border-top: 1px solid var(--line); }
  .routes input { width: 20px; height: 20px; }
  .name { flex: 1; display: flex; flex-direction: column; text-align: left; }
  .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 4px; }
  .thumbs button { padding: 0; aspect-ratio: 1; overflow: hidden; border-radius: 6px; }
  .thumbs img { width: 100%; height: 100%; object-fit: cover; }
  .big { width: 100%; max-height: 40vh; object-fit: contain; border-radius: 12px; background: #111; }
</style>
