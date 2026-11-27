<script lang="ts" module>
  /** The open trip is remembered while a place card is shown on top of this panel. */
  let remembered: string | null = null;
</script>

<script lang="ts">
  import { db, uid, deleteOther, type Trip } from '../lib/db';
  import { app } from '../lib/state.svelte';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { fitPoints } from '../lib/map';
  import { formatDate } from '../lib/messages';
  import { TRIP_COLORS, dayCount, routeLengthKm, formatDistance, suggestTrips, tripVisits } from '../lib/travel';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  /** the trip being looked at (stops + route), or being edited */
  let openId = $state<string | null>(remembered);
  $effect(() => {
    remembered = openId;
  });
  let edit = $state<Trip | null>(null);
  let confirmDelete = $state(false);

  const trips = $derived([...app.trips].sort((a, b) => b.from.localeCompare(a.from)));
  const suggestions = $derived(suggestTrips(app.visits, app.trips).filter((s) => s.count >= 2).reverse().slice(0, 4));
  const open = $derived(app.trips.find((t) => t.id === openId) ?? null);
  const stops = $derived(open ? tripVisits(open, app.visits, app.places) : []);

  $effect(() => {
    if (open && !app.route) {
      const pts = tripVisits(open, app.visits, app.places).map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
      app.route = { points: pts, color: open.color, dashed: false };
    }
  });

  function summary(t: Trip) {
    const sv = tripVisits(t, app.visits, app.places);
    const places = new Set(sv.map((s) => s.place.id)).size;
    const prefs = new Set(sv.map((s) => s.place.prefCode)).size;
    return `${dayCount(t.from, t.to)} days · ${places} place${places === 1 ? '' : 's'} · ${prefs} prefecture${prefs === 1 ? '' : 's'}`;
  }

  function show(t: Trip) {
    openId = t.id;
    const pts = tripVisits(t, app.visits, app.places).map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
    app.route = { points: pts, color: t.color, dashed: false };
    if (mapRef.map && pts.length) fitPoints(mapRef.map, pts);
  }
  function back() {
    openId = null;
    app.route = null;
  }
  function startNew(from = '', to = '') {
    const year = (from || new Date().toISOString()).slice(0, 4);
    edit = { id: uid(), name: from ? `Trip ${year}` : '', color: TRIP_COLORS[app.trips.length % TRIP_COLORS.length], from, to, updatedAt: 0 };
    confirmDelete = false;
  }
  async function save() {
    if (!edit) return;
    if (!edit.name.trim() || !edit.from || !edit.to) return app.notify('Give the trip a name, a start date and an end date.', 'error');
    if (edit.to < edit.from) return app.notify('The end date is before the start date.', 'error');
    const t = { ...edit, name: edit.name.trim(), updatedAt: Date.now() };
    await db.trips.put(t);
    edit = null;
    show(t);
  }
  async function remove() {
    if (!edit) return;
    await deleteOther('trip', edit.id);
    edit = null;
    back();
  }
  function close() {
    app.route = null;
    app.panel = 'none';
  }
</script>

<Sheet onclose={close}>
  {#snippet header()}
    <div>
      <h2>{edit ? (app.trips.some((t) => t.id === edit!.id) ? 'Edit trip' : 'New trip') : open ? open.name : 'Trips'}</h2>
      <div class="muted small">
        {#if open && !edit}{formatDate(open.from)} – {formatDate(open.to)} · {formatDistance(routeLengthKm(stops.map((s) => s.place)))} in a straight line{:else if !edit}Every visit between a trip's dates belongs to it.{/if}
      </div>
    </div>
  {/snippet}

  {#if edit}
    <label class="field"><span>Name</span><input class="input" bind:value={edit.name} placeholder="e.g. Spring 2024" /></label>
    <div class="two">
      <label class="field"><span>From</span><input class="input" type="date" bind:value={edit.from} /></label>
      <label class="field"><span>To</span><input class="input" type="date" bind:value={edit.to} /></label>
    </div>
    <div class="field">
      <span>Route colour</span>
      <div class="colors">
        {#each TRIP_COLORS as c (c)}
          <button class="swatch" class:on={edit.color === c} style:background={c} aria-label="Colour {c}" onclick={() => edit && (edit.color = c)}></button>
        {/each}
      </div>
    </div>
    <div class="row">
      <button class="btn" onclick={() => (edit = null)}>Cancel</button>
      <button class="btn primary" style="flex:1" onclick={save}>Save trip</button>
    </div>
    {#if app.trips.some((t) => t.id === edit!.id)}
      <div class="row">
        {#if confirmDelete}
          <button class="btn small danger" onclick={remove}>Yes, delete the trip</button>
          <button class="btn small" onclick={() => (confirmDelete = false)}>No</button>
        {:else}
          <button class="btn small danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete trip (visits stay)</button>
        {/if}
      </div>
    {/if}
  {:else if open}
    <div class="row">
      <button class="btn small" onclick={back}>‹ All trips</button>
      <button class="btn small" onclick={() => open && (edit = { ...open })}><Icon name="edit" size={16} /> Edit</button>
    </div>
    {#if !stops.length}
      <p class="muted">No visits between these dates yet.</p>
    {/if}
    <ol class="stops">
      {#each stops as s, i (s.visit.id)}
        <li>
          <button onclick={() => { app.selectedId = s.place.id; flyToPlace(s.place.lat, s.place.lng); }}>
            <span class="num" style:background={open.color}>{i + 1}</span>
            <span class="txt"><strong>{s.place.title}</strong><span class="muted small">{formatDate(s.visit.date)}{s.visit.note ? ' · ' + s.visit.note : ''}</span></span>
            <Icon name="chevron" size={16} />
          </button>
        </li>
      {/each}
    </ol>
  {:else}
    <button class="btn primary block" onclick={() => startNew()}><Icon name="plus" size={18} /> New trip</button>
    {#if suggestions.length}
      <h3>Suggested from your visits</h3>
      {#each suggestions as s (s.from)}
        <button class="sugg" onclick={() => startNew(s.from, s.to)}>
          <span>{formatDate(s.from)} – {formatDate(s.to)}</span><span class="muted small">{s.count} visit days · tap to make a trip</span>
        </button>
      {/each}
    {/if}
    {#if trips.length}<h3>Your trips</h3>{/if}
    <ul class="trips">
      {#each trips as t (t.id)}
        <li>
          <button onclick={() => show(t)}>
            <span class="bar" style:background={t.color}></span>
            <span class="txt"><strong>{t.name}</strong><span class="muted small">{formatDate(t.from)} – {formatDate(t.to)}</span><span class="muted small">{summary(t)}</span></span>
            <Icon name="route" size={18} />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .row { display: flex; gap: 8px; margin: 10px 0; flex-wrap: wrap; }
  .colors { display: flex; gap: 8px; flex-wrap: wrap; }
  .swatch { width: 32px; height: 32px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 1px var(--line); }
  .swatch.on { box-shadow: 0 0 0 3px var(--ink); }
  .sugg { width: 100%; display: flex; flex-direction: column; align-items: flex-start; padding: 10px 12px; border: 1px dashed var(--line); border-radius: 12px; margin-bottom: 6px; text-align: left; }
  .trips, .stops { list-style: none; margin: 0; padding: 0; }
  .trips li + li, .stops li + li { border-top: 1px solid var(--line); }
  .trips button, .stops button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 4px; text-align: left; }
  .bar { width: 6px; align-self: stretch; border-radius: 3px; flex: none; }
  .num { width: 26px; height: 26px; border-radius: 50%; color: #fff; font-weight: 700; font-size: 13px; display: grid; place-items: center; flex: none; }
  .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
</style>
